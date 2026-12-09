import { connection } from "next/server";
import { guardFailJson, guardRequest } from "@/lib/server/guard";
import { getVersionInfo } from "@/lib/server/updateCheck";

/** GET /api/version — 새 버전이 있는지 (ZIP으로 받은 경우만 GitHub와 비교) */
export async function GET(request: Request) {
  await connection();
  const guard = await guardRequest(request);
  if (!guard.ok) return guardFailJson(guard);
  const fresh = new URL(request.url).searchParams.get("fresh") === "1";
  return Response.json(await getVersionInfo({ fresh }), { headers: { "Cache-Control": "no-store" } });
}
