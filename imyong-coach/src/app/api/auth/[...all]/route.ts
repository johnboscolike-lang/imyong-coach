import { getEnv } from "@/lib/server/env";

/** hosted 모드 로그인 (better-auth: /api/auth/sign-in/social, /api/auth/callback/{google|kakao|naver}, /api/auth/sign-out …) */
async function handle(request: Request): Promise<Response> {
  if (!getEnv().hosted) return new Response("Not found", { status: 404 });
  const { getAuth } = await import("@/lib/server/auth");
  return (await getAuth()).handler(request);
}

export { handle as GET, handle as POST };
