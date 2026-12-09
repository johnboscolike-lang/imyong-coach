import "server-only";
import type { BetterAuthOptions } from "better-auth";
import { getDb } from "@/lib/server/db";
import { getEnv, type ServerEnv } from "@/lib/server/env";

/**
 * hosted 모드 로그인: better-auth (Google · 카카오 · 네이버 OAuth).
 * 콜백 주소(각 개발자 콘솔에 등록): {APP_URL}/api/auth/callback/{google|kakao|naver}
 * local 모드에서는 쓰지 않습니다(로그인 없이 이 컴퓨터 사용자 한 명).
 */

export type LoginProvider = "google" | "kakao" | "naver";

/** 설정된 로그인 제공자 (CLIENT_ID와 SECRET이 모두 있어야 켜짐) */
export function loginProviders(env: ServerEnv): LoginProvider[] {
  const list: LoginProvider[] = [];
  if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) list.push("google");
  if (env.KAKAO_CLIENT_ID && env.KAKAO_CLIENT_SECRET) list.push("kakao");
  if (env.NAVER_CLIENT_ID && env.NAVER_CLIENT_SECRET) list.push("naver");
  return list;
}

export function authOptions(env: ServerEnv, database: BetterAuthOptions["database"]): BetterAuthOptions {
  const socialProviders: BetterAuthOptions["socialProviders"] = {};
  if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) {
    socialProviders.google = { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET, prompt: "select_account" };
  }
  if (env.KAKAO_CLIENT_ID && env.KAKAO_CLIENT_SECRET) {
    // 카카오 이메일(account_email)은 동의항목 설정이 필요. 이메일이 없으면 가입이 거부되므로 README의 등록 절차 참고
    socialProviders.kakao = { clientId: env.KAKAO_CLIENT_ID, clientSecret: env.KAKAO_CLIENT_SECRET };
  }
  if (env.NAVER_CLIENT_ID && env.NAVER_CLIENT_SECRET) {
    socialProviders.naver = { clientId: env.NAVER_CLIENT_ID, clientSecret: env.NAVER_CLIENT_SECRET };
  }
  return {
    appName: "임용 2차 AI 코치",
    baseURL: env.APP_URL,
    secret: env.APP_SECRET,
    database,
    socialProviders,
    // 같은 이메일의 다른 제공자 로그인 연결: 이메일 확인을 보장하는 Google만 무조건 신뢰.
    // 카카오·네이버는 제공자가 '확인된 이메일'이라고 알려 줄 때만 better-auth가 연결함(계정 탈취 방지)
    account: { accountLinking: { enabled: true, trustedProviders: ["google"] } },
    session: { expiresIn: 60 * 60 * 24 * 30, updateAge: 60 * 60 * 24 },
    telemetry: { enabled: false },
  };
}

type Auth = Awaited<ReturnType<typeof createAuth>>;
const g = globalThis as unknown as { __imyongAuth?: Promise<Auth> };

async function createAuth() {
  const env = getEnv();
  const [{ betterAuth }, { getMigrations }] = await Promise.all([import("better-auth"), import("better-auth/db/migration")]);
  const options = authOptions(env, await getDb());
  // 첫 실행 때 사용자·세션 표를 만들고, 판이 바뀌어 새 열이 생기면 추가
  const { runMigrations } = await getMigrations(options);
  await runMigrations();
  return betterAuth(options);
}

export function getAuth(): Promise<Auth> {
  return (g.__imyongAuth ??= createAuth().catch((err) => {
    g.__imyongAuth = undefined;
    throw err;
  }));
}

export interface SessionUser {
  id: string;
  email: string | null;
  name: string | null;
}

export async function getSessionUser(headers: Headers): Promise<SessionUser | null> {
  const auth = await getAuth();
  const session = await auth.api.getSession({ headers });
  if (!session) return null;
  return { id: session.user.id, email: session.user.email ?? null, name: session.user.name ?? null };
}
