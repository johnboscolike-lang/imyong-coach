import { connection } from "next/server";
import { CALLBACK_PATH } from "@/lib/ai/chatgpt";
import { chatgptAvailability, getChatgpt } from "@/lib/ai/engines";
import type { ChatgptStatus } from "@/lib/ai/types";
import { getEnv } from "@/lib/server/env";
import { guardFailJson, guardRequest } from "@/lib/server/guard";
import { log } from "@/lib/server/log";

/**
 * ChatGPT 플랜 연결 (Sign in with ChatGPT · local 모드 전용)
 *   GET  → ChatgptStatus (토큰 값은 절대 보내지 않음)
 *   POST { action: "connect" }             → { url } (브라우저가 이동할 OpenAI 로그인 주소)
 *   POST { action: "disconnect" }          → { revoked }
 *   POST { action: "model", model }        → 채점에 쓸 모델 고르기
 *   POST { action: "welcomed" }            → 처음 연결 안내를 봤음
 */
const noStore = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  await connection();
  const guard = await guardRequest(request);
  if (!guard.ok) return guardFailJson(guard);
  const avail = chatgptAvailability(getEnv());
  const off: ChatgptStatus = { ...avail, connected: false, email: null, planEnabled: false, models: [], model: null, welcomed: false };
  if (!avail.enabled) return Response.json(off, { headers: noStore });
  const status: ChatgptStatus = { ...avail, ...(await getChatgpt().status()) };
  return Response.json(status, { headers: noStore });
}

export async function POST(request: Request) {
  const guard = await guardRequest(request);
  if (!guard.ok) return guardFailJson(guard);
  const avail = chatgptAvailability(getEnv());
  if (!avail.enabled) return Response.json({ error: avail.reason }, { status: 403, headers: noStore });
  const body = (await request.json().catch(() => ({}))) as { action?: string; model?: unknown };
  const client = getChatgpt();
  switch (body.action) {
    case "connect": {
      // 공식 규칙: 127.0.0.1 루프백(‘localhost’ 금지), 경로 고정, 포트만 바뀔 수 있음
      const port = new URL(request.url).port || "3000";
      const url = client.startAuthorization(`http://127.0.0.1:${port}${CALLBACK_PATH}`);
      return Response.json({ url }, { headers: noStore });
    }
    case "disconnect": {
      const r = await client.disconnect();
      log.info("chatgpt.disconnected", { revoked: r.revoked });
      return Response.json(r, { headers: noStore });
    }
    case "model":
      if (typeof body.model !== "string" || !body.model) return Response.json({ error: "모델을 고르세요." }, { status: 400, headers: noStore });
      client.setModel(body.model);
      return Response.json({ ok: true }, { headers: noStore });
    case "welcomed":
      client.markWelcomed();
      return Response.json({ ok: true }, { headers: noStore });
    default:
      return Response.json({ error: "요청 형식이 올바르지 않습니다." }, { status: 400, headers: noStore });
  }
}
