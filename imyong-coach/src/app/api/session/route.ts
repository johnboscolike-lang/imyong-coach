import { createHash } from "node:crypto";
import { connection } from "next/server";
import { getEnv } from "@/lib/server/env";
import { log } from "@/lib/server/log";

/**
 * GET /api/session — 화면이 로그인 화면을 보여 줄지 정하는 정보 (로그인 없이 호출 가능)
 *  local  → { mode: "local" }
 *  hosted → { mode: "hosted", user: {id,email,name} | null, providers: ["google","kakao","naver"] }
 */
export async function GET(request: Request) {
  await connection();
  const noStore = { "Cache-Control": "no-store" };
  let env;
  try {
    env = getEnv();
  } catch (err) {
    log.error("config.invalid", { err });
    return Response.json({ error: "서버 설정이 올바르지 않습니다." }, { status: 500, headers: noStore });
  }
  if (!env.hosted) {
    // 데스크톱 앱: 이 서버가 앱이 띄운 서버인지 확인용 (실행마다 새 값의 해시 — 값 자체는 보내지 않음)
    const token = process.env.IMYONG_LAUNCH_TOKEN;
    const launch = token ? createHash("sha256").update(token).digest("hex") : undefined;
    return Response.json({ mode: "local", ...(launch ? { launch } : {}) }, { headers: noStore });
  }
  const { getSessionUser, loginProviders } = await import("@/lib/server/auth");
  const user = await getSessionUser(request.headers).catch((err) => {
    log.error("auth.session_failed", { err });
    return null;
  });
  return Response.json({ mode: "hosted", user, providers: loginProviders(env) }, { headers: noStore });
}
