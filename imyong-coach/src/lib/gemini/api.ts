import { IS_WEB } from "@/lib/web/mode";
import type { CheckEvent, CheckPayload } from "@/lib/check/types";
import type { PracticeEvent, PracticeMeta, PracticePayload, PracticeResult } from "@/lib/practice/types";
import type {
  AnalysisMeta,
  AnalyzeEvent,
  AnalyzePayload,
  ErrorEvent,
  GeminiErrorCode,
  UploadEvent,
  UploadedFileInfo,
} from "@/lib/gemini/events";
import type { AnalysisReport } from "@/lib/schema/report";

/** 브라우저 → 로컬 API 라우트 호출 (API 키는 서버에만 있음) */

export class GeminiClientError extends Error {
  constructor(
    public code: GeminiErrorCode,
    message: string,
    /** 서버가 알려 준 원래 오류 문구 (오류 정보 복사용) */
    public detail?: string,
  ) {
    super(message);
  }
}

/** NDJSON 응답을 한 줄씩 읽어 이벤트로 전달 */
async function readNdjson<E>(response: Response, onEvent: (e: E) => void): Promise<void> {
  if (!response.body) throw new GeminiClientError("UNKNOWN", `서버 응답이 없습니다 (HTTP ${response.status}).`);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (value) buffer += decoder.decode(value, { stream: true });
      let nl: number;
      while ((nl = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        if (line) onEvent(JSON.parse(line) as E);
      }
      if (done) break;
    }
    if (buffer.trim()) onEvent(JSON.parse(buffer) as E);
  } catch (err) {
    await reader.cancel().catch(() => {}); // 오류 이벤트로 중단할 때 연결 정리
    throw err;
  }
}

async function post(url: string, body: FormData, signal: AbortSignal): Promise<Response> {
  const res = await fetch(url, { method: "POST", body, signal });
  if (!res.ok && !res.headers.get("content-type")?.includes("ndjson")) {
    throw new GeminiClientError(
      "UNKNOWN",
      `로컬 서버 오류 (HTTP ${res.status}). 프로그램 검은 창(터미널)에 나온 오류를 확인하세요.`,
      `HTTP ${res.status} ${res.statusText}`.trim(),
    );
  }
  return res;
}

export async function uploadToGemini(
  file: File,
  opts: { signal: AbortSignal; onStatus: (message: string, progress?: number) => void },
): Promise<UploadedFileInfo> {
  // 웹판: 서버 대신 브라우저에서 바로 AI 회사로
  if (IS_WEB) return (await import("@/lib/web/engine")).webUpload(file, opts);
  const form = new FormData();
  form.append("file", file);
  const res = await post("/api/gemini/upload", form, opts.signal);
  let result: UploadedFileInfo | null = null;
  await readNdjson<UploadEvent>(res, (e) => {
    if (e.type === "status") opts.onStatus(e.message, e.progress);
    else if (e.type === "error") throw new GeminiClientError(e.code, e.message, e.detail);
    else result = e.file;
  });
  if (!result) throw new GeminiClientError("UPLOAD_FAILED", "업로드 결과를 받지 못했습니다.");
  return result;
}

export async function analyzeWithGemini(
  payload: AnalyzePayload,
  files: File[],
  opts: {
    signal: AbortSignal;
    onStatus: (message: string) => void;
    onProgress: (chars: number) => void;
  },
): Promise<{ report: AnalysisReport; meta: AnalysisMeta }> {
  if (IS_WEB) return (await import("@/lib/web/engine")).webAnalyze(payload, files, opts);
  const form = new FormData();
  form.append("payload", JSON.stringify(payload));
  for (const file of files) form.append("files", file);
  const res = await post("/api/gemini/analyze", form, opts.signal);
  let result: { report: AnalysisReport; meta: AnalysisMeta } | null = null;
  await readNdjson<AnalyzeEvent>(res, (e) => {
    if (e.type === "status") opts.onStatus(e.message);
    else if (e.type === "progress") opts.onProgress(e.chars);
    else if (e.type === "error") throw new GeminiClientError(e.code, e.message, e.detail);
    else result = { report: e.report, meta: e.meta };
  });
  if (!result) throw new GeminiClientError("BAD_RESPONSE", "분석 결과를 받지 못했습니다. 다시 시도해 주세요.");
  return result;
}

/** 구간 다시 연습: 업로드한 연습 영상으로 그 장면의 지난 피드백이 고쳐졌는지 확인 */
export async function practiceWithGemini(
  payload: PracticePayload,
  opts: { signal: AbortSignal; onStatus: (message: string) => void },
): Promise<{ result: PracticeResult; meta: PracticeMeta }> {
  if (IS_WEB) return (await import("@/lib/web/engine")).webPractice(payload, opts);
  const res = await fetch("/api/gemini/practice", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: opts.signal,
  });
  if (!res.ok && !res.headers.get("content-type")?.includes("ndjson")) {
    throw new GeminiClientError("UNKNOWN", `로컬 서버 오류 (HTTP ${res.status}). 프로그램 검은 창(터미널)에 나온 오류를 확인하세요.`, `HTTP ${res.status}`);
  }
  let out: { result: PracticeResult; meta: PracticeMeta } | null = null;
  await readNdjson<PracticeEvent>(res, (e) => {
    if (e.type === "status") opts.onStatus(e.message);
    else if (e.type === "error") throw new GeminiClientError(e.code, e.message, e.detail);
    else out = { result: e.result, meta: e.meta };
  });
  if (!out) throw new GeminiClientError("BAD_RESPONSE", "확인 결과를 받지 못했습니다. 다시 시도해 주세요.");
  return out;
}

/** 연결 점검: 단계별 결과를 onEvent로 받음 (키·모델·결제 등급·영상 처리) */
export async function checkConnection(
  payload: CheckPayload,
  opts: { signal: AbortSignal; onEvent: (e: CheckEvent) => void },
): Promise<void> {
  const res = await fetch("/api/gemini/check", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: opts.signal,
  });
  if (!res.ok && !res.headers.get("content-type")?.includes("ndjson")) {
    throw new GeminiClientError("UNKNOWN", `로컬 서버 오류 (HTTP ${res.status}). 프로그램 검은 창(터미널)에 나온 오류를 확인하세요.`, `HTTP ${res.status}`);
  }
  await readNdjson<CheckEvent | ErrorEvent>(res, (e) => {
    if (e.type === "error") throw new GeminiClientError(e.code, e.message, e.detail);
    opts.onEvent(e);
  });
}
