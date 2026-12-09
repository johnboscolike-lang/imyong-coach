import { connection } from "next/server";
import { openRouterApi } from "@/lib/ai/engines";
import { OPENROUTER_CALLBACK_PATH, openRouterKeyInfo, openRouterModels, pickJudgeModel, pickPerceptionModel, startOpenRouterLogin } from "@/lib/ai/openrouter";
import { getEnv } from "@/lib/server/env";
import { guardFailJson, guardRequest } from "@/lib/server/guard";
import { updateSettings } from "@/lib/server/settings";

/**
 * OpenRouter 연결 (local·데스크톱)
 *   GET  → { connected, credits, judgeModels, videoModels, model, perceptionModel }
 *   POST { action: "connect" }   → { url } (새 창으로 열 OpenRouter 로그인 주소)
 *   POST { action: "disconnect" } · { action: "model", model } · { action: "perceptionModel", model }
 */
const noStore = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  await connection();
  const guard = await guardRequest(request);
  if (!guard.ok) return guardFailJson(guard);
  const env = getEnv();
  const models = await openRouterModels({ base: openRouterApi(env) });
  const credits = env.OPENROUTER_API_KEY && !env.hosted ? await openRouterKeyInfo(env.OPENROUTER_API_KEY, { base: openRouterApi(env) }).catch(() => null) : null;
  return Response.json(
    {
      connected: Boolean(env.OPENROUTER_API_KEY),
      credits,
      model: env.OPENROUTER_MODEL ?? pickJudgeModel(models),
      perceptionModel: env.OPENROUTER_PERCEPTION_MODEL ?? pickPerceptionModel(models),
      // 고르기 쉽게: Claude·GPT·Gemini 등 주요 회사 모델만
      judgeModels: models.filter((m) => /^(anthropic|openai|google|x-ai|deepseek|qwen|meta-llama|mistralai)\//.test(m.id)).map((m) => ({ id: m.id, name: m.name })),
      videoModels: models.filter((m) => m.video).map((m) => ({ id: m.id, name: m.name })),
    },
    { headers: noStore },
  );
}

export async function POST(request: Request) {
  const guard = await guardRequest(request);
  if (!guard.ok) return guardFailJson(guard);
  if (getEnv().hosted) return Response.json({ error: "서버에서는 아직 OpenRouter 로그인을 쓸 수 없어요." }, { status: 403, headers: noStore });
  const body = (await request.json().catch(() => ({}))) as { action?: string; model?: unknown };
  const url = new URL(request.url);
  switch (body.action) {
    case "connect":
      return Response.json({ url: startOpenRouterLogin(`http://localhost:${url.port || "3000"}${OPENROUTER_CALLBACK_PATH}`) }, { headers: noStore });
    case "disconnect":
      updateSettings({ openrouterKey: "", openrouterModel: "", openrouterPerceptionModel: "" });
      return Response.json({ ok: true }, { headers: noStore });
    case "model":
    case "perceptionModel":
      if (typeof body.model !== "string" || body.model.length > 200) return Response.json({ error: "모델을 고르세요." }, { status: 400, headers: noStore });
      updateSettings(body.action === "model" ? { openrouterModel: body.model } : { openrouterPerceptionModel: body.model });
      return Response.json({ ok: true }, { headers: noStore });
    default:
      return Response.json({ error: "요청 형식이 올바르지 않습니다." }, { status: 400, headers: noStore });
  }
}
