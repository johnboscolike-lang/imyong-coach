/** 브라우저: 배포 모드·로그인 상태 (/api/session을 한 번만 읽어 여러 화면이 같이 씀) */

export type LoginProvider = "google" | "kakao" | "naver";

export type SessionInfo =
  | { mode: "local" }
  | { mode: "hosted"; user: { id: string; email: string | null; name: string | null } | null; providers: LoginProvider[] };

let cached: Promise<SessionInfo> | null = null;

export function loadSession(): Promise<SessionInfo> {
  cached ??= fetch("/api/session", { cache: "no-store" })
    .then((r) => (r.ok ? (r.json() as Promise<SessionInfo>) : ({ mode: "local" } as SessionInfo)))
    .catch(() => ({ mode: "local" }) as SessionInfo);
  return cached;
}

export const PROVIDER_LABEL: Record<LoginProvider, string> = { google: "Google", kakao: "카카오", naver: "네이버" };

/** better-auth 소셜 로그인 시작 → 제공자 로그인 화면으로 이동 */
export async function signIn(provider: LoginProvider): Promise<void> {
  const res = await fetch("/api/auth/sign-in/social", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ provider, callbackURL: window.location.pathname || "/" }),
  });
  const body = (await res.json().catch(() => null)) as { url?: string } | null;
  if (!res.ok || !body?.url) throw new Error("로그인을 시작하지 못했어요. 잠시 뒤 다시 시도하세요.");
  window.location.href = body.url;
}

export async function signOut(): Promise<void> {
  await fetch("/api/auth/sign-out", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).catch(() => undefined);
  window.location.reload();
}
