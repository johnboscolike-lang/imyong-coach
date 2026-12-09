import "server-only";
import crypto from "node:crypto";

/**
 * OpenRouter — 한 번 로그인으로 Claude·Gemini·GPT 등을 내 OpenRouter 크레딧으로 쓰기.
 * 공식 OAuth PKCE (https://openrouter.ai/docs/guides/overview/auth/oauth):
 *   https://openrouter.ai/auth?callback_url=…&code_challenge=…&code_challenge_method=S256&state=…
 *   → 콜백 ?code=… → POST https://openrouter.ai/api/v1/auth/keys { code, code_verifier, code_challenge_method } → { key }
 * 로컬 콜백은 어떤 포트든 허용(문서). 키는 settings.json(암호화)에만 저장.
 * Claude 구독(Pro·Max) 로그인은 Anthropic 약관상 다른 앱에서 쓸 수 없어서, Claude는 이 경로나 API 키로 씁니다.
 */

export const OPENROUTER_SITE = "https://openrouter.ai";
export const OPENROUTER_CALLBACK_PATH = "/api/ai/openrouter/callback";
const PENDING_TTL_MS = 10 * 60_000;

const g = globalThis as unknown as { __imyongOrPending?: Map<string, { verifier: string; at: number }> };
const pending = (g.__imyongOrPending ??= new Map());

export function startOpenRouterLogin(callbackUrl: string, now = Date.now(), site = OPENROUTER_SITE): string {
  for (const [k, v] of pending) if (now - v.at > PENDING_TTL_MS) pending.delete(k);
  const verifier = crypto.randomBytes(32).toString("base64url");
  const state = crypto.randomBytes(16).toString("base64url");
  pending.set(state, { verifier, at: now });
  const q = new URLSearchParams({
    callback_url: callbackUrl,
    code_challenge: crypto.createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    state,
    key_label: "imyong-coach",
  });
  return `${site}/auth?${q.toString()}`;
}

/** 콜백: 성공하면 키, 실패하면 안내 문구 */
export async function completeOpenRouterLogin(
  params: URLSearchParams,
  opts: { fetch?: typeof fetch; now?: number; site?: string } = {},
): Promise<{ key: string } | { error: string }> {
  const state = params.get("state") ?? "";
  const p = pending.get(state);
  pending.delete(state);
  if (!p || (opts.now ?? Date.now()) - p.at > PENDING_TTL_MS) return { error: "로그인 요청이 만료되었어요. 다시 'OpenRouter로 로그인'을 눌러 주세요." };
  const code = params.get("code");
  if (!code) return { error: "OpenRouter 로그인을 취소했거나 인증 코드가 없어요." };
  const res = await (opts.fetch ?? fetch)(`${opts.site ?? OPENROUTER_SITE}/api/v1/auth/keys`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code, code_verifier: p.verifier, code_challenge_method: "S256" }),
    signal: AbortSignal.timeout(15_000),
  });
  const body = (await res.json().catch(() => ({}))) as { key?: string };
  if (!res.ok || !body.key) return { error: "OpenRouter 인증 코드를 키로 바꾸지 못했어요(만료되었을 수 있어요). 다시 시도해 주세요." };
  return { key: body.key };
}

export * from "@/lib/ai/openrouterApi";
