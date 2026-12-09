import "server-only";

/**
 * OAuth 콜백 뒤에 보여 줄 작은 안내 페이지 (ChatGPT·OpenRouter 공용).
 * 로그인 창은 새 창(데스크톱 앱은 기본 브라우저)으로 열리므로, 끝나면 이 창을 닫고 앱으로 돌아가면 됩니다.
 * 앱 화면은 연결 상태를 몇 초마다 확인해 저절로 바뀝니다.
 */
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function callbackPage(ok: boolean, message: string): Response {
  const title = ok ? "연결됐어요" : "연결하지 못했어요";
  const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} — 임용 2차 AI 코치</title>
<style>body{font-family:Pretendard,system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;background:#f8fafc;color:#0f172a;word-break:keep-all}
main{max-width:26rem;padding:2rem;text-align:center;line-height:1.6}h1{font-size:1.4rem;margin:0 0 .5rem;color:${ok ? "#047857" : "#be123c"}}</style></head>
<body><main><h1>${title}</h1><p>${esc(message)}</p><p>이 창을 닫고 <b>임용 2차 AI 코치</b>로 돌아가세요. 앱 화면이 저절로 바뀌어요.</p></main>
<script>setTimeout(function(){try{window.close()}catch(e){}},${ok ? 1500 : 6000})</script></body></html>`;
  return new Response(html, { status: ok ? 200 : 400, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}
