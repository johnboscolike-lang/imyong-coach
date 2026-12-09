/**
 * 웹판 OpenRouter 로그인 (공식 OAuth PKCE를 브라우저에서) — https://openrouter.ai/docs/guides/overview/auth/oauth
 * 키는 받은 즉시 이 브라우저의 암호화 저장소에만 저장하고 서버로 보내지 않습니다.
 */
import { saveWebKeys } from "@/lib/web/keys";

const PENDING = "imyong-coach:or-pkce";
const b64url = (buf: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export const OPENROUTER_CALLBACK = "/connect/openrouter";

export async function startWebOpenRouterLogin(): Promise<void> {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const state = b64url(crypto.getRandomValues(new Uint8Array(16)));
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  sessionStorage.setItem(PENDING, JSON.stringify({ verifier, state, at: Date.now() }));
  const q = new URLSearchParams({
    callback_url: `${location.origin}${OPENROUTER_CALLBACK}`,
    code_challenge: challenge,
    code_challenge_method: "S256",
    state,
  });
  location.href = `https://openrouter.ai/auth?${q.toString()}`;
}

/** 콜백 페이지에서: 성공하면 null, 실패하면 안내 */
export async function finishWebOpenRouterLogin(params: URLSearchParams, doFetch: typeof fetch = fetch): Promise<string | null> {
  const raw = sessionStorage.getItem(PENDING);
  sessionStorage.removeItem(PENDING);
  const p = raw ? (JSON.parse(raw) as { verifier: string; state: string; at: number }) : null;
  if (!p || p.state !== params.get("state") || Date.now() - p.at > 10 * 60_000) return "로그인 요청이 만료되었어요. 다시 'OpenRouter로 로그인'을 눌러 주세요.";
  const code = params.get("code");
  if (!code) return "OpenRouter 로그인을 취소했거나 인증 코드가 없어요.";
  const res = await doFetch("https://openrouter.ai/api/v1/auth/keys", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code, code_verifier: p.verifier, code_challenge_method: "S256" }),
  }).catch(() => null);
  const body = res ? ((await res.json().catch(() => ({}))) as { key?: string }) : {};
  if (!res?.ok || !body.key) return "OpenRouter 인증 코드를 키로 바꾸지 못했어요. 다시 시도해 주세요.";
  await saveWebKeys({ openrouter: body.key });
  return null;
}
