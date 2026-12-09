import { connection } from "next/server";
import { chatgptAvailability, getChatgpt } from "@/lib/ai/engines";
import { getEnv } from "@/lib/server/env";
import { callbackPage } from "@/lib/server/callbackPage";
import { log } from "@/lib/server/log";

/**
 * GET /api/ai/chatgpt/callback — OpenAI 로그인에서 돌아오는 곳 (http://127.0.0.1:<port>/api/ai/chatgpt/callback)
 * OpenAI 페이지에서 넘어오는 이동이라 같은 출처 검사(guard) 대신 state(1회용·10분)로 요청을 확인합니다.
 * 끝나면 '연결됐어요 — 앱으로 돌아가세요' 페이지를 보여 줍니다(로그인은 새 창·기본 브라우저에서 열림).
 */
export async function GET(request: Request) {
  await connection();
  const url = new URL(request.url);
  if (!chatgptAvailability(getEnv()).enabled || url.hostname !== "127.0.0.1") {
    return new Response("Not found", { status: 404 });
  }
  let problem: string | null;
  try {
    problem = await getChatgpt().completeAuthorization(url.searchParams);
  } catch (err) {
    log.error("chatgpt.callback_failed", { err });
    problem = "ChatGPT 연결 중 오류가 났어요. 다시 시도해 주세요.";
  }
  log.info("chatgpt.callback", { ok: !problem });
  return callbackPage(!problem, problem ?? "ChatGPT 플랜을 연결했어요. 채점 엔진에서 '내 ChatGPT 플랜'을 고를 수 있어요.");
}
