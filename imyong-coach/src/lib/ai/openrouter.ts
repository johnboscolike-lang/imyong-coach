import "server-only";
import crypto from "node:crypto";
import { z } from "zod";
import type { TokenUsage } from "@/lib/gemini/events";
import { GeminiError } from "@/lib/gemini/server/errors";
import { parseModelJson } from "@/lib/gemini/server/normalize";
import { chatError } from "@/lib/ai/judges";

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
/** OpenRouter 앱 표시용 헤더 (문서의 앱 귀속) */
export const OPENROUTER_HEADERS = { "HTTP-Referer": "https://github.com/dodeh1031/imyong-coach", "X-Title": "imyong-coach" };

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

/* ── 키 정보·모델 목록 ── */

export interface OpenRouterKeyInfo {
  usage: number | null;
  limit: number | null;
  limitRemaining: number | null;
  freeTier: boolean;
}

/** GET /api/v1/key — 남은 크레딧 한도 (https://openrouter.ai/docs/api/api-reference/api-keys/get-current-key) */
export async function openRouterKeyInfo(key: string, opts: { fetch?: typeof fetch; base?: string } = {}): Promise<OpenRouterKeyInfo> {
  const res = await (opts.fetch ?? fetch)(`${opts.base ?? `${OPENROUTER_SITE}/api/v1`}/key`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw chatError(res.status, await res.json().catch(() => null), "OpenRouter");
  const d = ((await res.json()) as { data?: Record<string, unknown> }).data ?? {};
  const num = (v: unknown) => (typeof v === "number" ? v : null);
  return { usage: num(d.usage), limit: num(d.limit), limitRemaining: num(d.limit_remaining), freeTier: d.is_free_tier === true };
}

export interface OpenRouterModel {
  id: string;
  name: string;
  video: boolean;
}

let modelCache: { at: number; list: OpenRouterModel[] } | null = null;

/** 공개 모델 목록 (키 없이 조회, 1시간 기억) */
export async function openRouterModels(opts: { fetch?: typeof fetch; base?: string; now?: number } = {}): Promise<OpenRouterModel[]> {
  const now = opts.now ?? Date.now();
  if (modelCache && now - modelCache.at < 3_600_000) return modelCache.list;
  const res = await (opts.fetch ?? fetch)(`${opts.base ?? `${OPENROUTER_SITE}/api/v1`}/models`, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) return modelCache?.list ?? [];
  const data = ((await res.json()) as { data?: { id?: string; name?: string; architecture?: { input_modalities?: string[] } }[] }).data ?? [];
  const list = data
    .filter((m) => m.id && !m.id.endsWith(":batch"))
    .map((m) => ({ id: String(m.id), name: String(m.name ?? m.id), video: Boolean(m.architecture?.input_modalities?.includes("video")) }));
  modelCache = { at: now, list };
  return list;
}

/** 채점 기본값: Claude(Sonnet → Opus → 아무 Claude) → 목록 첫 모델 */
export function pickJudgeModel(list: OpenRouterModel[]): string | null {
  const ids = list.map((m) => m.id);
  const claude = ids.filter((id) => id.startsWith("anthropic/claude"));
  return claude.find((id) => id.includes("sonnet")) ?? claude.find((id) => id.includes("opus")) ?? claude[0] ?? ids[0] ?? null;
}

/** 영상 인식 기본값: 영상을 받는 Gemini(이 앱 기본과 같은 Hydrogen 우선) */
export function pickPerceptionModel(list: OpenRouterModel[]): string | null {
  const video = list.filter((m) => m.video).map((m) => m.id);
  return video.find((id) => id === "google/gemini-4-hydrogen") ?? video.find((id) => id.startsWith("google/gemini")) ?? video[0] ?? null;
}

/* ── 영상 → JSON (인식·다시 연습 확인을 OpenRouter의 영상 모델로) ── */

/**
 * 영상(분석용 압축본, base64)을 Chat Completions video_url로 보내 JSON을 받습니다.
 * ponytail: 영상을 요청 본문에 통째로 실음 — 분석용 압축본(초당 1장·480p)이라 15분 영상도 수십 MB 이하. 더 길면 OpenRouter 한도에 걸릴 수 있음.
 */
export async function openRouterVideoJson<T>(opts: {
  key: string;
  model: string;
  system: string;
  text: string;
  video: { mime: string; base64: string };
  schema: z.ZodType<T>;
  signal: AbortSignal;
  base?: string;
  fetch?: typeof fetch;
}): Promise<{ value: T; usage: TokenUsage | null }> {
  const res = await (opts.fetch ?? fetch)(`${opts.base ?? `${OPENROUTER_SITE}/api/v1`}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${opts.key}`, "Content-Type": "application/json", ...OPENROUTER_HEADERS },
    body: JSON.stringify({
      model: opts.model,
      messages: [
        { role: "system", content: opts.system },
        {
          role: "user",
          content: [
            { type: "video_url", video_url: { url: `data:${opts.video.mime};base64,${opts.video.base64}` } },
            { type: "text", text: opts.text },
          ],
        },
      ],
      response_format: { type: "json_schema", json_schema: { name: "result", strict: false, schema: z.toJSONSchema(opts.schema) } },
    }),
    signal: opts.signal,
  });
  if (!res.ok) throw chatError(res.status, await res.json().catch(() => null), "OpenRouter");
  const body = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  const parsed = opts.schema.safeParse(parseModelJson(body.choices?.[0]?.message?.content ?? ""));
  if (!parsed.success) throw new GeminiError("BAD_RESPONSE", "영상 인식 결과 형식이 맞지 않아요. 다시 시도해 주세요.");
  const u = body.usage;
  return {
    value: parsed.data,
    usage: u ? { prompt: u.prompt_tokens ?? null, output: u.completion_tokens ?? null, thoughts: null, total: (u.prompt_tokens ?? 0) + (u.completion_tokens ?? 0) } : null,
  };
}
