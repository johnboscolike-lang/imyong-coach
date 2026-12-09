import { z } from "zod";
import { ENGINE_IDS, type EngineId, type EngineInfo, type PaidBy, type PerceptionBy } from "@/lib/ai/types";
import { evalModeSchema, type AnalysisReport } from "@/lib/schema/report";
import { exemplarSchema } from "@/lib/exemplars";
import { timeLimitsSchema } from "@/lib/timeLimits";

/**
 * 브라우저 ↔ API 라우트 사이의 스트리밍(NDJSON) 이벤트 타입.
 * 한 줄에 JSON 객체 하나씩 보내 진행 상황을 실시간으로 전달합니다.
 */

export type GeminiErrorCode =
  | "NO_API_KEY"
  | "INVALID_KEY"
  | "MODEL_NOT_FOUND"
  | "RATE_LIMIT"
  | "PAID_ONLY"
  | "SERVER_BUSY"
  | "FILE_EXPIRED"
  | "UPLOAD_FAILED"
  | "BAD_REQUEST"
  | "BAD_RESPONSE"
  | "TRUNCATED"
  | "BLOCKED"
  /** hosted: 로그인이 필요함 */
  | "AUTH_REQUIRED"
  /** hosted: 분당 제한·일일 할당량·월 예산 */
  | "QUOTA"
  /** ChatGPT 플랜(또는 앱별) 사용 한도 도달 — 다른 결제 경로로 자동 전환하지 않음 */
  | "PLAN_LIMIT"
  /** ChatGPT 플랜 사용 불가(계정·지역·연결 해제 등) — 다시 연결 필요 */
  | "PLAN_UNAVAILABLE"
  | "UNKNOWN";

export interface UploadedFileInfo {
  /** files/xxxx */
  name: string;
  uri: string;
  mimeType: string;
  /** ISO 시각. Gemini Files API는 업로드 후 일정 시간(약 48시간) 뒤 자동 삭제 */
  expiresAt: string | null;
}

export interface TokenUsage {
  prompt: number | null;
  output: number | null;
  thoughts: number | null;
  total: number | null;
}

/** 지난 연습에서 받은 피드백 (반영 여부 확인용). 화면에서 고른 기록으로 만듦 */
export const previousFeedbackSchema = z.object({
  recordId: z.string().min(1).max(200),
  createdAt: z.string().max(40),
  overall: z.number().min(0).max(100),
  items: z
    .array(
      z.object({
        id: z.string().regex(/^p\d{1,2}$/),
        source: z.string().max(80),
        text: z.string().min(1).max(400),
      }),
    )
    .min(1)
    .max(10),
});
export type PreviousFeedback = z.infer<typeof previousFeedbackSchema>;

export interface AnalysisMeta {
  model: string;
  mock: boolean;
  elapsedMs: number;
  usage: TokenUsage | null;
  /** 스키마 강제가 거부되어 프롬프트 지시만으로 JSON을 받은 경우 */
  schemaFallback: boolean;
  /** 점수 안정화로 채점한 횟수 (켜지 않았으면 없음) */
  runs?: number;
  /** 지시문 버전 (src/lib/gemini/server/prompt.ts의 PROMPT_VERSION, 예전 기록에는 없음) */
  promptVersion?: string;
  /** 채점 엔진 (없으면 gemini — 예전 기록) */
  engine?: EngineId;
  /** 이번 분석 비용을 낸 곳 */
  paidBy?: PaidBy;
  /** 2단계 분석: 영상 인식(Gemini) 모델·토큰 */
  perception?: { model: string; usage: TokenUsage | null; by?: PerceptionBy };
}

export type ErrorEvent = {
  type: "error";
  code: GeminiErrorCode;
  message: string;
  /** 원래 오류 문구(HTTP 상태 등, 키는 가림) — 오류 정보 복사용 */
  detail?: string;
};
/** progress: 0~1 (알 수 있을 때만) */
export type StatusEvent = { type: "status"; message: string; progress?: number };

export type UploadEvent = StatusEvent | ErrorEvent | { type: "done"; file: UploadedFileInfo };

export type AnalyzeEvent =
  | StatusEvent
  | ErrorEvent
  | { type: "progress"; chars: number }
  | { type: "done"; report: AnalysisReport; meta: AnalysisMeta };

/* ───────────── 분석 요청 본문 (브라우저가 만들고 서버가 검증) ───────────── */

export const analyzePayloadSchema = z.object({
  mode: evalModeSchema,
  promptText: z.string().max(20000),
  durationSec: z.number().positive().nullable(),
  timeLimits: timeLimitsSchema.nullable(),
  /** 화면에서 고른 모델 (null이면 서버 기본값) */
  model: z.string().max(100).nullable().catch(null),
  file: z.object({ uri: z.string().min(1), mimeType: z.string().min(1) }),
  /** 선생님이 덧붙인 요청 사항 (없으면 빈 문자열) */
  customInstructions: z.string().max(1000).optional().catch(""),
  /** 비교할 지난 연습 피드백 (없으면 null). 형식이 틀리면 비교 없이 분석 */
  previous: previousFeedbackSchema.nullable().optional().catch(null),
  /** 선생님이 고른 모범 피드백 예시 (문체·깊이 참고용, 최대 3개) */
  exemplars: z.array(exemplarSchema).max(3).optional().catch(undefined),
  /** 점수 안정화: 2면 두 번 채점해 평균 */
  repeat: z.union([z.literal(1), z.literal(2)]).optional().catch(1),
  /** 채점 엔진 (없으면 gemini). 쓸 수 없는 엔진이면 서버가 안내 */
  engine: z.enum(ENGINE_IDS).optional().catch(undefined),
  /** 작업 번호 (있으면 창이 닫혀도 서버가 분석을 끝까지 하고 결과를 보관 — 다음에 열 때 복구) */
  jobId: z
    .string()
    .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
    .optional()
    .catch(undefined),
});
export type AnalyzePayload = z.infer<typeof analyzePayloadSchema>;

/** GET /api/gemini/config 응답 (API 키 값은 절대 포함하지 않음) */
export interface GeminiClientConfig {
  defaultModel: string;
  hasApiKey: boolean;
  mock: boolean;
  options: { id: string; label: string; badge: string; description: string }[];
  /** .env.local의 GEMINI_MODEL이 목록에 없어 쓰지 않는 경우 그 값 */
  ignoredModel?: string | null;
  /** 배포 모드와 고를 수 있는 채점 엔진 (예전 서버 응답에는 없음) */
  appMode?: "local" | "hosted" | "web";
  engines?: EngineInfo[];
  /** 쓸 수 있는 엔진이 하나도 없고 처음 연결을 마치지 않음 → 첫 화면에서 'AI 연결'로 안내 */
  needsSetup?: boolean;
}
