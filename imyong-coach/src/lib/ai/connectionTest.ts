import "server-only";
import { createGeminiClient, getGeminiConfig } from "@/lib/gemini/server/config";
import { GeminiError, toGeminiError } from "@/lib/gemini/server/errors";
import { getChatgpt, openRouterApi } from "@/lib/ai/engines";
import { localQualityWarning, probeLocal } from "@/lib/ai/local";
import { openRouterKeyInfo } from "@/lib/ai/openrouter";
import type { ConnectionTarget, ConnectionTestResult } from "@/lib/ai/types";
import type { ServerEnv } from "@/lib/server/env";

/**
 * '연결 테스트' — 저장된 연결로 아주 작은 요청을 보내 되는지 확인하고, 안 되면 쉬운 말로 이유를 알려 줍니다.
 * (비용: 없음 또는 1원 미만)
 */

const plain = (status: number | null, label: string): string => {
  if (status === 401 || status === 403) return `${label} 키가 올바르지 않아요. 복사할 때 앞뒤에 빈칸이나 줄바꿈이 들어가지 않았는지 확인하세요.`;
  if (status === 402) return `${label} 크레딧(잔액)이 부족해요. 충전한 뒤 다시 테스트하세요.`;
  if (status === 404) return `${label}에서 모델이나 주소를 찾지 못했어요. 모델 이름을 확인하세요.`;
  if (status === 429) return `${label} 사용 한도에 걸렸어요. 잠시 뒤 다시 테스트하세요.`;
  if (status !== null && status >= 500) return `${label} 서버가 혼잡해요. 잠시 뒤 다시 테스트하세요.`;
  return `${label}에 연결하지 못했어요. 인터넷 연결을 확인하세요.`;
};

async function httpCheck(url: string, headers: Record<string, string>, label: string, doFetch: typeof fetch): Promise<ConnectionTestResult> {
  try {
    const res = await doFetch(url, { headers, signal: AbortSignal.timeout(15_000) });
    return res.ok ? { ok: true, message: `${label}에 연결됐어요.` } : { ok: false, message: plain(res.status, label), detail: `HTTP ${res.status}` };
  } catch (err) {
    return { ok: false, message: plain(null, label), detail: err instanceof Error ? err.message : String(err) };
  }
}

export async function testConnection(target: ConnectionTarget, env: ServerEnv, doFetch: typeof fetch = fetch): Promise<ConnectionTestResult> {
  switch (target) {
    case "gemini": {
      const config = getGeminiConfig();
      if (config.mock) return { ok: true, message: "모의 모드라 실제 연결은 확인하지 않았어요." };
      if (!config.apiKey) return { ok: false, message: "Gemini 키를 먼저 붙여 넣으세요." };
      try {
        const ai = createGeminiClient({ ...config, apiKey: config.apiKey });
        await ai.models.generateContent({ model: config.model, contents: "[연결 점검] 연결 확인용 요청입니다. 'OK' 두 글자만 답하세요." });
        return { ok: true, message: "Gemini에 연결됐어요. 영상 분석을 바로 쓸 수 있어요." };
      } catch (err) {
        const e = toGeminiError(err, config.model, "analyze");
        return { ok: false, message: e.code === "INVALID_KEY" ? plain(401, "Gemini") : e.message, detail: e.detail };
      }
    }
    case "openrouter": {
      if (!env.OPENROUTER_API_KEY) return { ok: false, message: "'OpenRouter로 로그인'을 먼저 해 주세요." };
      try {
        const info = await openRouterKeyInfo(env.OPENROUTER_API_KEY, { fetch: doFetch, base: openRouterApi(env) });
        const credit = info.limitRemaining !== null ? ` 남은 한도 $${info.limitRemaining.toFixed(2)}.` : info.usage !== null ? ` 지금까지 $${info.usage.toFixed(2)} 사용.` : "";
        return { ok: true, message: `OpenRouter에 연결됐어요.${credit}`, info };
      } catch (err) {
        return { ok: false, message: err instanceof GeminiError ? err.message : plain(null, "OpenRouter"), detail: err instanceof GeminiError ? err.detail : String(err) };
      }
    }
    case "chatgpt": {
      try {
        const st = await getChatgpt().status();
        if (!st.connected) return { ok: false, message: "ChatGPT가 연결되어 있지 않아요. 'ChatGPT 구독으로 로그인'을 눌러 주세요." };
        if (!st.planEnabled) return { ok: false, message: "ChatGPT 플랜 사용이 허용되지 않았어요. 연결을 해제하고 다시 로그인하면서 허용해 주세요." };
        return { ok: true, message: `ChatGPT 플랜에 연결됐어요${st.email ? ` (${st.email})` : ""}. 쓸 수 있는 모델 ${st.models.length}개.` };
      } catch (err) {
        return { ok: false, message: err instanceof GeminiError ? err.message : "ChatGPT 연결을 확인하지 못했어요." };
      }
    }
    case "openai":
      if (!env.OPENAI_API_KEY) return { ok: false, message: "OpenAI 키를 먼저 붙여 넣으세요." };
      return httpCheck(`${env.OPENAI_BASE_URL ?? "https://api.openai.com/v1"}/models`, { Authorization: `Bearer ${env.OPENAI_API_KEY}` }, "OpenAI", doFetch);
    case "xai":
      if (!env.XAI_API_KEY) return { ok: false, message: "Grok(xAI) 키를 먼저 붙여 넣으세요." };
      return httpCheck(`${env.XAI_BASE_URL ?? "https://api.x.ai/v1"}/models`, { Authorization: `Bearer ${env.XAI_API_KEY}` }, "Grok", doFetch);
    case "anthropic":
      if (!env.ANTHROPIC_API_KEY) return { ok: false, message: "Claude 키를 먼저 붙여 넣으세요." };
      return httpCheck(
        `${env.ANTHROPIC_BASE_URL ?? "https://api.anthropic.com"}/v1/models`,
        { "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
        "Claude",
        doFetch,
      );
    case "local": {
      if (!env.LOCAL_LLM_BASE_URL || !env.LOCAL_LLM_MODEL) return { ok: false, message: "내 PC 모델을 먼저 고르세요." };
      const models = await probeLocal(env.LOCAL_LLM_BASE_URL, { fetch: doFetch, timeoutMs: 3000 });
      if (!models) return { ok: false, message: "내 PC의 모델 서버가 꺼져 있어요. Ollama나 LM Studio를 켠 뒤 다시 테스트하세요." };
      if (!models.includes(env.LOCAL_LLM_MODEL)) return { ok: false, message: `'${env.LOCAL_LLM_MODEL}' 모델이 없어요. 모델을 내려받았는지 확인하세요.` };
      return { ok: true, message: `내 PC 모델에 연결됐어요. ${localQualityWarning(env.LOCAL_LLM_MODEL)}` };
    }
  }
}
