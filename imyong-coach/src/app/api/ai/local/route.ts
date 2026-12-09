import { connection } from "next/server";
import { detectLocal, localQualityWarning } from "@/lib/ai/local";
import { getEnv } from "@/lib/server/env";
import { guardFailJson, guardRequest } from "@/lib/server/guard";

/** GET /api/ai/local — 이 컴퓨터의 Ollama(11434)·LM Studio(1234) 찾기 + 모델별 품질 안내 */
export async function GET(request: Request) {
  await connection();
  const guard = await guardRequest(request);
  if (!guard.ok) return guardFailJson(guard);
  if (getEnv().hosted) return Response.json({ servers: [] });
  const servers = await detectLocal();
  return Response.json(
    { servers: servers.map((s) => ({ ...s, models: s.models.map((m) => ({ id: m, warning: localQualityWarning(m) })) })) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
