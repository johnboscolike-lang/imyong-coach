/**
 * AI 채점 엔진 (브라우저·서버 공용 타입)
 *  - gemini: 영상을 직접 보고 한 번에 분석 (기본, 품질 최고)
 *  - 그 밖: 2단계 — Gemini가 영상에서 발화 기록·비언어 관찰만 뽑고(인식), 이 엔진이 채점표로 리포트를 씀(채점).
 *    ChatGPT 플랜·OpenAI·Claude·Grok은 영상·음성 입력을 받지 못하거나(ChatGPT 플랜 공식 제한) 길이 제한이 있어서입니다.
 */
export const ENGINE_IDS = ["gemini", "chatgpt", "openai", "anthropic", "xai"] as const;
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
  /** 2단계(인식은 Gemini) 여부 */
  twoStage: boolean;
}

export const ENGINE_LABEL: Record<EngineId, string> = {
  gemini: "Gemini (영상 직접 분석)",
  chatgpt: "내 ChatGPT 플랜",
  openai: "OpenAI",
  anthropic: "Claude",
  xai: "Grok",
};

export function paidByLabel(paidBy: PaidBy, engine: EngineId): string {
  if (paidBy === "user-plan") return "내 ChatGPT 플랜 사용량에서 차감";
  if (paidBy === "server") return "서비스 운영자 부담 (하루 사용 횟수 제한)";
  return engine === "gemini" ? "내 Gemini API 키 요금" : `내 ${ENGINE_LABEL[engine]} API 키 요금 + 영상 인식은 내 Gemini 키`;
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
