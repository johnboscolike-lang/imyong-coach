import { connection } from "next/server";
import { cancelJob, forgetJob, getJob, isJobId } from "@/lib/gemini/server/jobs";
import { guardFailJson, guardRequest } from "@/lib/server/guard";

/**
 * 분석 작업 상태 (창이 닫힌 동안 끝난 분석 결과 복구)
 *   GET  /api/gemini/job?id=…              → { status: running|done|error|cancelled|missing, result?, error? }
 *   POST /api/gemini/job {id, action}      → action: "cancel"(분석 멈춤) | "forget"(결과를 받았으니 보관 끝)
 */
const noStore = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  await connection();
  const guard = await guardRequest(request);
  if (!guard.ok) return guardFailJson(guard);
  const id = new URL(request.url).searchParams.get("id");
  if (!isJobId(id)) return Response.json({ error: "작업 번호가 올바르지 않습니다." }, { status: 400, headers: noStore });
  const job = await getJob(id, guard.caller.id);
  return Response.json(job ?? { id, status: "missing" }, { headers: noStore });
}

export async function POST(request: Request) {
  const guard = await guardRequest(request);
  if (!guard.ok) return guardFailJson(guard);
  let body: { id?: unknown; action?: unknown } = {};
  try {
    body = await request.json();
  } catch {
    /* 아래에서 거부 */
  }
  if (!isJobId(body.id) || (body.action !== "cancel" && body.action !== "forget")) {
    return Response.json({ error: "요청 형식이 올바르지 않습니다." }, { status: 400, headers: noStore });
  }
  if (body.action === "cancel") await cancelJob(body.id, guard.caller.id);
  else await forgetJob(body.id, guard.caller.id);
  return Response.json({ ok: true }, { headers: noStore });
}
