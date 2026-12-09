import { connection } from "next/server";
import type { GeminiClientConfig } from "@/lib/gemini/events";
import { getGeminiConfig } from "@/lib/gemini/server/config";
import { listEngines } from "@/lib/ai/engines";
import { getEnv } from "@/lib/server/env";
import { readSettings } from "@/lib/server/settings";
import { guardFailJson, guardRequest } from "@/lib/server/guard";
import { MODEL_OPTIONS } from "@/lib/models";

/**
 * GET /api/gemini/config — 입력 화면에 보여 줄 설정 (기본 모델, 고를 수 있는 모델, API 키 설정 여부)
 * API 키 값 자체는 절대 보내지 않습니다.
 */
export async function GET(request: Request) {
  // 빌드 시점이 아니라 요청 시점의 .env.local 값을 읽도록 (Cache Components는 GET을 미리 렌더링할 수 있음)
  await connection();
  const guard = await guardRequest(request);
  if (!guard.ok) return guardFailJson(guard);
  const config = getGeminiConfig();
  const body: GeminiClientConfig = {
    defaultModel: config.model,
    hasApiKey: Boolean(config.apiKey),
    mock: config.mock,
    options: MODEL_OPTIONS.map(({ id, label, badge, description }) => ({ id, label, badge, description })),
    ignoredModel: config.ignoredModel,
    appMode: getEnv().hosted ? "hosted" : "local",
    engines: await listEngines(getEnv(), { hasKey: Boolean(config.apiKey), mock: config.mock }),
  };
  body.needsSetup = !getEnv().hosted && !readSettings().onboarded && !body.engines?.some((e) => e.available);
  return Response.json(body, { headers: { "Cache-Control": "no-store" } });
}
