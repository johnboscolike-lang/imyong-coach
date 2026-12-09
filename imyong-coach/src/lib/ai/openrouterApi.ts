// OpenRouter API (키 정보·모델 목록·영상 → JSON) — 서버·브라우저(웹판) 공용. 로그인(PKCE)은 openrouter.ts(서버)·web/openrouterLogin.ts(브라우저)
import { z } from "zod";
import type { TokenUsage } from "@/lib/gemini/events";
import { GeminiError } from "@/lib/gemini/server/errors";
import { parseModelJson } from "@/lib/gemini/server/normalize";
import { chatError } from "@/lib/ai/judges";

export const OPENROUTER_API = "https://openrouter.ai/api/v1";
/** OpenRouter 앱 표시용 헤더 (문서의 앱 귀속) */
export const OPENROUTER_HEADERS = { "HTTP-Referer": "https://github.com/johnboscolike-lang/imyong-coach", "X-Title": "imyong-coach" };

/* ── 키 정보·모델 목록 ── */

export interface OpenRouterKeyInfo {
  usage: number | null;
  limit: number | null;
  limitRemaining: number | null;
  freeTier: boolean;
}

/** GET /api/v1/key — 남은 크레딧 한도 (https://openrouter.ai/docs/api/api-reference/api-keys/get-current-key) */
export async function openRouterKeyInfo(key: string, opts: { fetch?: typeof fetch; base?: string } = {}): Promise<OpenRouterKeyInfo> {
  const res = await (opts.fetch ?? fetch)(`${opts.base ?? OPENROUTER_API}/key`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15_000) });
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
  const res = await (opts.fetch ?? fetch)(`${opts.base ?? OPENROUTER_API}/models`, { signal: AbortSignal.timeout(15_000) });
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
  const res = await (opts.fetch ?? fetch)(`${opts.base ?? OPENROUTER_API}/chat/completions`, {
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
