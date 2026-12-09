// 채점 엔진: 2단계 분석(Gemini 인식 → OpenAI 형식 채점) · 결제 주체 표시 · ChatGPT 연결 카드
import { selectVideo, chooseCard } from "../lib/app.mjs";

export const title = "채점 엔진 · 2단계 분석 · 비용 주체 표시";

export default async function run(t) {
  const { page, errors, visible } = await t.open();

  t.step("1. 엔진 목록과 ChatGPT 연결 카드");
  await page.goto(`${t.base}/`);
  await visible("text=채점 엔진").first().waitFor();
  t.ok((await page.getByRole("radiogroup", { name: "채점 엔진 선택" }).getByRole("radio", { name: "OpenAI", disabled: false }).count()) === 1, "OpenAI engine selectable when key+model set");
  t.ok((await visible('button:has-text("ChatGPT로 계속하기")').count()) === 1, "ChatGPT connect button shown (local mode)");
  t.ok((await visible("text=이번 분석 비용: 내 Gemini API 키 요금").count()) === 1, "payer shown for default engine");

  t.step("2. OpenAI로 2단계 분석 → 리포트·발화 기록·비용 주체");
  await chooseCard(page, "OpenAI");
  await visible("text=영상 인식은 Gemini, 채점은 이 엔진").first().waitFor();
  t.ok((await visible("text=내 OpenAI API 키 요금").count()) === 1, "payer line updates for OpenAI");
  await selectVideo(page, t.assets.video);
  await visible('button:has-text("AI 분석 시작")').click();
  await page.waitForURL("**/report");
  await page.waitForSelector("text=AI 분석 완료", { timeout: 180000 });
  t.ok((await visible("text=2단계(영상 인식").count()) === 1, "two-stage noted in completion card");
  t.ok((await visible("text=비용: 채점: 내 OpenAI API 키 요금 + 영상 인식: 내 Gemini 키").count()) === 1, "payer shown on completion (judge + perception)");
  const log = await t.fake.log();
  const perception = log.filter((x) => x.kind === "perception").length;
  const responses = log.filter((x) => x.kind === "responses");
  t.ok(perception === 1 && responses.length === 1, `one perception + one judge call (${perception}/${responses.length})`);
  const body = responses[0].payload;
  t.ok(responses[0].auth === "Bearer fake-openai-key" && body.model === "gpt-fake" && body.store === false && body.stream === true, "judge request shape");
  t.ok(String(body.input[0].content[0].text).includes("[발화 기록]") && String(body.instructions).includes("[2단계 채점"), "judge got transcript + two-stage instructions");

  t.step("3. ChatGPT 플랜 한도 오류 → 사용량 관리 + Gemini로 다시 분석 (자동 전환 없음)");
  await t.fake.mode("plan-limit");
  await visible('button:has-text("다시 분석")').click();
  await visible("text=사용 한도").waitFor({ timeout: 120000 });
  t.ok((await visible('a:has-text("ChatGPT 사용량 관리")').count()) === 1, "manage-usage link is the primary action");
  const streamed = (await t.fake.log()).filter((x) => x.payload?.contents && !x.kind).length;
  await t.fake.mode("ok");
  await visible('button:has-text("Gemini로 다시 분석")').click();
  await page.waitForSelector("text=AI 분석 완료", { timeout: 180000 });
  t.ok((await visible("text=2단계(영상 인식").count()) === 0, "re-ran with Gemini directly");
  const streamedAfter = (await t.fake.log()).filter((x) => x.payload?.contents && !x.kind).length;
  t.ok(streamedAfter === streamed + 1, "Gemini direct analysis only after the user chose it (no silent fallback)");
  t.ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
}
