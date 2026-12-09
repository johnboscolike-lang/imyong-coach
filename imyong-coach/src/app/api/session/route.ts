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
  if (!env.hosted) return Response.json({ mode: "local" }, { headers: noStore });
  const { getSessionUser, loginProviders } = await import("@/lib/server/auth");
  const user = await getSessionUser(request.headers).catch((err) => {
    log.error("auth.session_failed", { err });
    return null;
  });
  return Response.json({ mode: "hosted", user, providers: loginProviders(env) }, { headers: noStore });
}
