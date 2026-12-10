// 자세한 구간 피드백 · 대체 발문(수준별·촉진 단계) · 예전 기록 호환
import { importHistory, printText, selectVideo, chooseCard } from "../lib/app.mjs";

export const title = "자세한 구간 피드백 · 대체 발문";

export default async function run(t) {
  const { page, errors, visible } = await t.open({ deviceScaleFactor: 2 });
  const tab = (name) => visible(`[role=tab]:has-text("${name}")`);

  t.step("1. 수업실연 분석 → 자세한 구간 피드백");
  await page.goto(`${t.base}/`);
  await selectVideo(page, t.assets.video);
  await visible('button:has-text("AI 분석 시작")').click();
  await page.waitForURL("**/report");
  await page.waitForSelector("text=AI 분석 완료", { timeout: 180000 });
  await tab("구간 피드백").click();
  const segCard = visible('section:has(h2:text("구간별 피드백"))');
  const total = await segCard.locator("ol > li").count();
  t.ok(total === 7, "7 segments listed");
  t.ok((await segCard.locator("text=그대로 해 보기").count()) === 7, "every segment has a script example");
  t.ok((await segCard.locator("text=수업 운영 능력 · 평가 · 정리").count()) === 1, "criterion label shown");
  await segCard.locator('button:has-text("반드시 보완")').click();
  t.ok((await segCard.locator("ol > li").count()) === 2, "filter: 반드시 보완 → 2");
  await segCard.locator('button:has-text("반드시 보완")').click();
  await segCard.locator('button:has-text("정리")').first().click();
  t.ok((await segCard.locator("ol > li").count()) === 1, "filter: 정리 stage → 1");
  await segCard.locator('button:has-text("전체")').click();
  await segCard.locator('button:has-text("정리")').first().click();
  t.ok((await segCard.locator("ol > li").count()) === total, "filters reset");

  t.step("2. 대체 발문: 수준별 발문 · 촉진 단계");
  await tab("대체 발문").click();
  const altCard = visible('section:has(h2:text("만능틀 탈피 제안"))');
  t.ok((await altCard.locator("text=학생 수준별 발문").count()) === 3, "level variants section on each alternative");
  t.ok((await altCard.locator("text=학생이 반응하지 않으면").count()) === 3, "prompting steps (ifStuck) shown");
  t.ok((await altCard.locator("text=상황:").count()) === 3, "context shown");
  await altCard.locator("ul > li").first().screenshot({ path: t.shot("alternative.png") });
  const printed = await printText(page);
  t.ok(printed.includes("그대로 해 보기") && printed.includes("학생 수준별 발문"), "print includes details");

  t.step("3. 심층면접: 부분별 답변 · 꼬리 질문");
  await page.click('header >> role=link[name="새 분석"s]');
  await chooseCard(page, /^심층면접/);
  await visible('button:has-text("AI 분석 시작")').click();
  await page.waitForSelector("text=분석 진행 중", { timeout: 30000 });
  await page.waitForSelector("text=AI 분석 완료", { timeout: 180000 });
  await tab("대체 답변").click();
  const ivAlt = visible('section:has(h2:text("만능틀 탈피 제안"))');
  t.ok((await ivAlt.locator("text=부분별로 나눠 보기").count()) === 3 && (await ivAlt.locator("text=꼬리 질문이 이어지면").count()) === 3, "interview variants + follow-up question tip");
  await tab("구간 피드백").click();
  t.ok((await visible('section:has(h2:text("구간별 피드백")) button:has-text("구상형 1")').count()) === 1, "interview stage filter by question");

  t.step("4. 예전 기록(자세한 항목 없음)도 정상");
  await page.goto(`${t.base}/history`);
  await importHistory(page, t.assets.oldBackup);
  await page.waitForSelector("text=새 기록 3개");
  await page.click('[role=tab]:has-text("수업실연")');
  await visible('button:has-text("열기")').last().click();
  await page.waitForURL("**/report");
  await tab("구간 피드백").click();
  const oldSeg = visible('section:has(h2:text("구간별 피드백"))');
  t.ok((await oldSeg.locator("ol > li").count()) > 0 && (await oldSeg.locator("text=그대로 해 보기").count()) === 0, "old record segments render without detail blocks");
  await tab("대체 발문").click();
  t.ok((await visible("text=학생 수준별 발문").count()) === 0, "old record alternatives render without variants");

  t.ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
}
