import fs from "node:fs";
import { Readable } from "node:stream";
import { connection } from "next/server";
import { inboxFile, state } from "@/lib/server/companion";
import { guardFailJson, guardRequest } from "@/lib/server/guard";

/** GET /api/companion/file?id=… — 휴대폰에서 받은 파일을 PC 화면으로 (localhost 전용) */
export async function GET(request: Request) {
  await connection();
  const guard = await guardRequest(request);
  if (!guard.ok) return guardFailJson(guard);
  const id = new URL(request.url).searchParams.get("id") ?? "";
  const item = state.inbox.find((i) => i.id === id);
  const file = inboxFile(id);
  if (!item || !file || !fs.existsSync(file)) return Response.json({ error: "파일을 찾지 못했어요." }, { status: 404 });
  return new Response(Readable.toWeb(fs.createReadStream(file)) as ReadableStream, {
    // 형식은 받을 때 허용 목록으로만 저장됨. 그래도 화면에 바로 그리지 않게(다운로드로만) 막음
    headers: {
      "Content-Type": item.mime,
      "Content-Length": String(item.size),
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox; default-src 'none'",
      "Content-Disposition": "attachment",
    },
  });
}
