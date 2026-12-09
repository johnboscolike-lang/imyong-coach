import "server-only";
import { createChatgpt, type ChatgptClient } from "@/lib/ai/chatgpt";
import { anthropicJudge, chatCompletionsJudge, responsesJudge, type Judge } from "@/lib/ai/judges";
import { localQualityWarning } from "@/lib/ai/local";
import { OPENROUTER_HEADERS, openRouterModels, pickJudgeModel } from "@/lib/ai/openrouter";
import { ENGINE_LABEL, type EngineId, type EngineInfo, type PaidBy, type PerceptionBy } from "@/lib/ai/types";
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

/** 2단계 분석의 영상 인식 수단: Gemini 키가 있으면 Gemini, 없으면 OpenRouter(영상 받는 Gemini 모델), 둘 다 없으면 null */
export function perceptionBy(env: ServerEnv, gemini: { hasKey: boolean; mock: boolean }): PerceptionBy | null {
  if (gemini.hasKey || gemini.mock) return "gemini";
  return env.OPENROUTER_API_KEY ? "openrouter" : null;
}

const NEED_PERCEPTION = "영상에서 말·행동을 읽을 Gemini 키(무료) 또는 OpenRouter 로그인이 필요해요.";
const CONNECT_HINT = "'AI 연결'에서 키를 넣으면 쓸 수 있어요.";

export async function listEngines(env: ServerEnv, gemini: { hasKey: boolean; mock: boolean }): Promise<EngineInfo[]> {
  const perception = perceptionBy(env, gemini);
  const needPerception = perception ? null : NEED_PERCEPTION;
  const twoStage = (id: EngineId, reason: string | null, model: string | null, extra: Partial<EngineInfo> = {}): EngineInfo => ({
    id,
    label: ENGINE_LABEL[id],
    available: !reason,
    ...(reason ? { reason } : {}),
    paidBy: paidByFor(env, id),
    model,
    twoStage: true,
    perception,
    ...extra,
  });
  const keyed = (id: "openai" | "anthropic" | "xai", key?: string, model?: string) =>
    twoStage(id, !key || !model ? CONNECT_HINT : (unmeteredReason(env) ?? needPerception), model ?? null);

  const list: EngineInfo[] = [
    {
      id: "gemini",
      label: ENGINE_LABEL.gemini,
      available: gemini.hasKey || gemini.mock,
      ...(gemini.hasKey || gemini.mock ? {} : { reason: "Gemini API 키가 필요해요(무료 발급)." }),
      paidBy: paidByFor(env, "gemini"),
      twoStage: false,
    },
  ];
  const cg = chatgptAvailability(env);
  if (cg.enabled) {
    const st = await getChatgpt().status();
    const reason = !st.connected ? "'ChatGPT 구독으로 로그인'으로 연결하세요." : !st.planEnabled ? "ChatGPT 플랜 사용이 허용되지 않았어요. 다시 연결해 주세요." : needPerception;
    list.push({ ...twoStage("chatgpt", reason, st.model), paidBy: "user-plan" });
  } else {
    list.push({ ...twoStage("chatgpt", cg.reason ?? "쓸 수 없어요.", null), paidBy: "user-plan" });
  }
  if (env.OPENROUTER_API_KEY) {
    const model = env.OPENROUTER_MODEL ?? pickJudgeModel(await openRouterModels({ base: openRouterApi(env) }));
    list.push(twoStage("openrouter", model ? unmeteredReason(env) : "OpenRouter 모델 목록을 불러오지 못했어요. 인터넷 연결을 확인하세요.", model));
  } else {
    list.push(twoStage("openrouter", "'OpenRouter로 로그인'으로 연결하세요.", null));
  }
  list.push(keyed("openai", env.OPENAI_API_KEY, env.OPENAI_MODEL), keyed("anthropic", env.ANTHROPIC_API_KEY, env.ANTHROPIC_MODEL), keyed("xai", env.XAI_API_KEY, env.XAI_MODEL));
  const localModel = env.LOCAL_LLM_BASE_URL && env.LOCAL_LLM_MODEL ? env.LOCAL_LLM_MODEL : null;
  list.push(
    twoStage("local", localModel ? (env.hosted ? "서버에서는 쓸 수 없어요." : needPerception) : "'내 PC의 무료 모델'에서 Ollama·LM Studio를 연결하세요.", localModel, {
      ...(localModel ? { warning: localQualityWarning(localModel) } : {}),
    }),
  );
  return list;
}

export const openRouterApi = (env: ServerEnv) => env.OPENROUTER_BASE_URL ?? "https://openrouter.ai/api/v1";

/** 채점기 만들기 (쓸 수 없으면 안내 오류) */
export async function resolveJudge(engine: Exclude<EngineId, "gemini">, env: ServerEnv): Promise<{ judge: Judge; model: string; label: string; paidBy: PaidBy }> {
  const label = ENGINE_LABEL[engine];
  const paidBy = paidByFor(env, engine);
  const unmetered = engine !== "chatgpt" ? unmeteredReason(env) : null;
  if (unmetered) throw new GeminiError("BAD_REQUEST", unmetered);
  const missing = () => new GeminiError("NO_API_KEY", `${label}로 채점하려면 'AI 연결'에서 키와 모델을 넣어 주세요.`);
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
    case "openrouter": {
      const key = env.OPENROUTER_API_KEY;
      if (!key) throw new GeminiError("NO_API_KEY", "'OpenRouter로 로그인'으로 먼저 연결해 주세요.");
      const model = env.OPENROUTER_MODEL ?? pickJudgeModel(await openRouterModels({ base: openRouterApi(env) }));
      if (!model) throw new GeminiError("SERVER_BUSY", "OpenRouter 모델 목록을 불러오지 못했어요. 잠시 뒤 다시 시도하세요.");
      return {
        judge: chatCompletionsJudge({ baseUrl: openRouterApi(env), token: async () => key, model, label: "OpenRouter", attachments: "all", headers: OPENROUTER_HEADERS }),
        model,
        label,
        paidBy,
      };
    }
    case "local": {
      const { LOCAL_LLM_BASE_URL: baseUrl, LOCAL_LLM_MODEL: model } = env;
      if (env.hosted) throw new GeminiError("BAD_REQUEST", "서버에서는 내 PC 모델을 쓸 수 없어요.");
      if (!baseUrl || !model) throw missing();
      // 작은 무료 모델은 이미지·PDF를 못 읽는 경우가 많아 문제지는 글만 보냄
      return {
        judge: chatCompletionsJudge({ baseUrl: baseUrl.replace(/\/$/, ""), token: async () => "local", model, label: "내 PC 모델", attachments: "none" }),
        model,
        label,
        paidBy,
      };
    }
    case "openai": {
      const { OPENAI_API_KEY: key, OPENAI_MODEL: model } = env;
      if (!key || !model) throw missing();
      return { judge: responsesJudge({ baseUrl: env.OPENAI_BASE_URL ?? "https://api.openai.com/v1", token: async () => key, model, plan: false, label }), model, label, paidBy };
    }
    case "xai": {
      const { XAI_API_KEY: key, XAI_MODEL: model } = env;
      if (!key || !model) throw missing();
      return { judge: responsesJudge({ baseUrl: env.XAI_BASE_URL ?? "https://api.x.ai/v1", token: async () => key, model, plan: false, label }), model, label, paidBy };
    }
    case "anthropic": {
      const { ANTHROPIC_API_KEY: key, ANTHROPIC_MODEL: model } = env;
      if (!key || !model) throw missing();
      return { judge: anthropicJudge({ baseUrl: env.ANTHROPIC_BASE_URL ?? "https://api.anthropic.com", apiKey: key, model }), model, label, paidBy };
    }
  }
}
