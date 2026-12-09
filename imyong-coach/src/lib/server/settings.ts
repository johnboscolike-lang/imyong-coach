import "server-only";
import fs from "node:fs";
import path from "node:path";
import { dataDir } from "@/lib/server/paths";
import { sealedFile } from "@/lib/server/secretBox";

/**
 * 화면에서 저장하는 AI 연결 설정 (local·데스크톱 전용 — .env.local을 고칠 필요 없음).
 * 키는 암호화 파일(settings.json, AES-256-GCM)에만 두고 브라우저로 보내지 않습니다.
 * 데스크톱 앱에서는 암호화 키를 OS 보안 저장소(Electron safeStorage: macOS 키체인·Windows DPAPI)가 지킵니다.
 * 같은 항목이 .env.local에도 있으면 화면에서 저장한 값이 우선입니다(사용자가 마지막으로 고른 것).
 */
export interface UserSettings {
  geminiApiKey?: string;
  openaiApiKey?: string;
  openaiModel?: string;
  anthropicApiKey?: string;
  anthropicModel?: string;
  xaiApiKey?: string;
  xaiModel?: string;
  /** OpenRouter 로그인(OAuth PKCE)으로 받은 키 + 고른 모델 */
  openrouterKey?: string;
  openrouterModel?: string;
  openrouterPerceptionModel?: string;
  /** 내 PC의 무료 모델 (Ollama·LM Studio 등 OpenAI 호환 주소) */
  localBaseUrl?: string;
  localModel?: string;
  /** 처음 연결 화면을 마쳤는지 */
  onboarded?: boolean;
}

/** 설정 → 환경변수 이름 (getEnv·Gemini 설정이 같은 이름으로 읽음) */
const ENV_NAME: Partial<Record<keyof UserSettings, string>> = {
  geminiApiKey: "GEMINI_API_KEY",
  openaiApiKey: "OPENAI_API_KEY",
  openaiModel: "OPENAI_MODEL",
  anthropicApiKey: "ANTHROPIC_API_KEY",
  anthropicModel: "ANTHROPIC_MODEL",
  xaiApiKey: "XAI_API_KEY",
  xaiModel: "XAI_MODEL",
  openrouterKey: "OPENROUTER_API_KEY",
  openrouterModel: "OPENROUTER_MODEL",
  openrouterPerceptionModel: "OPENROUTER_PERCEPTION_MODEL",
  localBaseUrl: "LOCAL_LLM_BASE_URL",
  localModel: "LOCAL_LLM_MODEL",
};

const store = () => sealedFile<UserSettings>("settings.json");
// 요청마다 파일을 풀지 않도록 수정 시각으로 기억
let cache: { mtime: number; value: UserSettings } | null = null;

export function readSettings(): UserSettings {
  const file = path.join(/*turbopackIgnore: true*/ dataDir(), "settings.json");
  let mtime = -1;
  try {
    mtime = fs.statSync(file).mtimeMs;
  } catch {
    return {};
  }
  if (cache?.mtime === mtime) return cache.value;
  const value = store().read() ?? {};
  cache = { mtime, value };
  return value;
}

/** 일부만 바꿔 저장 (undefined·빈 문자열은 지움) */
export function updateSettings(patch: Partial<UserSettings>): UserSettings {
  const next: UserSettings = { ...readSettings() };
  for (const [k, v] of Object.entries(patch) as [keyof UserSettings, unknown][]) {
    if (v === undefined || v === "" || v === null) delete next[k];
    else (next as Record<string, unknown>)[k] = typeof v === "string" ? v.trim() : v;
  }
  store().write(next);
  cache = null;
  return next;
}

/** process.env + 화면 설정 (hosted는 운영자 환경변수만 씀) */
export function settingsEnv(source: Record<string, string | undefined> = process.env): Record<string, string | undefined> {
  if (String(source.APP_MODE ?? "").trim().toLowerCase() === "hosted") return source;
  const s = readSettings();
  const merged = { ...source };
  for (const [k, name] of Object.entries(ENV_NAME) as [keyof UserSettings, string][]) {
    const v = s[k];
    if (typeof v === "string" && v) merged[name] = v;
  }
  return merged;
}

/** 화면에 보여 줄 때: 키 값 대신 '있음'과 끝 4자리만 */
export function maskKey(key: string | undefined): string | null {
  if (!key) return null;
  return key.length <= 8 ? "••••" : `••••${key.slice(-4)}`;
}
