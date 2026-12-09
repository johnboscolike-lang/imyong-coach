// 서버·브라우저(웹판) 공용 — 비밀 정보 없음
import { ApiError } from "@google/genai";
import type { GeminiErrorCode } from "@/lib/gemini/events";
import { MODEL_OPTIONS, modelLabel } from "@/lib/models";
import { redactSecrets } from "@/lib/redact";

export class GeminiError extends Error {
  constructor(
    public code: GeminiErrorCode,
    message: string,
    /** 원래 오류 문구(HTTP 상태 등) — '오류 정보 복사'용. 키·토큰은 가린 상태 */
    public detail?: string,
  ) {
    super(message);
  }
}

/** SDK·네트워크 오류의 원래 내용 (안내 문구로 바꾸면서 사라지는 정보) */
function technicalDetail(err: unknown, status: number | undefined, raw: string): string {
  const name = err instanceof Error && err.name && err.name !== "Error" ? err.name : null;
  const text = redactSecrets(raw).replace(/\s+/g, " ").trim().slice(0, 400);
  return [status !== undefined && `HTTP ${status}`, name, text].filter(Boolean).join(" · ");
}

/**
 * Gemini/SDK 오류를 사용자가 바로 조치할 수 있는 한국어 메시지로 바꿉니다.
 * context: 업로드 중 오류인지, 분석 중 오류인지 (같은 404라도 의미가 다름)
 */
export function toGeminiError(err: unknown, model: string, context: "upload" | "analyze"): GeminiError {
  if (err instanceof GeminiError) return err;
  const raw = err instanceof Error ? err.message : String(err);
  const status = err instanceof ApiError ? err.status : undefined;
  const e = classify(raw, status, model, context);
  e.detail = technicalDetail(err, status, raw);
  return e;
}

function classify(raw: string, status: number | undefined, model: string, context: "upload" | "analyze"): GeminiError {
  const text = raw.toLowerCase();

  if (text.includes("api key not valid") || text.includes("api_key_invalid") || status === 401) {
    return new GeminiError("INVALID_KEY", "Gemini API 키가 올바르지 않습니다. .env.local의 GEMINI_API_KEY를 확인하세요.");
  }
  if (isPaidOnly(status, text)) {
    const cheaper = MODEL_OPTIONS[0];
    const alt = model === cheaper.id ? "" : ` 입력 화면에서 ${cheaper.label}을(를) 고르거나,`;
    return new GeminiError(
      "PAID_ONLY",
      `이 API 키(무료 등급)로는 '${modelLabel(model)}' 모델을 쓸 수 없습니다.${alt} Google AI Studio에서 결제를 연결해 유료 등급으로 바꾸세요.`,
    );
  }
  if (status === 429 || text.includes("resource_exhausted") || text.includes("quota")) {
    return new GeminiError(
      "RATE_LIMIT",
      isDailyQuota(text)
        ? "오늘 쓸 수 있는 Gemini 사용량을 다 썼습니다. 내일 다시 시도하거나, 무료 등급이라면 Google AI Studio에서 결제를 연결하세요."
        : "짧은 시간에 요청이 몰려 Gemini 사용 한도(분당)를 넘었습니다. 1~2분 뒤 다시 시도하세요.",
    );
  }
  if (
    (status === 404 || status === 400) &&
    (text.includes("models/") ||
      text.includes("is not found for api version") ||
      text.includes("not supported for generatecontent") ||
      text.includes("no longer available"))
  ) {
    const other = MODEL_OPTIONS.find((m) => m.id !== model);
    return new GeminiError(
      "MODEL_NOT_FOUND",
      `모델 '${modelLabel(model)}'을(를) 지금 사용할 수 없습니다(서비스 종료·새 사용자 제한 등).${other ? ` 입력 화면에서 ${other.label} 등 다른 모델을 골라 다시 분석하세요.` : ""}`,
    );
  }
  if (context === "upload" && status !== undefined && status < 500 && status !== 403) {
    return new GeminiError("UPLOAD_FAILED", `Gemini 업로드에 실패했습니다 (HTTP ${status}). ${redactSecrets(raw).slice(0, 200)}`);
  }
  if (context === "analyze" && (status === 403 || status === 404) && (text.includes("file") || text.includes("permission"))) {
    return new GeminiError("FILE_EXPIRED", "업로드한 영상이 만료되었거나 접근할 수 없습니다. 다시 업로드합니다.");
  }
  if (status === 403) {
    return new GeminiError("INVALID_KEY", "이 API 키로는 Gemini API를 사용할 권한이 없습니다. 키의 프로젝트 설정을 확인하세요.");
  }
  if (status !== undefined && status >= 500) {
    return new GeminiError("SERVER_BUSY", "Gemini 서버가 혼잡하거나 일시적인 오류가 발생했습니다. 잠시 후 다시 시도하세요.");
  }
  if (status === 400) {
    return new GeminiError("BAD_REQUEST", `Gemini가 요청을 거부했습니다: ${redactSecrets(raw).slice(0, 300)}`);
  }
  if (text.includes("fetch failed") || text.includes("enotfound") || text.includes("econnrefused") || text.includes("network")) {
    return new GeminiError("SERVER_BUSY", "Gemini 서버에 연결하지 못했습니다. 인터넷 연결을 확인하세요.");
  }
  return new GeminiError("UNKNOWN", redactSecrets(raw).slice(0, 400) || "알 수 없는 오류가 발생했습니다.");
}

/** 무료 등급에서 쓸 수 없는 모델 (예: 'limit: 0' 한도, 결제 필요 안내) */
function isPaidOnly(status: number | undefined, text: string): boolean {
  if (status !== 429 && status !== 403 && status !== 400) return false;
  return (
    /limit:\s*0\b/.test(text) ||
    text.includes("requires billing") ||
    text.includes("billing to be enabled") ||
    (/free[ _-]?tier/.test(text) && (text.includes("not available") || text.includes("not supported")))
  );
}

const isDailyQuota = (text: string) => /per[ _-]?day|perday|daily/.test(text);

/**
 * 잠시 뒤 다시 시도하면 될 오류인지 → 기다릴 시간(ms), 아니면 null
 *  - 5xx(혼잡·일시 오류), 연결 끊김: 5초 → 15초
 *  - 429 분당 한도: 서버가 알려 준 대기 시간(최대 60초), 없으면 15초 → 30초
 *  - 무료 등급 불가·하루 한도·키 오류 등은 다시 해도 같으므로 null
 */
export function transientRetryDelay(err: unknown, attempt: number): number | null {
  if (err instanceof GeminiError) return null;
  const status = err instanceof ApiError ? err.status : undefined;
  const text = (err instanceof Error ? err.message : String(err)).toLowerCase();
  if (status !== undefined && status >= 500) return attempt === 1 ? 5000 : 15000;
  if (status === 429) {
    if (isPaidOnly(status, text) || isDailyQuota(text)) return null;
    const hinted = text.match(/retry in ([\d.]+)\s*s/) ?? text.match(/"retrydelay":\s*"([\d.]+)s"/);
    const seconds = hinted ? Number(hinted[1]) : NaN;
    if (Number.isFinite(seconds)) return seconds > 60 ? null : Math.max(1000, Math.ceil(seconds * 1000) + 500);
    return attempt === 1 ? 15000 : 30000;
  }
  if (status === undefined && /fetch failed|econnreset|etimedout|socket hang up|network/.test(text)) {
    return attempt === 1 ? 5000 : 15000;
  }
  return null;
}

/** 모델이 영상 해상도(mediaResolution) 설정을 받아들이지 않은 경우인지 */
export function isMediaResolutionRejection(err: unknown): boolean {
  const status = err instanceof ApiError ? err.status : undefined;
  const text = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return status === 400 && (text.includes("media_resolution") || text.includes("mediaresolution") || text.includes("media resolution"));
}

/** 스키마가 너무 복잡하거나 지원하지 않는 기능이 있어 거부된 경우인지 */
export function isSchemaRejection(err: unknown): boolean {
  const status = err instanceof ApiError ? err.status : undefined;
  const text = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return status === 400 && (text.includes("schema") || text.includes("too many states") || text.includes("response_json_schema"));
}
