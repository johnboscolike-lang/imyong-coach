import "server-only";
import type { GeminiErrorCode, TokenUsage } from "@/lib/gemini/events";
import { foreignRequestReason } from "@/lib/gemini/server/util";
import { getEnv, type ServerEnv } from "@/lib/server/env";
import { log } from "@/lib/server/log";
import { checkQuota, checkRateLimit, finishUsage, startUsage, type PaidBy, type UsageKind } from "@/lib/server/quota";

/**
 * 모든 API 라우트의 입구 검사 (한 곳).
 *  - local: 지금과 같음 — 이 컴퓨터의 화면(localhost)에서 온 같은 출처 요청만. 사용자 = "local"
 *  - hosted: 로그인 세션 필수 + 출처(APP_URL) 검사 + AI 요청이면 분당 제한·일일 할당량·월 예산
 * AI 요청은 meterAi()로 사용량 표에 시작을 적고, 끝나면 ticket.finish()로 토큰·비용을 기록합니다.
 */

export interface Caller {
  id: string;
  email: string | null;
  name: string | null;
  hosted: boolean;
}

export interface UsageTicket {
  /** spent: 실패했지만 AI가 이미 일했을 수 있음(취소·응답 잘림·시간 초과 등) → 할당량에 셈 */
  finish(result: { ok: boolean; spent?: boolean; model: string | null; usage: TokenUsage | null }): void;
}

export type GuardFail = { ok: false; status: number; code: GeminiErrorCode; message: string };
export type GuardResult = { ok: true; caller: Caller } | GuardFail;

const NOOP_TICKET: UsageTicket = { finish() {} };

/** AI 호출 전에 끝나는 오류 (할당량에 세지 않음). 나머지 실패는 AI가 일했을 수 있으므로 셈 */
const PRE_CALL_ERRORS = new Set<GeminiErrorCode>([
  "NO_API_KEY",
  "INVALID_KEY",
  "MODEL_NOT_FOUND",
  "PAID_ONLY",
  "FILE_EXPIRED",
  "UPLOAD_FAILED",
  "BAD_REQUEST",
  "RATE_LIMIT",
  "QUOTA",
  "AUTH_REQUIRED",
  "PLAN_UNAVAILABLE",
]);
export const isSpentError = (code: GeminiErrorCode) => !PRE_CALL_ERRORS.has(code);
export const LOCAL_CALLER: Caller = { id: "local", email: null, name: null, hosted: false };

/** hosted: 상태를 바꾸는 요청은 같은 출처(APP_URL)에서 온 것만 */
export function hostedOriginReason(request: Request, appUrl: string): string | null {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD") return null;
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return "다른 사이트에서 보낸 요청은 받지 않습니다.";
  const origin = request.headers.get("origin");
  if (!origin) return site === "same-origin" ? null : "요청 출처를 확인할 수 없습니다.";
  return origin === new URL(appUrl).origin ? null : "다른 사이트에서 보낸 요청은 받지 않습니다.";
}

export async function guardRequest(request: Request): Promise<GuardResult> {
  let env: ServerEnv;
  try {
    env = getEnv();
  } catch (err) {
    log.error("config.invalid", { err });
    return { ok: false, status: 500, code: "UNKNOWN", message: "서버 설정이 올바르지 않습니다. 운영자에게 문의하세요." };
  }

  if (!env.hosted) {
    const reason = foreignRequestReason(request);
    return reason ? { ok: false, status: 403, code: "BAD_REQUEST", message: reason } : { ok: true, caller: LOCAL_CALLER };
  }

  const originProblem = hostedOriginReason(request, env.APP_URL!);
  if (originProblem) return { ok: false, status: 403, code: "BAD_REQUEST", message: originProblem };

  const { getSessionUser } = await import("@/lib/server/auth");
  const user = await getSessionUser(request.headers).catch((err) => {
    log.error("auth.session_failed", { err });
    return null;
  });
  if (!user) return { ok: false, status: 401, code: "AUTH_REQUIRED", message: "로그인이 필요합니다. 화면을 새로 고친 뒤 로그인해 주세요." };
  return { ok: true, caller: { ...user, hosted: true } };
}

/** hosted: 업로드처럼 AI 비용은 없지만 자원을 쓰는 요청 — 분당 제한만 */
export function rateLimitOnly(caller: Caller): GuardFail | null {
  if (!caller.hosted) return null;
  const env = getEnv();
  const reason = checkRateLimit(caller.id, env.RATE_LIMIT_PER_MIN);
  return reason ? { ok: false, status: 429, code: "QUOTA", message: reason } : null;
}

/**
 * AI 요청 계량: hosted면 분당 제한·일일 할당량·월 예산을 확인하고 사용량 표에 시작을 적음.
 * local이면 아무것도 하지 않음(내 키·내 구독).
 */
export async function meterAi(
  caller: Caller,
  ai: { kind: UsageKind; engine: string; paidBy: PaidBy; model?: string | null },
): Promise<{ ok: true; ticket: UsageTicket } | GuardFail> {
  if (!caller.hosted) return { ok: true, ticket: NOOP_TICKET };
  const env = getEnv();
  const rate = checkRateLimit(caller.id, env.RATE_LIMIT_PER_MIN);
  if (rate) return { ok: false, status: 429, code: "QUOTA", message: rate };
  const { getDb } = await import("@/lib/server/db");
  const db = await getDb();
  const quota = checkQuota(db, env, caller.id, ai.kind, ai.paidBy);
  if (quota) {
    log.warn("quota.blocked", { user: caller.id, kind: ai.kind });
    return { ok: false, status: 429, code: "QUOTA", message: quota };
  }
  const id = startUsage(db, { userId: caller.id, kind: ai.kind, engine: ai.engine, paidBy: ai.paidBy, model: ai.model ?? null });
  let done = false;
  return {
    ok: true,
    ticket: {
      finish(result) {
        if (done) return;
        done = true;
        try {
          finishUsage(db, id, result);
        } catch (err) {
          log.error("usage.record_failed", { err, id });
        }
      },
    },
  };
}

const noStore = { "Cache-Control": "no-store" };

/** 거부 응답: NDJSON 스트림을 읽는 라우트용 (오류 이벤트 한 줄) */
export function guardFailNdjson(fail: GuardFail): Response {
  return new Response(`${JSON.stringify({ type: "error", code: fail.code, message: fail.message })}\n`, {
    status: fail.status,
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", ...noStore },
  });
}

/** 거부 응답: JSON 라우트용 */
export function guardFailJson(fail: GuardFail): Response {
  return Response.json({ error: fail.message, code: fail.code }, { status: fail.status, headers: noStore });
}
