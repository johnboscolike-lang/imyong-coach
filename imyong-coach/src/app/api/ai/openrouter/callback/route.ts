import { connection } from "next/server";
import { completeOpenRouterLogin } from "@/lib/ai/openrouter";
import { callbackPage } from "@/lib/server/callbackPage";
import { getEnv } from "@/lib/server/env";
import { log } from "@/lib/server/log";
import { updateSettings } from "@/lib/server/settings";

/** GET /api/ai/openrouter/callback?code=…&state=… — OpenRouter 로그인에서 돌아오는 곳 (state로 확인, 1회용·10분) */
export async function GET(request: Request) {
  await connection();
  if (getEnv().hosted) return new Response("Not found", { status: 404 });
  const result = await completeOpenRouterLogin(new URL(request.url).searchParams).catch((err) => {
    log.error("openrouter.callback_failed", { err });
    return { error: "OpenRouter 연결 중 오류가 났어요. 다시 시도해 주세요." };
  });
  if ("error" in result) return callbackPage(false, result.error);
  updateSettings({ openrouterKey: result.key });
  log.info("openrouter.connected");
  return callbackPage(true, "OpenRouter에 연결했어요. Claude·Gemini 등 여러 모델을 내 OpenRouter 크레딧으로 쓸 수 있어요.");
}
