import { connection } from "next/server";
import { z } from "zod";
import type { SettingsStatus } from "@/lib/ai/types";
import { getEnv } from "@/lib/server/env";
import { guardFailJson, guardRequest } from "@/lib/server/guard";
import { isDesktop } from "@/lib/server/paths";
import { maskKey, readSettings, updateSettings } from "@/lib/server/settings";

/**
 * AI 연결 설정 (local·데스크톱 전용 — 화면에서 저장, .env.local 수정 불필요)
 *   GET  → SettingsStatus (키 값은 보내지 않음: '••••abcd')
 *   POST → 바꿀 항목만 (빈 문자열 = 지우기)
 */
const noStore = { "Cache-Control": "no-store" };
const key = z.string().max(400).regex(/^[\x21-\x7e]*$/, "키에 빈칸·한글이 들어 있어요. 다시 복사해 주세요.");
const name = z.string().max(200);
const patchSchema = z
  .object({
    geminiApiKey: key,
    openaiApiKey: key,
    openaiModel: name,
    anthropicApiKey: key,
    anthropicModel: name,
    xaiApiKey: key,
    xaiModel: name,
    openrouterKey: key,
    openrouterModel: name,
    openrouterPerceptionModel: name,
    localBaseUrl: z.union([z.literal(""), z.url()]),
    localModel: name,
    onboarded: z.boolean(),
  })
  .partial()
  .strict();

export async function GET(request: Request) {
  await connection();
  const guard = await guardRequest(request);
  if (!guard.ok) return guardFailJson(guard);
  const env = getEnv();
  const s = readSettings();
  const status: SettingsStatus = {
    mode: env.hosted ? "hosted" : "local",
    desktop: isDesktop(),
    onboarded: Boolean(s.onboarded),
    editable: !env.hosted,
    // 서버 모드에서는 운영자 키 정보를 보여 주지 않음
    keys: env.hosted
      ? {}
      : {
          gemini: maskKey(s.geminiApiKey ?? process.env.GEMINI_API_KEY),
          openai: maskKey(env.OPENAI_API_KEY),
          anthropic: maskKey(env.ANTHROPIC_API_KEY),
          xai: maskKey(env.XAI_API_KEY),
          openrouter: maskKey(env.OPENROUTER_API_KEY),
        },
    models: {
      openai: env.OPENAI_MODEL,
      anthropic: env.ANTHROPIC_MODEL,
      xai: env.XAI_MODEL,
      openrouter: env.OPENROUTER_MODEL,
      openrouterPerception: env.OPENROUTER_PERCEPTION_MODEL,
      local: env.LOCAL_LLM_MODEL,
    },
    localBaseUrl: env.LOCAL_LLM_BASE_URL,
  };
  return Response.json(status, { headers: noStore });
}

export async function POST(request: Request) {
  const guard = await guardRequest(request);
  if (!guard.ok) return guardFailJson(guard);
  if (getEnv().hosted) return Response.json({ error: "서버 설정은 운영자가 바꿔요." }, { status: 403, headers: noStore });
  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? "설정 형식이 올바르지 않아요." }, { status: 400, headers: noStore });
  }
  updateSettings(parsed.data);
  return Response.json({ ok: true }, { headers: noStore });
}
