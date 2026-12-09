import { testConnection } from "@/lib/ai/connectionTest";
import { CONNECTION_TARGETS, type ConnectionTarget } from "@/lib/ai/types";
import { getEnv } from "@/lib/server/env";
import { guardFailJson, guardRequest, rateLimitOnly } from "@/lib/server/guard";

/** POST /api/ai/test { target } — 저장된 연결로 '연결 테스트' (쉬운 말 결과) */
export async function POST(request: Request) {
  const guard = await guardRequest(request);
  if (!guard.ok) return guardFailJson(guard);
  const limited = rateLimitOnly(guard.caller);
  if (limited) return guardFailJson(limited);
  const body = (await request.json().catch(() => ({}))) as { target?: string };
  if (!CONNECTION_TARGETS.includes(body.target as ConnectionTarget)) {
    return Response.json({ ok: false, message: "무엇을 테스트할지 알 수 없어요." }, { status: 400 });
  }
  const env = getEnv();
  const result = await testConnection(body.target as ConnectionTarget, env);
  // 서버 모드에서는 운영자 계정 정보(크레딧 등)를 돌려주지 않음
  if (env.hosted) delete result.info;
  return Response.json(result, { headers: { "Cache-Control": "no-store" } });
}
