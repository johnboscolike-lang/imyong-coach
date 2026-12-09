import "server-only";
import crypto from "node:crypto";
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import { GeminiError } from "@/lib/gemini/server/errors";
import type { ChatgptStatus } from "@/lib/ai/types";

/**
 * ChatGPT 플랜으로 AI 쓰기 — OpenAI 'Sign in with ChatGPT'(SIWC) 오픈소스·로컬 앱 경로.
 * 공식 문서대로만 구현합니다 (DevKit 코드는 비상업 라이선스라 가져오지 않음):
 *   https://developers.openai.com/siwc/token-sharing-open-source/sign-in
 *   https://developers.openai.com/siwc/token-sharing-open-source/profiles-and-sessions
 *   https://developers.openai.com/siwc/token-sharing-open-source/errors-and-recovery
 * - 처음 등록: client_id=dynamic_agent_client + ext_agent_host_id + agent_name_hint → 콜백이 발급한 client_id를 저장
 * - 리다이렉트: http://127.0.0.1:<port>/api/ai/chatgpt/callback (localhost 금지, 경로 고정)
 * - 토큰: 액세스 1시간 · 리프레시 30일(회전). 갱신은 한 번에 하나만(직렬화)
 * - 토큰은 서버의 암호화 파일에만 (브라우저·로그·URL에 두지 않음)
 */

export const AGENT_NAME = "imyong-coach";
export const CALLBACK_PATH = "/api/ai/chatgpt/callback";
const RESOURCE = "https://api.openai.com/v1";
const SCOPES = "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct";
export const PLAN_SCOPE = "chatgpt.tokens.use.direct";
const PENDING_TTL_MS = 10 * 60_000;
const REFRESH_MARGIN_MS = 5 * 60_000;

export interface ChatgptSaved {
  /** 이 컴퓨터(호스트)의 고정 식별자 — 처음 로그인 전에 한 번 만들고 계속 씀 */
  hostId: string;
  registration?: { clientId: string; subject: string; email: string | null; idToken: string };
  tokens?: { accessToken: string; refreshToken: string | null; expiresAt: number; scopes: string[] };
  model?: string | null;
  welcomed?: boolean;
  pending?: { state: string; nonce: string; verifier: string; redirectUri: string; clientId: string; createdAt: number };
}

export interface ChatgptDeps {
  authBase: string;
  apiBase: string;
  store: { read(): ChatgptSaved | null; write(v: ChatgptSaved): void };
  fetch: typeof fetch;
  now: () => number;
  /** ID 토큰 서명 검증용 키 (기본: OpenAI 공개 JWKS) */
  jwks?: JWTVerifyGetKey;
}

const b64url = (buf: Buffer) => buf.toString("base64url");
const random = () => b64url(crypto.randomBytes(32));

/** 갱신 오류 중 '다시 로그인해야 하는' 것 (공식 문서 Refresh errors) */
const DEAD_REFRESH = new Set([
  "invalid_grant",
  "invalid_refresh_token",
  "token_expired",
  "refresh_token_expired",
  "refresh_token_invalidated",
  "refresh_token_reused",
]);

export function createChatgpt(deps: ChatgptDeps) {
  const load = (): ChatgptSaved => deps.store.read() ?? { hostId: `urn:uuid:${crypto.randomUUID()}` };
  const save = (s: ChatgptSaved) => deps.store.write(s);
  let jwks: JWTVerifyGetKey | null = deps.jwks ?? null;
  let refreshing: Promise<string> | null = null;
  let modelCache: { at: number; token: string; list: { slug: string; name: string }[] } | null = null;

  async function postForm(url: string, form: Record<string, string>) {
    const res = await deps.fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams(form).toString(),
      signal: AbortSignal.timeout(15_000),
    });
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { ok: res.ok, status: res.status, body };
  }

  async function verifyIdToken(idToken: string, clientId: string, nonce: string | null) {
    if (!jwks) {
      const disc = (await (await deps.fetch(`${deps.authBase}/.well-known/openid-configuration`, { signal: AbortSignal.timeout(15_000) })).json()) as { jwks_uri: string };
      jwks = createRemoteJWKSet(new URL(disc.jwks_uri));
    }
    const { payload } = await jwtVerify(idToken, jwks, { issuer: deps.authBase, audience: clientId });
    if (nonce !== null && payload.nonce !== nonce) throw new Error("ID 토큰 nonce가 맞지 않습니다.");
    return { subject: String(payload.sub), email: typeof payload.email === "string" ? payload.email : null };
  }

  function storeTokens(s: ChatgptSaved, body: Record<string, unknown>) {
    const expiresIn = Number(body.expires_in ?? 3600);
    s.tokens = {
      accessToken: String(body.access_token),
      // 회전: 새 리프레시 토큰이 오면 반드시 함께 바꿈
      refreshToken: typeof body.refresh_token === "string" ? body.refresh_token : (s.tokens?.refreshToken ?? null),
      expiresAt: deps.now() + expiresIn * 1000,
      scopes: String(body.scope ?? "").split(/\s+/).filter(Boolean),
    };
  }

  return {
    /** 로그인 시작: 브라우저를 보낼 OpenAI 주소 */
    startAuthorization(redirectUri: string): string {
      const s = load();
      const verifier = random();
      const state = random();
      const nonce = random();
      const clientId = s.registration?.clientId ?? "dynamic_agent_client";
      s.pending = { state, nonce, verifier, redirectUri, clientId, createdAt: deps.now() };
      save(s);
      const q = new URLSearchParams({
        client_id: clientId,
        ext_agent_host_id: s.hostId,
        response_type: "code",
        redirect_uri: redirectUri,
        scope: SCOPES,
        resource: RESOURCE,
        state,
        nonce,
        code_challenge_method: "S256",
        code_challenge: b64url(crypto.createHash("sha256").update(verifier).digest()),
      });
      if (s.registration) {
        q.set("id_token_hint", s.registration.idToken);
        if (s.registration.email) q.set("login_hint", s.registration.email);
      } else {
        q.set("agent_name_hint", AGENT_NAME);
      }
      return `${deps.authBase}/api/accounts/authorize?${q.toString()}`;
    },

    /** 콜백 처리. 성공하면 null, 아니면 화면에 보여 줄 안내 */
    async completeAuthorization(params: URLSearchParams): Promise<string | null> {
      const s = load();
      const p = s.pending;
      if (!p || params.get("state") !== p.state || deps.now() - p.createdAt > PENDING_TTL_MS) {
        return "로그인 요청이 만료되었거나 올바르지 않아요. 다시 'ChatGPT로 계속하기'를 눌러 주세요.";
      }
      delete s.pending;
      save(s);
      if (params.get("error")) {
        return params.get("error") === "access_denied"
          ? "ChatGPT 플랜 사용을 허용하지 않았어요. 필요할 때 다시 연결할 수 있어요."
          : "ChatGPT 로그인에 실패했어요. 다시 시도해 주세요.";
      }
      const code = params.get("code");
      if (!code) return "ChatGPT 로그인 결과에 인증 코드가 없어요. 다시 시도해 주세요.";
      const issued = params.get("client_id");
      let clientId = p.clientId;
      if (clientId === "dynamic_agent_client") {
        if (!issued) return "ChatGPT 앱 등록이 끝나지 않았어요. 다시 시도해 주세요.";
        clientId = issued;
      } else if (issued && issued !== clientId) {
        return "다른 앱 등록으로 돌아왔어요. 연결을 해제한 뒤 다시 시도해 주세요.";
      }

      const ex = await postForm(`${deps.authBase}/api/accounts/oauth/token`, {
        grant_type: "authorization_code",
        client_id: clientId,
        code,
        code_verifier: p.verifier,
        redirect_uri: p.redirectUri,
        resource: RESOURCE,
      });
      if (!ex.ok || typeof ex.body.access_token !== "string" || typeof ex.body.id_token !== "string") {
        return "ChatGPT 인증 코드를 토큰으로 바꾸지 못했어요. 다시 시도해 주세요.";
      }
      let who: { subject: string; email: string | null };
      try {
        who = await verifyIdToken(ex.body.id_token, clientId, p.nonce);
      } catch {
        return "ChatGPT 로그인 정보를 확인하지 못했어요(ID 토큰 검증 실패). 다시 시도해 주세요.";
      }
      // 다시 로그인했는데 다른 계정이면 기존 등록을 덮어쓰지 않음
      if (s.registration && s.registration.subject !== who.subject) {
        return "처음 연결한 ChatGPT 계정과 다른 계정이에요. 연결을 해제한 뒤 다시 연결해 주세요.";
      }
      s.registration = { clientId, subject: who.subject, email: who.email, idToken: ex.body.id_token };
      storeTokens(s, ex.body);
      save(s);
      modelCache = null;
      return null;
    },

    /** 유효한 액세스 토큰 (만료 5분 전이면 갱신, 동시에 한 번만) */
    async accessToken(): Promise<string> {
      const s = load();
      const t = s.tokens;
      if (!s.registration || !t) throw new GeminiError("PLAN_UNAVAILABLE", "ChatGPT가 연결되어 있지 않아요. 입력 화면에서 'ChatGPT로 계속하기'를 눌러 연결하세요.");
      if (!t.scopes.includes(PLAN_SCOPE)) {
        throw new GeminiError("PLAN_UNAVAILABLE", "ChatGPT 플랜 사용이 허용되지 않았어요. 연결을 해제한 뒤 다시 연결하면서 플랜 사용을 허용해 주세요.");
      }
      if (t.expiresAt - deps.now() > REFRESH_MARGIN_MS) return t.accessToken;
      refreshing ??= (async () => {
        try {
          const cur = load();
          if (!cur.tokens?.refreshToken || !cur.registration) throw new GeminiError("PLAN_UNAVAILABLE", "ChatGPT 연결이 만료되었어요. 다시 연결해 주세요.");
          const r = await postForm(`${deps.authBase}/api/accounts/oauth/token`, {
            grant_type: "refresh_token",
            client_id: cur.registration.clientId,
            refresh_token: cur.tokens.refreshToken,
            resource: RESOURCE,
          });
          if (!r.ok || typeof r.body.access_token !== "string") {
            const code = String(r.body.error ?? "");
            if (DEAD_REFRESH.has(code)) {
              const latest = load();
              delete latest.tokens; // 쓸 수 없는 토큰은 지우고 등록(client_id)은 남김
              save(latest);
              throw new GeminiError("PLAN_UNAVAILABLE", "ChatGPT 연결이 끊어졌어요(로그아웃·연결 해제). 다시 연결해 주세요.", code);
            }
            throw new GeminiError("SERVER_BUSY", "ChatGPT 연결을 갱신하지 못했어요. 잠시 뒤 다시 시도하세요.", `HTTP ${r.status} ${code}`.trim());
          }
          // 네트워크를 기다리는 사이 바뀐 다른 값(고른 모델 등)을 덮어쓰지 않게 다시 읽고 토큰만 바꿔 저장
          const latest = load();
          storeTokens(latest, r.body);
          save(latest);
          return latest.tokens!.accessToken;
        } finally {
          refreshing = null;
        }
      })();
      return refreshing;
    },

    async models(token: string): Promise<{ slug: string; name: string }[]> {
      if (modelCache && modelCache.token === token && deps.now() - modelCache.at < 10 * 60_000) return modelCache.list;
      const res = await deps.fetch(`${deps.apiBase}/models`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15_000) });
      if (!res.ok) return [];
      const body = (await res.json().catch(() => ({}))) as { models?: { slug?: string; display_name?: string; visibility?: string }[] };
      const list = (body.models ?? [])
        .filter((m) => m.visibility === "list" && m.slug)
        .map((m) => ({ slug: String(m.slug), name: String(m.display_name ?? m.slug) }));
      modelCache = { at: deps.now(), token, list };
      return list;
    },

    async status(): Promise<Omit<ChatgptStatus, "enabled" | "reason">> {
      const s = load();
      const connected = Boolean(s.registration && s.tokens);
      const planEnabled = Boolean(s.tokens?.scopes.includes(PLAN_SCOPE));
      let models: { slug: string; name: string }[] = [];
      if (connected && planEnabled) {
        try {
          models = await this.models(await this.accessToken());
        } catch {
          /* 갱신 실패 등은 분석할 때 안내 */
        }
      }
      const fresh = load(); // 갱신 실패로 토큰이 지워졌을 수 있음
      const model = s.model && models.some((m) => m.slug === s.model) ? s.model : (models[0]?.slug ?? null);
      return {
        connected: Boolean(fresh.registration && fresh.tokens),
        email: fresh.registration?.email ?? null,
        planEnabled,
        models,
        model,
        welcomed: Boolean(fresh.welcomed),
      };
    },

    setModel(slug: string) {
      const s = load();
      s.model = slug.slice(0, 100);
      save(s);
    },
    selectedModel(): string | null {
      return load().model ?? null;
    },
    markWelcomed() {
      const s = load();
      s.welcomed = true;
      save(s);
    },

    /** 연결 해제: 리프레시 토큰 폐기를 시도하고 토큰을 지움 (등록·호스트 ID는 다음 연결을 위해 남김) */
    async disconnect(): Promise<{ revoked: boolean }> {
      const s = load();
      let revoked = false;
      if (s.tokens?.refreshToken && s.registration) {
        try {
          const disc = (await (await deps.fetch(`${deps.authBase}/.well-known/openid-configuration`, { signal: AbortSignal.timeout(15_000) })).json()) as { revocation_endpoint?: string };
          if (disc.revocation_endpoint) {
            const r = await postForm(disc.revocation_endpoint, {
              token: s.tokens.refreshToken,
              token_type_hint: "refresh_token",
              client_id: s.registration.clientId,
            });
            revoked = r.ok;
          }
        } catch {
          /* 폐기를 확인하지 못해도 이 컴퓨터의 토큰은 지움 — 화면에서 안내 */
        }
      }
      delete s.tokens;
      delete s.pending;
      s.welcomed = false;
      save(s);
      modelCache = null;
      return { revoked };
    },
  };
}

export type ChatgptClient = ReturnType<typeof createChatgpt>;
