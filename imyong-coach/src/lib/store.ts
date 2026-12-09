import type { EngineId } from "@/lib/ai/types";
import { create } from "zustand";
import type { PreprocessResult } from "@/lib/ffmpeg/preprocess";
import type { AttachmentKind } from "@/lib/attachments";
import type { PracticeTarget } from "@/lib/practice/types";
import type { AnalysisMeta, GeminiClientConfig, GeminiErrorCode, UploadedFileInfo } from "@/lib/gemini/events";
import type { HistoryRecord } from "@/lib/history/types";
import type { AnalysisReport, EvalMode } from "@/lib/schema/report";
import type { SelfScore } from "@/lib/selfScore";
import { EMPTY_TIME_LIMITS, type TimeLimits } from "@/lib/timeLimits";

/**
 * 브라우저 메모리 세션 스토어 (DB 없음)
 * - File 객체와 object URL을 들고 있으므로 클라이언트 컴포넌트에서만 import 하세요.
 * - 새로고침하면 초기화됩니다. (로컬 1인용 도구 전제)
 */

export type VideoSource = "upload" | "webcam";

export interface SelectedVideo {
  file: File;
  url: string;
  durationSec: number | null;
  source: VideoSource;
  /** 이 브라우저가 원본을 재생(디코딩)할 수 있는지 */
  decodable: boolean;
  width: number;
  height: number;
}

/** 문제지 첨부 한 개 (사진·캡처·PDF) */
export interface PromptAttachment {
  id: string;
  file: File;
  url: string;
  kind: AttachmentKind;
}

/** 전처리된 분석용 영상 */
export interface ProcessedMedia extends PreprocessResult {
  url: string;
  /** 어떤 원본에서 만들었는지 (같은 영상 재분석 시 재사용) */
  sourceFile: File;
  originalSize: number;
}

/** Gemini에 올린 분석용 영상 (만료 전이면 재분석 때 재사용) */
export interface UploadedMedia extends UploadedFileInfo {
  processedFile: File;
}

/** 어떤 입력으로 분석했는지 — 같은 입력이면 다시 분석하지 않고 리포트만 보여 줌 */
export interface AnalyzedInput {
  mode: EvalMode;
  promptText: string;
  /** 문제지 첨부 (순서대로) */
  files: File[];
  processedFile: File;
  /** 이번 분석에 쓴 시간 조건 (모드에 맞는 값만) */
  timeLimits: TimeLimits;
  /** 이번 분석에 쓴 모델 (null = 서버 기본값) */
  model: string | null;
  /** 이번 분석의 채점 엔진 (없으면 gemini) */
  engine?: EngineId;
  /** 피드백 반영 여부를 비교한 지난 기록 id (없으면 null) */
  compareWith: string | null;
  /** 이번 분석에 붙인 선생님 요청 사항 */
  requests: string;
  /** 채점 횟수 (점수 안정화를 켜면 2) */
  repeat?: 1 | 2;
}

/** 기록 화면에서 연 저장된 분석 (현재 세션과 별개로 리포트 화면에 표시) */
export interface ViewingRecord {
  record: HistoryRecord;
  /** 저장된 분석용 영상 (없으면 null) */
  videoUrl: string | null;
  /** 사용자가 연결한 원본 영상 (부드러운 재생용, 이번 보기에서만) */
  originalUrl: string | null;
  originalName: string | null;
}

/** 구간 다시 연습할 장면과 그 출처 */
export interface PracticeSession {
  target: PracticeTarget;
  mode: EvalMode;
  /** 결과를 남길 분석 기록 (없으면 저장하지 않음) */
  recordId: string | null;
  promptText: string;
  /** 원래 장면을 보여 줄 영상 (없으면 null) */
  videoUrl: string | null;
}

export type HistorySaveState =
  | { status: "saving" }
  | { status: "saved"; id: string; withoutVideo: boolean }
  | { status: "skipped"; reason: string }
  | { status: "error"; message: string };

export type PipelineStep = "preprocess" | "upload" | "analyze";

export interface PipelineState {
  status: "idle" | "running" | "complete" | "error" | "cancelled";
  step: PipelineStep | null;
  /** 현재 단계 진행률 0~1 */
  progress: number;
  detail: string | null;
  error: string | null;
  errorCode: GeminiErrorCode | null;
  /** '오류 정보 복사'로 보낼 내용 (오류가 난 순간의 상황) */
  errorInfo: string | null;
  startedAt: number | null;
  finishedAt: number | null;
}

const IDLE_PIPELINE: PipelineState = {
  status: "idle",
  step: null,
  progress: 0,
  detail: null,
  error: null,
  errorCode: null,
  errorInfo: null,
  startedAt: null,
  finishedAt: null,
};

interface SessionState {
  mode: EvalMode;
  promptText: string;
  promptFiles: PromptAttachment[];
  video: SelectedVideo | null;
  /** 웹캠 녹화 원본을 파일로 저장했는지 (안 했으면 창을 닫을 때 경고) */
  videoSaved: boolean;
  /** 웹캠이 켜져 있는지 — 켜진 동안은 녹화 버튼이 아래 동작 막대를 씀(분석 시작 막대는 숨김) */
  cameraLive: boolean;
  timeLimits: TimeLimits;
  /** 저장된 시간 조건을 이번 세션에 불러왔는지 */
  timeLimitsLoaded: boolean;
  /** 화면에서 고른 분석 모델 (null = 서버 기본값) */
  modelChoice: string | null;
  /** 점수 안정화: 두 번 채점해 평균 (비용 약 2배) */
  stabilize: boolean;
  /** 채점 엔진 (gemini = 영상 직접 분석, 그 밖 = 2단계) */
  engine: EngineId;
  /** 서버 설정 (기본 모델·선택지·API 키 설정 여부) */
  serverConfig: GeminiClientConfig | null;
  /** 피드백 반영 여부를 확인할 지난 기록 id (null = 비교 안 함) */
  compareWith: string | null;
  /** 사용자가 직접 골랐는지 (아니면 같은 문제 기록을 자동 제안) */
  compareTouched: boolean;
  /** AI에게 추가로 요청할 점 (모드별) */
  requests: Record<EvalMode, string>;
  requestsLoaded: boolean;
  /** 보관함에서 불러오거나 보관한 문제 (분석 기록에 연결됨). 다른 모드로 바꾸면 연결이 끊김 */
  activeProblem: { id: string; mode: EvalMode } | null;
  /** 구간 다시 연습: 리포트에서 고른 장면 */
  practice: PracticeSession | null;

  pipeline: PipelineState;
  processed: ProcessedMedia | null;
  uploaded: UploadedMedia | null;
  report: AnalysisReport | null;
  analysisMeta: AnalysisMeta | null;
  analyzedInput: AnalyzedInput | null;
  historySave: HistorySaveState | null;
  viewing: ViewingRecord | null;
  /** 현재 영상에 대한 자기 채점 (영상이 바뀌면 초기화) */
  selfScore: SelfScore | null;

  setMode: (mode: EvalMode) => void;
  setPromptText: (text: string) => void;
  addPromptFiles: (files: { file: File; kind: AttachmentKind }[]) => void;
  /** 첨부를 통째로 바꿈 (보관함 문제 불러오기) */
  setPromptFiles: (files: { file: File; kind: AttachmentKind }[]) => void;
  setActiveProblem: (problem: { id: string; mode: EvalMode } | null) => void;
  setPractice: (practice: PracticeSession | null) => void;
  removePromptFile: (id: string) => void;
  setTimeLimits: (patch: Partial<TimeLimits>, options?: { loaded?: boolean }) => void;
  setModelChoice: (model: string | null) => void;
  setStabilize: (on: boolean) => void;
  setEngine: (engine: EngineId) => void;
  setServerConfig: (config: GeminiClientConfig | null) => void;
  setCompareWith: (id: string | null, touched: boolean) => void;
  setRequest: (mode: EvalMode, text: string) => void;
  loadRequests: (all: Record<EvalMode, string>) => void;
  setVideo: (video: Omit<SelectedVideo, "url"> | null) => void;
  setVideoSaved: (saved: boolean) => void;
  setCameraLive: (live: boolean) => void;
  setPipeline: (patch: Partial<PipelineState>) => void;
  setProcessed: (media: Omit<ProcessedMedia, "url"> | null) => void;
  setUploaded: (uploaded: UploadedMedia | null) => void;
  setAnalysis: (result: { report: AnalysisReport; meta: AnalysisMeta; input: AnalyzedInput } | null) => void;
  setHistorySave: (state: HistorySaveState | null) => void;
  setViewing: (viewing: ViewingRecord | null) => void;
  setSelfScore: (score: SelfScore | null) => void;
}

function revokeViewing(v: ViewingRecord | null) {
  if (v?.videoUrl) URL.revokeObjectURL(v.videoUrl);
  if (v?.originalUrl) URL.revokeObjectURL(v.originalUrl);
}

export const useSessionStore = create<SessionState>()((set, get) => ({
  mode: "demo",
  promptText: "",
  promptFiles: [],
  video: null,
  videoSaved: false,
  cameraLive: false,
  timeLimits: EMPTY_TIME_LIMITS,
  timeLimitsLoaded: false,
  modelChoice: null,
  stabilize: false,
  engine: "gemini",
  serverConfig: null,
  compareWith: null,
  compareTouched: false,
  requests: { demo: "", interview: "" },
  requestsLoaded: false,
  activeProblem: null,
  practice: null,

  pipeline: IDLE_PIPELINE,
  processed: null,
  uploaded: null,
  report: null,
  analysisMeta: null,
  analyzedInput: null,
  historySave: null,
  viewing: null,
  selfScore: null,

  setMode: (mode) => set((s) => ({ mode, activeProblem: s.activeProblem && s.activeProblem.mode !== mode ? null : s.activeProblem })),
  setActiveProblem: (activeProblem) => set({ activeProblem }),
  setPractice: (practice) => set({ practice }),
  setPromptText: (promptText) => set({ promptText }),
  setModelChoice: (modelChoice) => set({ modelChoice }),
  setStabilize: (stabilize) => set({ stabilize }),
  setEngine: (engine) => set({ engine }),
  setServerConfig: (serverConfig) => set({ serverConfig }),
  setCompareWith: (compareWith, compareTouched) => set({ compareWith, compareTouched }),
  setRequest: (mode, text) => set((s) => ({ requests: { ...s.requests, [mode]: text } })),
  loadRequests: (requests) => set({ requests, requestsLoaded: true }),
  setTimeLimits: (patch, options) =>
    set((s) => ({ timeLimits: { ...s.timeLimits, ...patch }, timeLimitsLoaded: options?.loaded ?? s.timeLimitsLoaded })),

  addPromptFiles: (items) =>
    set((s) => ({
      promptFiles: [
        ...s.promptFiles,
        ...items.map(({ file, kind }) => ({ id: crypto.randomUUID(), file, kind, url: URL.createObjectURL(file) })),
      ],
    })),

  setPromptFiles: (items) => {
    for (const f of get().promptFiles) URL.revokeObjectURL(f.url);
    set({ promptFiles: items.map(({ file, kind }) => ({ id: crypto.randomUUID(), file, kind, url: URL.createObjectURL(file) })) });
  },

  removePromptFile: (id) => {
    const target = get().promptFiles.find((f) => f.id === id);
    if (target) URL.revokeObjectURL(target.url);
    set((s) => ({ promptFiles: s.promptFiles.filter((f) => f.id !== id) }));
  },

  setVideo: (video) => {
    const { video: prev, processed, viewing } = get();
    if (prev) URL.revokeObjectURL(prev.url);
    if (processed) URL.revokeObjectURL(processed.url);
    revokeViewing(viewing);
    // 영상이 바뀌면 이전 전처리·분석 결과는 무효 (실행 중인 작업은 pipeline.ts가 감지해 취소)
    set({
      video: video ? { ...video, url: URL.createObjectURL(video.file) } : null,
      videoSaved: false,
      pipeline: IDLE_PIPELINE,
      processed: null,
      uploaded: null,
      report: null,
      analysisMeta: null,
      analyzedInput: null,
      historySave: null,
      viewing: null,
      selfScore: null,
    });
  },

  setVideoSaved: (videoSaved) => set({ videoSaved }),
  setCameraLive: (cameraLive) => set({ cameraLive }),
  setPipeline: (patch) => set((s) => ({ pipeline: { ...s.pipeline, ...patch } })),

  setProcessed: (media) => {
    const prev = get().processed;
    if (prev) URL.revokeObjectURL(prev.url);
    set({ processed: media ? { ...media, url: URL.createObjectURL(media.file) } : null });
  },

  setUploaded: (uploaded) => set({ uploaded }),

  setAnalysis: (result) =>
    set(
      result
        ? { report: result.report, analysisMeta: result.meta, analyzedInput: result.input }
        : { report: null, analysisMeta: null, analyzedInput: null },
    ),

  setHistorySave: (historySave) => set({ historySave }),
  setSelfScore: (selfScore) => set({ selfScore }),

  setViewing: (viewing) => {
    const prev = get().viewing;
    if (prev && prev !== viewing) {
      if (prev.videoUrl && prev.videoUrl !== viewing?.videoUrl) URL.revokeObjectURL(prev.videoUrl);
      if (prev.originalUrl && prev.originalUrl !== viewing?.originalUrl) URL.revokeObjectURL(prev.originalUrl);
    }
    set({ viewing });
  },
}));
