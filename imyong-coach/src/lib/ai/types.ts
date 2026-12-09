/**
 * AI 채점 엔진 (브라우저·서버 공용 타입)
 *  - gemini: 영상을 직접 보고 한 번에 분석 (기본, 품질 최고)
 *  - 그 밖: 2단계 — Gemini가 영상에서 발화 기록·비언어 관찰만 뽑고(인식), 이 엔진이 채점표로 리포트를 씀(채점).
 *    ChatGPT 플랜·OpenAI·Claude·Grok은 영상·음성 입력을 받지 못하거나(ChatGPT 플랜 공식 제한) 길이 제한이 있어서입니다.
 */
export const ENGINE_IDS = ["gemini", "chatgpt", "openrouter", "openai", "anthropic", "xai", "local"] as const;
export type EngineId = (typeof ENGINE_IDS)[number];

/** 이번 분석 비용을 누가 내는지 (화면에 항상 표시) */
export type PaidBy = "own-key" | "server" | "user-plan";

export interface EngineInfo {
  id: EngineId;
  label: string;
  /** 쓸 수 있는지 (키·연결이 없으면 false + reason) */
  available: boolean;
  reason?: string;
  paidBy: PaidBy;
  /** 채점에 쓰는 모델 이름 (ChatGPT는 연결 후 고른 모델) */
  model?: string | null;
  /** 2단계(인식은 Gemini 또는 OpenRouter의 영상 모델) 여부 */
  twoStage: boolean;
  /** 2단계에서 영상 인식을 누가 하는지 (없으면 인식할 수단이 없음) */
  perception?: PerceptionBy | null;
  /** 품질 경고 (예: 작은 무료 모델) */
  warning?: string;
}

/** 영상 인식(발화 기록·행동 관찰) 수단 — 영상·음성을 받는 모델만 가능 */
export type PerceptionBy = "gemini" | "openrouter";

export const ENGINE_LABEL: Record<EngineId, string> = {
  gemini: "Gemini (영상 직접 분석)",
  chatgpt: "내 ChatGPT 플랜",
  openrouter: "OpenRouter (Claude 등)",
  openai: "OpenAI",
  anthropic: "Claude",
  xai: "Grok",
  local: "내 PC 무료 모델",
};

const PERCEPTION_PAYER: Record<PerceptionBy, string> = { gemini: "내 Gemini 키", openrouter: "내 OpenRouter 크레딧" };

export function paidByLabel(paidBy: PaidBy, engine: EngineId, perception?: PerceptionBy | null): string {
  if (paidBy === "server") return "서비스 운영자 부담 (하루 사용 횟수 제한)";
  if (engine === "gemini") return "내 Gemini API 키 요금";
  const judge =
    engine === "chatgpt"
      ? "채점: 내 ChatGPT 플랜 사용량"
      : engine === "openrouter"
        ? "채점: 내 OpenRouter 크레딧"
        : engine === "local"
          ? "채점: 내 PC (무료)"
          : `채점: 내 ${ENGINE_LABEL[engine]} API 키 요금`;
  return perception ? `${judge} + 영상 인식: ${PERCEPTION_PAYER[perception]}` : judge;
}

/** ChatGPT 사용량 관리 (OpenAI UI 지침: 한도 도달 시 1순위 행동) */
export const CHATGPT_USAGE_URL = "https://chatgpt.com/settings/usage";

/** GET /api/ai/chatgpt 응답 */
export interface ChatgptStatus {
  /** 이 배포에서 ChatGPT 플랜 연결을 쓸 수 있는지 (hosted는 OpenAI 승인 전까지 false) */
  enabled: boolean;
  reason?: string;
  connected: boolean;
  email: string | null;
  /** 연결은 됐지만 플랜 사용 권한(chatgpt.tokens.use.direct)을 받지 못한 경우 false */
  planEnabled: boolean;
  models: { slug: string; name: string }[];
  model: string | null;
  /** 처음 연결 안내('ChatGPT 플랜을 사용하고 있어요')를 이미 봤는지 */
  welcomed: boolean;
}

/* ── 처음 연결(마법사)·설정 화면 ── */

export const CONNECTION_TARGETS = ["gemini", "chatgpt", "openrouter", "openai", "anthropic", "xai", "local"] as const;
export type ConnectionTarget = (typeof CONNECTION_TARGETS)[number];

export interface ConnectionTestResult {
  ok: boolean;
  /** 쉬운 말 안내 */
  message: string;
  /** 기술 정보 (오류 정보 복사용, 키 없음) */
  detail?: string;
  info?: unknown;
}

/** GET /api/settings — 키 값 대신 '있음'과 끝 4자리만 */
export interface SettingsStatus {
  mode: "local" | "hosted" | "web";
  desktop: boolean;
  onboarded: boolean;
  /** 화면에서 설정을 바꿀 수 있는지 (hosted는 운영자 설정) */
  editable: boolean;
  keys: Partial<Record<"gemini" | "openai" | "anthropic" | "xai" | "openrouter", string | null>>;
  models: { openai?: string; anthropic?: string; xai?: string; openrouter?: string; openrouterPerception?: string; local?: string };
  localBaseUrl?: string;
}

/** Claude 구독 로그인을 지원하지 않는 이유 (화면 한 줄) */
export const CLAUDE_SUBSCRIPTION_NOTE =
  "Claude Pro·Max 구독 로그인은 Anthropic 약관상 다른 앱에서 쓸 수 없어요. Claude는 OpenRouter 로그인이나 Claude API 키로 쓸 수 있어요.";
