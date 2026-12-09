import "server-only";

export const NO_KEY_MESSAGE =
  "GEMINI_API_KEY가 설정되지 않았습니다. imyong-coach/.env.local 파일에 키를 넣고 프로그램을 다시 켜세요(시작하기.bat로 켰다면 검은 창을 닫고 다시 실행). 키 없이 화면만 보려면 GEMINI_MOCK=1";

/**
 * 이 컴퓨터의 화면(localhost)에서 온 요청만 받기.
 * 서버는 127.0.0.1에만 열려 있지만, 브라우저로 연 다른 웹사이트가 이 주소로 요청을 보내
 * 내 API 키로 분석을 시키는 경우(크로스 사이트 요청·DNS 리바인딩)를 막습니다.
 * 반환값: 거부 사유 (받아도 되면 null)
 */
const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);
const hostnameOf = (host: string) => host.trim().toLowerCase().replace(/:\d+$/, "");

export function foreignRequestReason(request: Request): string | null {
  const host = request.headers.get("host") ?? "";
  if (!LOCAL_HOSTNAMES.has(hostnameOf(host))) {
    return "이 컴퓨터에서 연 화면(http://localhost:3000)에서만 사용할 수 있습니다.";
  }
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return "다른 사이트에서 보낸 요청은 받지 않습니다.";
  const origin = request.headers.get("origin");
  if (origin) {
    let originHost = "";
    try {
      originHost = new URL(origin).host.toLowerCase();
    } catch {
      /* 아래에서 거부 */
    }
    if (originHost !== host.trim().toLowerCase()) return "다른 사이트에서 보낸 요청은 받지 않습니다.";
  }
  return null;
}

/** 거부 응답 (NDJSON 오류 이벤트 한 줄 — 화면이 그대로 읽어 안내) */
export function forbiddenNdjson(reason: string): Response {
  return new Response(`${JSON.stringify({ type: "error", code: "BAD_REQUEST", message: reason })}\n`, {
    status: 403,
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
  });
}

/**
 * 일시적인 오류(서버 혼잡·분당 한도·연결 끊김)면 잠시 기다렸다가 다시 시도합니다.
 * retryDelay(err)가 null이면 바로 오류로 끝냅니다(키 오류·하루 한도 등).
 */
export async function withRetry<T>(
  fn: () => Promise<T>,
  options: {
    signal: AbortSignal;
    retryDelay: (err: unknown, attempt: number) => number | null;
    onRetry?: (attempt: number, delayMs: number, err: unknown) => void;
    maxRetries?: number;
  },
): Promise<T> {
  const max = options.maxRetries ?? 2;
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      const delay = attempt <= max && !options.signal.aborted ? options.retryDelay(err, attempt) : null;
      if (delay === null) throw err;
      options.onRetry?.(attempt, delay, err);
      await sleep(delay, options.signal);
      if (options.signal.aborted) throw err;
    }
  }
}

/**
 * 취소 신호 + 전체 제한 시간. timedOut()으로 '시간 초과로 멈춘 것'과 '사용자가 취소한 것'을 구분합니다.
 */
export function withTimeout(signal: AbortSignal, ms: number): { signal: AbortSignal; timedOut: () => boolean } {
  if (!ms) return { signal, timedOut: () => false };
  const timeout = AbortSignal.timeout(ms);
  return { signal: AbortSignal.any([signal, timeout]), timedOut: () => timeout.aborted && !signal.aborted };
}

/** abort되면 즉시 끝나는 sleep */
export function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}
