import "server-only";
import { GoogleGenAI, MediaResolution, ThinkingLevel } from "@google/genai";
import { MODEL_OPTIONS } from "@/lib/models";
import { settingsEnv } from "@/lib/server/settings";

const RESOLUTIONS: Record<string, MediaResolution> = {
  low: MediaResolution.MEDIA_RESOLUTION_LOW,
  medium: MediaResolution.MEDIA_RESOLUTION_MEDIUM,
  high: MediaResolution.MEDIA_RESOLUTION_HIGH,
};

const THINKING_LEVELS: Record<string, ThinkingLevel> = {
  low: ThinkingLevel.LOW,
  medium: ThinkingLevel.MEDIUM,
  high: ThinkingLevel.HIGH,
  xhigh: ThinkingLevel.XHIGH,
};

/**
 * 기본 모델 — Gemini 4 Hydrogen (평소 연습용: 저렴, 근거를 지어낼 확률이 낮은 편)
 * 쓸 수 있는 모델은 src/lib/models.ts의 목록뿐입니다(화면에서 분석마다 고름).
 */
export const DEFAULT_MODEL = "gemini-4-hydrogen";

const isListed = (id: string | null | undefined) => Boolean(id && MODEL_OPTIONS.some((m) => m.id === id));

/** .env.local 설정값 (서버에서만 읽음 — API 키는 브라우저로 절대 전달되지 않음) */
export function getGeminiConfig() {
  const resolutionKey = (process.env.GEMINI_MEDIA_RESOLUTION ?? "low").trim().toLowerCase();
  // GEMINI_MODEL은 목록에 있는 모델일 때만 기본값으로 씀 (예전 .env.local의 gemini-4-argon 등은 무시)
  const envModel = process.env.GEMINI_MODEL?.trim() || null;
  return {
    // 화면(처음 연결·설정)에서 저장한 키가 .env.local보다 우선
    apiKey: settingsEnv().GEMINI_API_KEY?.trim() || null,
    model: envModel && isListed(envModel) ? envModel : DEFAULT_MODEL,
    /** .env.local에 적혀 있지만 목록에 없어 쓰지 않는 모델 (화면 안내용) */
    ignoredModel: envModel && !isListed(envModel) ? envModel : null,
    /** 추론 깊이 (Gemini 3·4 계열): low | medium | high | xhigh. 비우면 모델 기본값 (Neon은 high) */
    thinkingLevel: THINKING_LEVELS[(process.env.GEMINI_THINKING_LEVEL ?? "").trim().toLowerCase()] ?? null,
    /** 영상 프레임당 토큰: low ≈ 64, medium ≈ 256. 15분 영상 기준 low가 토큰을 약 1/3로 줄임 */
    mediaResolution: RESOLUTIONS[resolutionKey] ?? MediaResolution.MEDIA_RESOLUTION_LOW,
    mediaResolutionLabel: RESOLUTIONS[resolutionKey] ? resolutionKey : "low",
    /** GEMINI_MOCK=1 : API 호출 없이 샘플 리포트로 화면 흐름만 테스트 */
    mock: process.env.GEMINI_MOCK === "1",
    /** (선택) 프록시·테스트 서버 주소. 비우면 Google 기본 주소 사용 */
    baseUrl: process.env.GEMINI_BASE_URL?.trim() || null,
  };
}

export type GeminiConfig = ReturnType<typeof getGeminiConfig>;

/** 화면에서 고른 모델이 목록에 있으면 그 모델, 아니면 기본 모델 */
export function resolveModel(config: GeminiConfig, requested: string | null | undefined): string {
  return requested && isListed(requested) ? requested : config.model;
}

export function createGeminiClient(config: GeminiConfig & { apiKey: string }) {
  return new GoogleGenAI({
    apiKey: config.apiKey,
    ...(config.baseUrl ? { httpOptions: { baseUrl: config.baseUrl } } : {}),
  });
}
