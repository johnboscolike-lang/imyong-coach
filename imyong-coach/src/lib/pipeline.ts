import type { EngineId } from "@/lib/ai/types";
import { buildErrorInfo, currentEnvironment } from "@/lib/errorReport";
import { exemplarsForAnalysis, type Exemplar } from "@/lib/exemplars";
import { HEARTBEAT_MS, clearPending, jobAction, savePending, touchPending } from "@/lib/recovery";
import { buildPreviousFeedback } from "@/lib/followUp";
import { preprocessVideo } from "@/lib/ffmpeg/preprocess";
import { GeminiClientError, analyzeWithGemini, uploadToGemini } from "@/lib/gemini/api";
import type { AnalysisMeta, GeminiErrorCode, PreviousFeedback } from "@/lib/gemini/events";
import { newRecord } from "@/lib/history/files";
import { useHistoryStore } from "@/lib/history/store";
import type { AnalysisReport } from "@/lib/schema/report";
import { sameFiles } from "@/lib/attachments";
import { hasLimits, limitsForMode, sameLimits, type TimeLimits } from "@/lib/timeLimits";
import {
  useSessionStore,
  type AnalyzedInput,
  type ProcessedMedia,
  type SelectedVideo,
  type UploadedMedia,
} from "@/lib/store";

/**
 * 분석 파이프라인: ① 전처리(ffmpeg.wasm, 브라우저) → ② Gemini 업로드 → ③ 멀티모달 분석
 * - 모듈 스코프에서 실행되므로 페이지를 이동해도 계속 진행됩니다.
 * - 같은 원본이면 ①을, 같은 분석용 영상이 만료 전이면 ②를 건너뜁니다.
 */

let controller: AbortController | null = null;

/** 리포트 작성 진행률 추정용 (응답 JSON의 대략적인 길이 = 기본 분량 + 발화 기록 분량(영상 1초당 약 8자)) */
const BASE_CHARS = { demo: 9000, interview: 13000 } as const;
const expectedChars = (mode: keyof typeof BASE_CHARS, durationSec: number | null) =>
  BASE_CHARS[mode] + Math.round((durationSec ?? 300) * 8);
/** 업로드 파일 만료가 이보다 가까우면 새로 올림 */
const EXPIRY_MARGIN_MS = 30 * 60 * 1000;

export function isAnalysisRunning() {
  return controller !== null;
}

/** 지금 입력이 마지막 분석 때와 같아서 다시 분석할 필요가 없는지 */
export function isSameAsLastAnalysis(): boolean {
  const s = useSessionStore.getState();
  const last = s.analyzedInput;
  return Boolean(
    s.report &&
      last &&
      s.processed &&
      last.processedFile === s.processed.file &&
      last.mode === s.mode &&
      last.promptText === s.promptText &&
      sameFiles(last.files, s.promptFiles.map((f) => f.file)) &&
      sameLimits(last.timeLimits, limitsForMode(s.timeLimits, s.mode)) &&
      last.model === s.modelChoice &&
      (last.engine ?? "gemini") === s.engine &&
      last.compareWith === s.compareWith &&
      last.requests === s.requests[s.mode].trim() &&
      (last.repeat ?? 1) === (s.stabilize ? 2 : 1),
  );
}

export function startAnalysis() {
  const { video } = useSessionStore.getState();
  if (!video || controller) return;

  const ac = new AbortController();
  controller = ac;
  // 실행 중에 영상이 바뀌거나 삭제되면 취소
  const unsubscribe = useSessionStore.subscribe((s, prev) => {
    if (s.video !== prev.video) ac.abort();
  });

  void run(video, ac).finally(() => {
    unsubscribe();
    if (controller === ac) controller = null;
  });
}

export function cancelAnalysis() {
  controller?.abort();
}

const set = (patch: Parameters<ReturnType<typeof useSessionStore.getState>["setPipeline"]>[0]) =>
  useSessionStore.getState().setPipeline(patch);

async function run(video: SelectedVideo, ac: AbortController) {
  const { signal } = ac;
  // 분석 시작 시점의 입력을 고정 (진행 중에 입력을 바꿔도 이번 분석에는 영향 없음)
  const snapshot = useSessionStore.getState();
  const mode = snapshot.mode;
  const promptText = snapshot.promptText;
  const files = snapshot.promptFiles.map((f) => f.file);
  const timeLimits = limitsForMode(snapshot.timeLimits, mode);
  const model = snapshot.modelChoice;
  const engine = snapshot.engine;
  const compareWith = snapshot.compareWith;
  const requests = snapshot.requests[mode].trim();
  const problemId = snapshot.activeProblem?.mode === mode ? snapshot.activeProblem.id : undefined;
  const exemplars = exemplarsForAnalysis(mode);
  const repeat: 1 | 2 = snapshot.stabilize ? 2 : 1;
  // 저장된 기록을 보고 있었다면 닫고 이번 분석 진행 상황을 보여 줌
  snapshot.setViewing(null);

  set({
    status: "running",
    step: "preprocess",
    progress: 0,
    detail: "준비 중",
    error: null,
    errorCode: null,
    errorInfo: null,
    startedAt: Date.now(),
    finishedAt: null,
  });

  // AI 분석 단계의 작업 번호: 창이 닫혀도 서버가 끝까지 분석하고, 다음에 열면 이 번호로 결과를 받아 기록에 저장
  let jobId: string | null = null;
  let heartbeat: ReturnType<typeof setInterval> | null = null;
  try {
    // 비교할 지난 기록의 피드백 (기록이 지워졌거나 모드가 다르면 비교하지 않음)
    const previous = await loadPreviousFeedback(compareWith, mode);

    // ① 전처리
    const media = await ensureProcessed(video, signal);
    if (signal.aborted) return;

    // ② 업로드 → ③ 분석 (업로드 파일이 만료됐다고 하면 한 번 새로 올려 재시도)
    let uploaded = await ensureUploaded(media, signal, false);
    const durationSec = video.durationSec ?? media.durationSec;
    jobId = crypto.randomUUID();
    const job = jobId;
    savePending({
      jobId: job,
      startedAt: new Date().toISOString(),
      heartbeat: Date.now(),
      record: { mode, title: video.file.name, promptText, durationSec, timeLimits, customInstructions: requests || undefined, problemId },
    });
    heartbeat = setInterval(() => touchPending(job), HEARTBEAT_MS);
    let result;
    try {
      result = await analyze(uploaded, { mode, promptText, files, timeLimits, model, engine, previous, requests, durationSec, jobId: job, exemplars, repeat }, signal);
    } catch (err) {
      if (!(err instanceof GeminiClientError && err.code === "FILE_EXPIRED")) throw err;
      uploaded = await ensureUploaded(media, signal, true);
      result = await analyze(uploaded, { mode, promptText, files, timeLimits, model, engine, previous, requests, durationSec, jobId: job, exemplars, repeat }, signal);
    }
    clearInterval(heartbeat);
    clearPending(job);
    void jobAction(job, "forget");
    if (signal.aborted) return;

    const input: AnalyzedInput = { mode, promptText, files, processedFile: media.file, timeLimits, model, engine, compareWith, requests, repeat };
    useSessionStore.getState().setAnalysis({ ...result, input });
    set({ status: "complete", step: null, progress: 1, detail: null, finishedAt: Date.now() });
    void saveToHistory({
      id: jobId ?? undefined,
      mode,
      title: video.file.name,
      promptText,
      durationSec: video.durationSec ?? media.durationSec,
      timeLimits,
      customInstructions: requests || undefined,
      problemId,
      report: result.report,
      meta: result.meta,
      video: media.file,
    });
  } catch (err) {
    if (heartbeat) clearInterval(heartbeat);
    if (jobId) {
      clearPending(jobId);
      // 사용자가 취소했거나 영상을 바꿨으면 서버 분석도 멈춤 (오류로 끝났으면 보관된 결과만 정리)
      void jobAction(jobId, signal.aborted ? "cancel" : "forget");
    }
    const current = useSessionStore.getState();
    // 영상이 바뀌어 취소된 경우엔 setVideo가 이미 상태를 초기화함
    if (current.video?.file !== video.file) return;
    if (signal.aborted) {
      set({ status: "cancelled", step: null, detail: null, finishedAt: Date.now() });
      return;
    }
    const code: GeminiErrorCode = err instanceof GeminiClientError ? err.code : "UNKNOWN";
    // 키·한도 같은 예상된 오류는 화면에 안내하므로 경고로만, 예상 밖 오류는 에러로 기록
    (code === "UNKNOWN" ? console.error : console.warn)("[pipeline]", err);
    const message = err instanceof Error ? err.message : String(err);
    const finishedAt = Date.now();
    const p = current.pipeline;
    const processed = current.processed?.sourceFile === video.file ? current.processed : null;
    let errorInfo: string | null = null;
    try {
      errorInfo = buildErrorInfo(
        {
          at: new Date(finishedAt),
          code,
          message,
          detail:
            err instanceof GeminiClientError
              ? err.detail
              : err instanceof Error && err.name && err.name !== "Error"
                ? err.name
                : null,
          step: p.step,
          progress: p.progress,
          lastStatus: p.detail,
          elapsedSec: p.startedAt ? (finishedAt - p.startedAt) / 1000 : null,
          mode,
          model: model ?? current.serverConfig?.defaultModel ?? null,
          video: {
            durationSec: video.durationSec,
            size: video.file.size,
            type: video.file.type,
            source: video.source,
            width: video.width,
            height: video.height,
          },
          processed: processed && {
            size: processed.file.size,
            originalSize: processed.originalSize,
            method: processed.method,
            width: processed.width,
            height: processed.height,
            hasAudio: processed.hasAudio,
          },
          attachments: {
            images: snapshot.promptFiles.filter((f) => f.kind === "image").length,
            pdfs: snapshot.promptFiles.filter((f) => f.kind === "pdf").length,
          },
          hasTimeLimits: hasLimits(timeLimits),
          compare: compareWith !== null,
          hasRequests: requests.length > 0,
        },
        currentEnvironment(),
      );
    } catch (infoErr) {
      console.warn("[pipeline] 오류 정보를 만들지 못했습니다", infoErr);
    }
    set({ status: "error", error: message, errorCode: code, errorInfo, finishedAt });
  }
}

async function loadPreviousFeedback(id: string | null, mode: AnalyzedInput["mode"]): Promise<PreviousFeedback | null> {
  if (!id) return null;
  await useHistoryStore.getState().load();
  const record = useHistoryStore.getState().records.find((r) => r.id === id);
  return record && record.mode === mode ? buildPreviousFeedback(record) : null;
}

async function ensureProcessed(video: SelectedVideo, signal: AbortSignal): Promise<ProcessedMedia> {
  const cached = useSessionStore.getState().processed;
  if (cached && cached.sourceFile === video.file) return cached;

  const result = await preprocessVideo(
    { file: video.file, durationSec: video.durationSec, decodable: video.decodable },
    { signal, onProgress: (progress, detail) => set({ progress, detail }) },
  );
  if (signal.aborted) throw new DOMException("취소됨", "AbortError");
  useSessionStore.getState().setProcessed({ ...result, sourceFile: video.file, originalSize: video.file.size });
  const media = useSessionStore.getState().processed;
  if (!media) throw new Error("분석용 영상을 저장하지 못했습니다.");
  return media;
}

async function ensureUploaded(media: ProcessedMedia, signal: AbortSignal, force: boolean): Promise<UploadedMedia> {
  const cached = useSessionStore.getState().uploaded;
  const fresh =
    cached &&
    cached.processedFile === media.file &&
    (!cached.expiresAt || Date.parse(cached.expiresAt) - Date.now() > EXPIRY_MARGIN_MS);
  if (fresh && !force) return cached;

  set({ step: "upload", progress: 0.05, detail: "Gemini로 업로드하는 중" });
  const info = await uploadToGemini(media.file, {
    signal,
    onStatus: (message, progress) => set({ detail: message, ...(progress !== undefined ? { progress } : {}) }),
  });
  const uploaded: UploadedMedia = { ...info, processedFile: media.file };
  useSessionStore.getState().setUploaded(uploaded);
  return uploaded;
}

async function analyze(
  uploaded: UploadedMedia,
  input: {
    mode: AnalyzedInput["mode"];
    promptText: string;
    files: File[];
    timeLimits: TimeLimits;
    model: string | null;
    engine: EngineId;
    previous: PreviousFeedback | null;
    requests: string;
    durationSec: number | null;
    jobId: string;
    exemplars: Exemplar[];
    repeat: 1 | 2;
  },
  signal: AbortSignal,
) {
  set({ step: "analyze", progress: 0.03, detail: "분석 요청을 보내는 중" });
  return analyzeWithGemini(
    {
      mode: input.mode,
      promptText: input.promptText,
      durationSec: input.durationSec,
      timeLimits: hasLimits(input.timeLimits) ? input.timeLimits : null,
      model: input.model,
      ...(input.engine !== "gemini" ? { engine: input.engine } : {}),
      previous: input.previous,
      customInstructions: input.requests,
      jobId: input.jobId,
      ...(input.exemplars.length ? { exemplars: input.exemplars } : {}),
      ...(input.repeat === 2 ? { repeat: 2 as const } : {}),
      file: { uri: uploaded.uri, mimeType: uploaded.mimeType },
    },
    input.files,
    {
      signal,
      onStatus: (message) => set({ detail: message }),
      onProgress: (chars) =>
        set({
          progress: 0.1 + 0.85 * Math.min(1, chars / expectedChars(input.mode, input.durationSec)),
          detail: `AI가 리포트를 작성하는 중… ${chars.toLocaleString()}자`,
        }),
    },
  );
}

/** 분석 결과를 브라우저 기록(IndexedDB)에 저장. 영상까지 저장이 안 되면(용량 부족 등) 리포트만이라도 저장 */
async function saveToHistory(input: {
  /** 기록 번호 = 분석 작업 번호 (창이 닫혀 복구로 저장될 때와 겹치지 않도록) */
  id?: string;
  mode: AnalyzedInput["mode"];
  title: string;
  promptText: string;
  durationSec: number | null;
  timeLimits: TimeLimits;
  customInstructions?: string;
  problemId?: string;
  report: AnalysisReport;
  meta: AnalysisMeta;
  video: File;
}) {
  const session = useSessionStore.getState();
  if (input.meta.mock) {
    session.setHistorySave({ status: "skipped", reason: "모의(mock) 결과는 기록에 저장하지 않습니다." });
    return;
  }
  session.setHistorySave({ status: "saving" });
  const { video, ...rest } = input;
  const self = useSessionStore.getState().selfScore;
  // 분석을 기다리는 동안 자기 채점을 했다면 함께 저장
  const record = newRecord({ ...rest, selfScore: self?.mode === rest.mode ? self : null });
  const history = useHistoryStore.getState();
  try {
    await history.add({ ...record, hasVideo: true }, video);
    useSessionStore.getState().setHistorySave({ status: "saved", id: record.id, withoutVideo: false });
  } catch (err) {
    console.warn("[history] 영상 포함 저장 실패, 리포트만 저장 시도", err);
    try {
      await history.add(record, null);
      useSessionStore.getState().setHistorySave({ status: "saved", id: record.id, withoutVideo: true });
    } catch (err2) {
      useSessionStore.getState().setHistorySave({
        status: "error",
        message: err2 instanceof Error ? err2.message : String(err2),
      });
    }
  }
}
