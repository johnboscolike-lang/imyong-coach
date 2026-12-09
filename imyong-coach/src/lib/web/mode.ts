/**
 * 웹판(Vercel, 휴대폰·브라우저) 여부 — 빌드할 때 NEXT_PUBLIC_APP_MODE=web (imyong-coach/vercel.json).
 * 웹판은 서버에 키·기록·AI 비용이 없음: 키는 이 브라우저(IndexedDB, 암호화)에, AI 요청은 브라우저에서 바로 AI 회사로.
 */
export const IS_WEB = process.env.NEXT_PUBLIC_APP_MODE === "web";
