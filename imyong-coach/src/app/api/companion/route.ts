import { connection } from "next/server";
import { companionStatus, disableCompanion, enableCompanion, newPairing, revokeDevice, state } from "@/lib/server/companion";
import { getEnv } from "@/lib/server/env";
import { guardFailJson, guardRequest } from "@/lib/server/guard";

/**
 * 휴대폰 연결 (PC 화면 전용 — 이 컴퓨터의 localhost에서만)
 *   GET  → { enabled, url, qrSvg, expiresAt, devices, inbox }
 *   POST { action: "enable" | "disable" | "newCode" | "revoke", deviceId? } · { action: "taken", id }
 */
const noStore = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  await connection();
  const guard = await guardRequest(request);
  if (!guard.ok) return guardFailJson(guard);
  if (getEnv().hosted) return Response.json({ enabled: false, unavailable: true }, { headers: noStore });
  return Response.json(await companionStatus(), { headers: noStore });
}

export async function POST(request: Request) {
  const guard = await guardRequest(request);
  if (!guard.ok) return guardFailJson(guard);
  if (getEnv().hosted) return Response.json({ error: "서버 모드에서는 쓸 수 없어요." }, { status: 403, headers: noStore });
  const body = (await request.json().catch(() => ({}))) as { action?: string; deviceId?: unknown; id?: unknown };
  switch (body.action) {
    case "enable": {
      const r = await enableCompanion();
      return r.ok ? Response.json(await companionStatus(), { headers: noStore }) : Response.json({ error: r.error }, { status: 500, headers: noStore });
    }
    case "disable":
      await disableCompanion();
      return Response.json({ ok: true }, { headers: noStore });
    case "newCode":
      newPairing();
      return Response.json(await companionStatus(), { headers: noStore });
    case "revoke":
      if (typeof body.deviceId === "string") revokeDevice(body.deviceId);
      return Response.json({ ok: true }, { headers: noStore });
    case "taken": {
      const item = state.inbox.find((i) => i.id === body.id);
      if (item) item.taken = true;
      return Response.json({ ok: true }, { headers: noStore });
    }
    default:
      return Response.json({ error: "요청 형식이 올바르지 않습니다." }, { status: 400, headers: noStore });
  }
}
