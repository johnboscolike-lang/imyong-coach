import "server-only";
import { z } from "zod";
import { settingsEnv } from "@/lib/server/settings";

/**
 * 서버 설정 (.env.local / 배포 환경변수) — 한 곳에서 읽고 검증합니다.
 *  - local(기본): 지금처럼 이 컴퓨터에서만. 값이 틀려도 기본값으로 계속 동작(시작하기.bat 사용자 보호)
 *  - hosted: 여러 사람이 쓰는 서버. 필수 값이 없으면 시작하지 않음(설정 실수를 바로 알림)
 * Gemini 관련 값은 기존 src/lib/gemini/server/config.ts가 그대로 읽습니다.
 */

/** .env에 `KEY=`처럼 비워 둔 값은 '설정 안 함'으로 */
const opt = <T extends z.ZodType>(s: T) => z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), s.optional());
const num = (def: number) => z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), z.coerce.number().int().min(0).default(def));

const schema = z.object({
  APP_MODE: z.preprocess((v) => (typeof v === "string" ? v.trim().toLowerCase() || undefined : v), z.enum(["local", "hosted"]).default("local")),
  /** hosted: 사용자가 여는 주소 (예: https://coach.example.kr) — OAuth 콜백·출처 검사 기준 */
  APP_URL: opt(z.url()),
  /** hosted: 세션 서명·자격 증명 암호화 키 (32자 이상 무작위) */
  APP_SECRET: opt(z.string().min(32, "APP_SECRET은 32자 이상이어야 합니다")),
  DATABASE_PATH: opt(z.string()),

  GOOGLE_CLIENT_ID: opt(z.string()),
  GOOGLE_CLIENT_SECRET: opt(z.string()),
  KAKAO_CLIENT_ID: opt(z.string()),
  KAKAO_CLIENT_SECRET: opt(z.string()),
  NAVER_CLIENT_ID: opt(z.string()),
  NAVER_CLIENT_SECRET: opt(z.string()),

  /** hosted 할당량 (사용자 1명 기준, 0 = 막음) */
  QUOTA_ANALYSES_PER_DAY: num(5),
  QUOTA_PRACTICE_PER_DAY: num(20),
  RATE_LIMIT_PER_MIN: num(6),
  /** hosted: 서버 키로 쓰는 AI 비용의 월 상한(USD). 비우면 상한 없음 */
  BUDGET_USD_PER_MONTH: opt(z.coerce.number().positive()),
  /** AI 호출 한 번의 전체 제한 시간 (재시도 포함) */
  AI_TIMEOUT_MS: num(15 * 60_000),

  /** 서버 키 채점 엔진 (키와 모델이 모두 있어야 목록에 보임) */
  OPENAI_API_KEY: opt(z.string()),
  OPENAI_MODEL: opt(z.string()),
  OPENAI_BASE_URL: opt(z.url()),
  ANTHROPIC_API_KEY: opt(z.string()),
  ANTHROPIC_MODEL: opt(z.string()),
  ANTHROPIC_BASE_URL: opt(z.url()),
  XAI_API_KEY: opt(z.string()),
  XAI_MODEL: opt(z.string()),
  XAI_BASE_URL: opt(z.url()),

  /** OpenRouter (로그인으로 받은 키 또는 직접 넣은 키) — Claude·Gemini·GPT 등을 OpenRouter 크레딧으로 */
  OPENROUTER_API_KEY: opt(z.string()),
  /** 채점 모델 (비우면 목록에서 Claude 계열을 고름) */
  OPENROUTER_MODEL: opt(z.string()),
  /** 영상 인식 모델 (Gemini 키가 없을 때, 비우면 영상을 받는 Gemini 계열) */
  OPENROUTER_PERCEPTION_MODEL: opt(z.string()),
  OPENROUTER_BASE_URL: opt(z.url()),
  /** 내 PC의 무료 모델 (Ollama http://localhost:11434/v1 · LM Studio http://localhost:1234/v1) */
  LOCAL_LLM_BASE_URL: opt(z.url()),
  LOCAL_LLM_MODEL: opt(z.string()),

  /** ChatGPT 플랜 사용(Sign in with ChatGPT). local 기본 켜짐, hosted는 OpenAI 승인 전까지 꺼짐 */
  CHATGPT_PLAN: opt(z.enum(["0", "1"])),
  /** 테스트용: OpenAI 인증·API 서버 주소 바꾸기 */
  CHATGPT_AUTH_BASE_URL: opt(z.url()),
  CHATGPT_API_BASE_URL: opt(z.url()),
});

export type ServerEnv = z.infer<typeof schema> & { hosted: boolean };

export function hostedProblems(env: z.infer<typeof schema>): string[] {
  if (env.APP_MODE !== "hosted") return [];
  const problems: string[] = [];
  if (!env.APP_URL) problems.push("APP_URL(사용자가 여는 https 주소)이 필요합니다.");
  if (!env.APP_SECRET) problems.push("APP_SECRET(32자 이상 무작위 문자열)이 필요합니다.");
  const providers = [
    env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET,
    env.KAKAO_CLIENT_ID && env.KAKAO_CLIENT_SECRET,
    env.NAVER_CLIENT_ID && env.NAVER_CLIENT_SECRET,
  ];
  if (!providers.some(Boolean)) problems.push("로그인 제공자(Google·카카오·네이버) 중 하나 이상의 CLIENT_ID와 CLIENT_SECRET이 필요합니다.");
  return problems;
}

/**
 * 설정 읽기. hosted에서 필수 값이 빠졌거나 형식이 틀리면 예외(서버가 잘못된 설정으로 열리지 않게).
 * local에서는 틀린 값만 무시하고 기본값으로 동작합니다.
 */
export function getEnv(source: Record<string, string | undefined> = settingsEnv()): ServerEnv {
  const parsed = schema.safeParse(source);
  if (parsed.success) {
    const problems = hostedProblems(parsed.data);
    if (problems.length) throw new Error(`[설정 오류] ${problems.join(" ")}`);
    return { ...parsed.data, hosted: parsed.data.APP_MODE === "hosted" };
  }
  const wantsHosted = String(source.APP_MODE ?? "").trim().toLowerCase() === "hosted";
  const detail = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(", ");
  if (wantsHosted) throw new Error(`[설정 오류] ${detail}`);
  // local: 틀린 항목만 빼고 다시 읽기
  const bad = new Set(parsed.error.issues.map((i) => String(i.path[0])));
  const cleaned = Object.fromEntries(Object.entries(source).filter(([k]) => !bad.has(k)));
  console.warn(`[설정] 잘못된 값을 무시합니다: ${detail}`);
  const retry = schema.parse(cleaned);
  return { ...retry, hosted: false };
}

export const isHosted = () => getEnv().hosted;
