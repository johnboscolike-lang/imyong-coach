// 서버·브라우저(웹판) 공용 — 비밀 정보 없음
import type { TokenUsage } from "@/lib/gemini/events";
import { GeminiError } from "@/lib/gemini/server/errors";
import { redactSecrets } from "@/lib/redact";

/**
 * 2단계 분석의 '채점' 엔진 (텍스트 + 문제지 이미지·PDF → 리포트 JSON 글).
 * 구현이 둘뿐이라 여기 한 파일에 둡니다:
 *  - Responses API (OpenAI 형식): ChatGPT 플랜(SIWC 액세스 토큰) · OpenAI API 키 · xAI API 키
 *  - Anthropic Messages API: Claude API 키
 * 둘 다 스트리밍(SSE)으로 받아 진행률을 알리고, 오류는 화면 안내용 코드(GeminiError)로 바꿉니다.
 * 구조화 출력(json_schema)은 ChatGPT 플랜에서 지원 여부가 문서에 없어 쓰지 않고, 스키마를 지시문에 넣은 뒤
 * 받은 JSON을 기존 zod 검증(toReport)으로 확인합니다.
 */

export interface Attachment {
  mime: string;
  name: string;
  base64: string;
}

export interface JudgeRequest {
  system: string;
  text: string;
  attachments: Attachment[];
  signal: AbortSignal;
  onChars?: (chars: number) => void;
}

export interface JudgeResult {
  text: string;
  usage: TokenUsage | null;
}

export type Judge = (req: JudgeRequest) => Promise<JudgeResult>;

/* ── SSE ── */

/** text/event-stream 본문 → { event, data } (data는 JSON이면 객체) */
export async function* readSse(body: ReadableStream<Uint8Array>): AsyncGenerator<{ event: string; data: unknown }> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let event = "";
  let data: string[] = [];
  const flush = () => {
    if (!data.length) return null;
    const raw = data.join("\n");
    data = [];
    const ev = event;
    event = "";
    if (raw === "[DONE]") return null;
    try {
      return { event: ev, data: JSON.parse(raw) as unknown };
    } catch {
      return { event: ev, data: raw };
    }
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (value) buffer += decoder.decode(value, { stream: true });
    let nl: number;
    while ((nl = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, nl).replace(/\r$/, "");
      buffer = buffer.slice(nl + 1);
      if (line === "") {
        const item = flush();
        if (item) yield item;
      } else if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
    }
    if (done) break;
  }
  const last = flush();
  if (last) yield last;
}

const detailOf = (status: number, body: unknown) => redactSecrets(`HTTP ${status} ${JSON.stringify(body ?? "").slice(0, 300)}`);

/* ── Responses API (ChatGPT 플랜 · OpenAI · xAI) ── */

/** ChatGPT 플랜·Responses 오류 → 안내 코드 (공식 오류 표: siwc/token-sharing-open-source/errors-and-recovery) */
export function responsesError(status: number, body: unknown, plan: boolean, label: string): GeminiError {
  const b = (body ?? {}) as { error?: { code?: string; message?: string; param?: string }; detail?: string };
  const code = b.error?.code ?? "";
  const detail = detailOf(status, body);
  if (code === "subscription_sharing_usage_limit_exceeded") {
    return new GeminiError(
      "PLAN_LIMIT",
      "ChatGPT 플랜(또는 이 앱에 허용한) 사용 한도에 도달했어요. ChatGPT 설정 → 사용량에서 확인하거나, Gemini로 다시 분석할 수 있어요.",
      detail,
    );
  }
  if (
    code === "subscription_sharing_user_not_eligible" ||
    code === "subscription_sharing_invalid_user" ||
    code === "subscription_sharing_route_not_supported" ||
    code.startsWith("chatpass_v2_") ||
    (plan && (status === 401 || status === 403))
  ) {
    return new GeminiError("PLAN_UNAVAILABLE", "이 ChatGPT 계정으로는 지금 플랜 사용을 할 수 없어요(계정·지역·연결 해제 등). 연결 상태를 확인하고 다시 연결해 주세요.", detail);
  }
  if (code === "subscription_sharing_unsupported_capability" || status === 400) {
    return new GeminiError("BAD_REQUEST", `${label}이(가) 이 요청 형식을 받지 않았어요${b.error?.param ? ` (${b.error.param})` : ""}.`, detail);
  }
  if (status === 401 || status === 403) return new GeminiError("INVALID_KEY", `${label} API 키가 올바르지 않거나 권한이 없어요. .env.local을 확인하세요.`, detail);
  if (status === 404) return new GeminiError("MODEL_NOT_FOUND", `${label}에서 설정한 모델을 찾지 못했어요. 모델 이름을 확인하세요.`, detail);
  if (status === 429) return new GeminiError("RATE_LIMIT", `${label} 사용 한도(분당·일일)에 걸렸어요. 잠시 뒤 다시 시도하세요.`, detail);
  if (status >= 500 || code.endsWith("_unavailable")) return new GeminiError("SERVER_BUSY", `${label} 서버가 혼잡해요. 잠시 뒤 다시 시도하세요.`, detail);
  return new GeminiError("UNKNOWN", `${label} 요청이 실패했어요.`, detail);
}

export function responsesJudge(opts: {
  baseUrl: string;
  token: () => Promise<string>;
  model: string;
  /** ChatGPT 플랜이면 true — 공식 요구: store:false, stream:true, 금지 필드 보내지 않기 */
  plan: boolean;
  label: string;
  fetch?: typeof fetch;
}): Judge {
  const doFetch = opts.fetch ?? fetch;
  return async (req) => {
    const content: unknown[] = [{ type: "input_text", text: req.text }];
    for (const a of req.attachments) {
      const url = `data:${a.mime};base64,${a.base64}`;
      content.push(a.mime === "application/pdf" ? { type: "input_file", filename: a.name || "problem.pdf", file_data: url } : { type: "input_image", image_url: url });
    }
    const res = await doFetch(`${opts.baseUrl}/responses`, {
      method: "POST",
      headers: { Authorization: `Bearer ${await opts.token()}`, "Content-Type": "application/json", Accept: "text/event-stream" },
      body: JSON.stringify({ model: opts.model, instructions: req.system, input: [{ role: "user", content }], store: false, stream: true }),
      signal: req.signal,
    });
    if (!res.ok || !res.body) throw responsesError(res.status, await res.json().catch(() => null), opts.plan, opts.label);

    let text = "";
    let usage: TokenUsage | null = null;
    let completed = false;
    for await (const { data } of readSse(res.body)) {
      const e = data as { type?: string; delta?: string; response?: { usage?: Record<string, unknown>; error?: { code?: string } }; error?: unknown };
      if (e.type === "response.output_text.delta" && typeof e.delta === "string") {
        text += e.delta;
        req.onChars?.(text.length);
      } else if (e.type === "response.completed") {
        completed = true;
        const u = e.response?.usage as { input_tokens?: number; output_tokens?: number; output_tokens_details?: { reasoning_tokens?: number } } | undefined;
        if (u) {
          const thoughts = u.output_tokens_details?.reasoning_tokens ?? 0;
          usage = { prompt: u.input_tokens ?? null, output: (u.output_tokens ?? 0) - thoughts, thoughts, total: (u.input_tokens ?? 0) + (u.output_tokens ?? 0) };
        }
      } else if (e.type === "response.failed" || e.type === "error") {
        // 스트림이 열린 뒤 실패 (ChatGPT 플랜 한도 도달이 여기로 올 수 있음)
        const err = (e.response?.error ?? e.error ?? e) as { code?: string };
        const status = err.code === "subscription_sharing_usage_limit_exceeded" ? 429 : 500;
        throw responsesError(status, { error: err }, opts.plan, opts.label);
      }
    }
    if (!completed) throw new GeminiError("TRUNCATED", `${opts.label} 응답이 끝나기 전에 연결이 끊겼어요. 다시 시도해 주세요.`);
    return { text, usage };
  };
}

/* ── Anthropic Messages API (Claude API 키) ── */

// ponytail: 출력 상한 고정. 리포트가 잘리면(TRUNCATED) 모델에 맞게 올리거나 환경변수로 빼기
const ANTHROPIC_MAX_TOKENS = 32_000;

export function anthropicJudge(opts: { baseUrl: string; apiKey: string; model: string; fetch?: typeof fetch; headers?: Record<string, string> }): Judge {
  const doFetch = opts.fetch ?? fetch;
  return async (req) => {
    const content: unknown[] = req.attachments.map((a) => ({
      type: a.mime === "application/pdf" ? "document" : "image",
      source: { type: "base64", media_type: a.mime, data: a.base64 },
    }));
    content.push({ type: "text", text: req.text });
    const res = await doFetch(`${opts.baseUrl}/v1/messages`, {
      method: "POST",
      headers: { "x-api-key": opts.apiKey, "anthropic-version": "2023-06-01", "Content-Type": "application/json", ...opts.headers },
      body: JSON.stringify({ model: opts.model, max_tokens: ANTHROPIC_MAX_TOKENS, system: req.system, messages: [{ role: "user", content }], stream: true }),
      signal: req.signal,
    });
    if (!res.ok || !res.body) {
      const status = res.status === 529 ? 503 : res.status;
      throw responsesError(status, await res.json().catch(() => null), false, "Claude");
    }
    let text = "";
    let prompt: number | null = null;
    let output: number | null = null;
    let stop: string | null = null;
    for await (const { data } of readSse(res.body)) {
      const e = data as {
        type?: string;
        delta?: { type?: string; text?: string; stop_reason?: string };
        message?: { usage?: { input_tokens?: number } };
        usage?: { output_tokens?: number };
        error?: { type?: string; message?: string };
      };
      if (e.type === "content_block_delta" && e.delta?.type === "text_delta" && e.delta.text) {
        text += e.delta.text;
        req.onChars?.(text.length);
      } else if (e.type === "message_start") prompt = e.message?.usage?.input_tokens ?? null;
      else if (e.type === "message_delta") {
        output = e.usage?.output_tokens ?? output;
        stop = e.delta?.stop_reason ?? stop;
      } else if (e.type === "error") {
        throw responsesError(e.error?.type === "overloaded_error" ? 503 : 500, e, false, "Claude");
      }
    }
    if (stop === "max_tokens") throw new GeminiError("TRUNCATED", "Claude 응답이 너무 길어 중간에 잘렸어요. 다시 시도해 주세요.");
    return { text, usage: { prompt, output, thoughts: null, total: prompt !== null && output !== null ? prompt + output : null } };
  };
}

/** 일시적 오류만 잠시 뒤 다시 (ChatGPT 플랜 한도·키 오류는 다시 해도 같으므로 바로 안내) */
export function judgeRetryDelay(err: unknown, attempt: number): number | null {
  if (!(err instanceof GeminiError)) return attempt === 1 ? 5000 : null; // 연결 끊김 등
  if (err.code === "SERVER_BUSY") return attempt === 1 ? 5000 : 15000;
  if (err.code === "RATE_LIMIT") return 15000;
  return null;
}

/* ── Chat Completions (OpenRouter · 내 PC의 Ollama·LM Studio 등 OpenAI 호환 서버) ── */

/** OpenRouter 크레딧 부족(402) 등 Chat Completions 전용 상태 */
export function chatError(status: number, body: unknown, label: string): GeminiError {
  if (status === 402) {
    return new GeminiError("QUOTA", `${label} 크레딧이 부족해요. 충전하거나 다른 연결로 분석하세요.`, detailOf(status, body));
  }
  return responsesError(status, body, false, label);
}

export function chatCompletionsJudge(opts: {
  baseUrl: string;
  token: () => Promise<string>;
  model: string;
  label: string;
  /** 문제지 첨부 보내기: all(이미지·PDF) · images(이미지만) · none(내 PC 작은 모델 등) */
  attachments: "all" | "images" | "none";
  /** 추가 헤더 (OpenRouter 앱 표시: HTTP-Referer·X-Title) */
  headers?: Record<string, string>;
  fetch?: typeof fetch;
}): Judge {
  const doFetch = opts.fetch ?? fetch;
  return async (req) => {
    const content: unknown[] = [{ type: "text", text: req.text }];
    for (const a of req.attachments) {
      const url = `data:${a.mime};base64,${a.base64}`;
      if (a.mime === "application/pdf") {
        if (opts.attachments === "all") content.push({ type: "file", file: { filename: a.name || "problem.pdf", file_data: url } });
      } else if (opts.attachments !== "none") content.push({ type: "image_url", image_url: { url } });
    }
    const res = await doFetch(`${opts.baseUrl}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${await opts.token()}`, "Content-Type": "application/json", Accept: "text/event-stream", ...opts.headers },
      body: JSON.stringify({
        model: opts.model,
        messages: [
          { role: "system", content: req.system },
          { role: "user", content: opts.attachments === "none" ? req.text : content },
        ],
        stream: true,
        stream_options: { include_usage: true },
      }),
      signal: req.signal,
    });
    if (!res.ok || !res.body) throw chatError(res.status, await res.json().catch(() => null), opts.label);

    let text = "";
    let usage: TokenUsage | null = null;
    let finish: string | null = null;
    for await (const { data } of readSse(res.body)) {
      const e = data as {
        choices?: { delta?: { content?: string }; finish_reason?: string | null }[];
        usage?: { prompt_tokens?: number; completion_tokens?: number; completion_tokens_details?: { reasoning_tokens?: number } };
        error?: { code?: number | string; message?: string };
      };
      if (e.error) throw chatError(typeof e.error.code === "number" ? e.error.code : 500, e, opts.label);
      const piece = e.choices?.[0]?.delta?.content;
      if (piece) {
        text += piece;
        req.onChars?.(text.length);
      }
      finish = e.choices?.[0]?.finish_reason ?? finish;
      if (e.usage) {
        const thoughts = e.usage.completion_tokens_details?.reasoning_tokens ?? 0;
        usage = {
          prompt: e.usage.prompt_tokens ?? null,
          output: (e.usage.completion_tokens ?? 0) - thoughts,
          thoughts,
          total: (e.usage.prompt_tokens ?? 0) + (e.usage.completion_tokens ?? 0),
        };
      }
    }
    if (finish === "length") throw new GeminiError("TRUNCATED", `${opts.label} 응답이 너무 길어 중간에 잘렸어요. 더 큰 모델을 고르거나 다시 시도해 주세요.`);
    return { text, usage };
  };
}
