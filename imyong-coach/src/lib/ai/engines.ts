import "server-only";
import { createChatgpt, type ChatgptClient } from "@/lib/ai/chatgpt";
import { anthropicJudge, responsesJudge, type Judge } from "@/lib/ai/judges";
import { ENGINE_LABEL, type EngineId, type EngineInfo, type PaidBy } from "@/lib/ai/types";
import { GeminiError } from "@/lib/gemini/server/errors";
import { getEnv, type ServerEnv } from "@/lib/server/env";
import { sealedFile } from "@/lib/server/secretBox";

/** 엔진 목록·결제 주체·채점기 만들기 (키·연결 상태는 서버에서만 확인, 값은 브라우저로 보내지 않음) */

/**
 * ChatGPT 플랜(SIWC)을 쓸 수 있는 배포인지.
 * OpenAI 공식 경로는 '오픈소스·로컬 실행 앱'만 셀프서비스(127.0.0.1 루프백 콜백). 원격 호스팅·유료 서비스는
 * OpenAI 승인(관심 신청서) 후에만 가능하므로 hosted에서는 꺼 둡니다.
 */
export function chatgptAvailability(env: ServerEnv): { enabled: boolean; reason?: string } {
  if (env.hosted) {
    return { enabled: false, reason: "여러 사람이 쓰는 서비스에서 ChatGPT 플랜 연결은 OpenAI 승인 후에 열려요. 지금은 내 컴퓨터에서 실행(시작하기.bat)할 때만 쓸 수 있어요." };
  }
  if (env.CHATGPT_PLAN === "0") return { enabled: false, reason: ".env.local에서 CHATGPT_PLAN=0으로 꺼 두었어요." };
  return { enabled: true };
}

const g = globalThis as unknown as { __imyongChatgpt?: ChatgptClient };

export function getChatgpt(): ChatgptClient {
  const env = getEnv();
  return (g.__imyongChatgpt ??= createChatgpt({
    authBase: env.CHATGPT_AUTH_BASE_URL ?? "https://auth.openai.com",
    apiBase: env.CHATGPT_API_BASE_URL ?? "https://api.openai.com/v1",
    store: sealedFile("chatgpt-credentials.json"),
    fetch: (...args) => fetch(...args),
    now: Date.now,
  }));
}

/**
 * hosted + 월 예산이 있으면 서버 키 OpenAI·Claude·Grok 채점을 끔: 가격표가 없어 예산에 잡히지 않기 때문(예산 우회 방지).
 * ponytail: models.ts에 이 모델들 가격을 넣고 finishUsage가 채점 비용도 더하면 이 제한을 풀 수 있음.
 */
export function unmeteredReason(env: Pick<ServerEnv, "hosted" | "BUDGET_USD_PER_MONTH">): string | null {
  return env.hosted && env.BUDGET_USD_PER_MONTH ? "월 예산을 쓰는 서버에서는 비용을 셀 수 있는 Gemini로만 채점해요." : null;
}

const paidByFor = (env: ServerEnv, engine: EngineId): PaidBy => (engine === "chatgpt" ? "user-plan" : env.hosted ? "server" : "own-key");

export async function listEngines(env: ServerEnv, gemini: { hasKey: boolean; mock: boolean }): Promise<EngineInfo[]> {
  const needGemini = gemini.hasKey || gemini.mock ? null : "영상 인식에 쓸 GEMINI_API_KEY가 필요해요.";
  const keyed = (id: "openai" | "anthropic" | "xai", key?: string, model?: string): EngineInfo => {
    const prefix = id.toUpperCase();
    const reason = !key || !model ? `.env.local에 ${prefix}_API_KEY와 ${prefix}_MODEL을 넣으면 쓸 수 있어요.` : (unmeteredReason(env) ?? needGemini);
    return { id, label: ENGINE_LABEL[id], available: !reason, ...(reason ? { reason } : {}), paidBy: paidByFor(env, id), model: model ?? null, twoStage: true };
  };
  const list: EngineInfo[] = [
    {
      id: "gemini",
      label: ENGINE_LABEL.gemini,
      available: gemini.hasKey || gemini.mock,
      ...(gemini.hasKey || gemini.mock ? {} : { reason: "GEMINI_API_KEY가 필요해요." }),
      paidBy: paidByFor(env, "gemini"),
      twoStage: false,
    },
  ];
  const cg = chatgptAvailability(env);
  if (cg.enabled) {
    const st = await getChatgpt().status();
    const reason = !st.connected ? "아래 'ChatGPT로 계속하기'로 연결하세요." : !st.planEnabled ? "ChatGPT 플랜 사용이 허용되지 않았어요. 다시 연결해 주세요." : needGemini;
    list.push({ id: "chatgpt", label: ENGINE_LABEL.chatgpt, available: !reason, ...(reason ? { reason } : {}), paidBy: "user-plan", model: st.model, twoStage: true });
  } else {
    list.push({ id: "chatgpt", label: ENGINE_LABEL.chatgpt, available: false, reason: cg.reason, paidBy: "user-plan", model: null, twoStage: true });
  }
  list.push(keyed("openai", env.OPENAI_API_KEY, env.OPENAI_MODEL), keyed("anthropic", env.ANTHROPIC_API_KEY, env.ANTHROPIC_MODEL), keyed("xai", env.XAI_API_KEY, env.XAI_MODEL));
  return list;
}

/** 채점기 만들기 (쓸 수 없으면 안내 오류) */
export async function resolveJudge(engine: Exclude<EngineId, "gemini">, env: ServerEnv): Promise<{ judge: Judge; model: string; label: string; paidBy: PaidBy }> {
  const label = ENGINE_LABEL[engine];
  const paidBy = paidByFor(env, engine);
  const unmetered = engine !== "chatgpt" ? unmeteredReason(env) : null;
  if (unmetered) throw new GeminiError("BAD_REQUEST", unmetered);
  const missing = (prefix: string) => new GeminiError("NO_API_KEY", `${label}로 채점하려면 .env.local에 ${prefix}_API_KEY와 ${prefix}_MODEL이 필요해요.`);
  switch (engine) {
    case "chatgpt": {
      const cg = chatgptAvailability(env);
      if (!cg.enabled) throw new GeminiError("PLAN_UNAVAILABLE", cg.reason ?? "ChatGPT 플랜을 쓸 수 없어요.");
      const client = getChatgpt();
      const token = await client.accessToken();
      const model = client.selectedModel() ?? (await client.models(token))[0]?.slug;
      if (!model) throw new GeminiError("PLAN_UNAVAILABLE", "이 ChatGPT 계정에서 쓸 수 있는 모델을 찾지 못했어요.");
      return {
        judge: responsesJudge({ baseUrl: env.CHATGPT_API_BASE_URL ?? "https://api.openai.com/v1", token: () => client.accessToken(), model, plan: true, label: "ChatGPT" }),
        model,
        label,
        paidBy,
      };
    }
    case "openai": {
      const { OPENAI_API_KEY: key, OPENAI_MODEL: model } = env;
      if (!key || !model) throw missing("OPENAI");
      return { judge: responsesJudge({ baseUrl: env.OPENAI_BASE_URL ?? "https://api.openai.com/v1", token: async () => key, model, plan: false, label }), model, label, paidBy };
    }
    case "xai": {
      const { XAI_API_KEY: key, XAI_MODEL: model } = env;
      if (!key || !model) throw missing("XAI");
      return { judge: responsesJudge({ baseUrl: env.XAI_BASE_URL ?? "https://api.x.ai/v1", token: async () => key, model, plan: false, label }), model, label, paidBy };
    }
    case "anthropic": {
      const { ANTHROPIC_API_KEY: key, ANTHROPIC_MODEL: model } = env;
      if (!key || !model) throw missing("ANTHROPIC");
      return { judge: anthropicJudge({ baseUrl: env.ANTHROPIC_BASE_URL ?? "https://api.anthropic.com", apiKey: key, model }), model, label, paidBy };
    }
  }
}
