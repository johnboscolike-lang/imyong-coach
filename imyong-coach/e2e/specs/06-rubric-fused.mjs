// 융합 채점표: 수업 흐름 점검 · 평가원 10분형 · 평가영역 보기 · 스터디 양식 · 예전 기록 호환
import { importHistory, printText, selectVideo, chooseCard } from "../lib/app.mjs";

export const title = "융합 채점표 · 수업 흐름 · 스터디 양식";

export default async function run(t) {
  const { page, errors, visible } = await t.open({ deviceScaleFactor: 2 });
  const tab = (name) => visible(`[role=tab]:has-text("${name}")`);
  const run = async () => {
    await visible('button:has-text("AI 분석 시작")').click();
    await page.waitForURL("**/report");
    await page.waitForSelector("text=분석 진행 중", { timeout: 30000 });
    await page.waitForSelector("text=AI 분석 완료", { timeout: 180000 });
  };

  t.step("1. 이전 형식 기록(새 기준 없음) 불러와 열기");
  await page.goto(`${t.base}/history`);
  await importHistory(page, t.assets.oldBackup);
  await page.waitForSelector("text=새 기록 3개를 불러왔어요");
  await page.click('[role=tab]:has-text("수업실연")');
  await visible('button:has-text("열기")').first().click();
  await page.waitForURL("**/report");
  await tab("채점표").waitFor();
  t.ok((await tab("수업 흐름").count()) === 0, "old record: no 수업 흐름 tab");
  await tab("채점표").click();
  t.ok((await visible("text=기록 없음").count()) >= 5, "old record: new criteria show 기록 없음");

  t.step("2. 수업실연 분석 → 수업 흐름 점검");
  await page.goto(`${t.base}/`);
  await selectVideo(page, t.assets.video);
  await run();
  let log = await t.fake.log();
  const demoSchema = log.at(-1).payload.generationConfig.responseJsonSchema;
  t.ok(Object.keys(demoSchema.properties.flowChecklist.properties).length === 22, "request schema has 22 flow items");
  t.ok(Object.keys(demoSchema.properties.scores.properties.operation.properties).length === 10, "operation area has 10 criteria");
  t.ok(JSON.stringify(log.at(-1).payload.systemInstruction).includes("수업 흐름 점검"), "system instruction mentions flow checklist");
  const tabs = await visible('[role=tablist][aria-label="리포트 항목"] [role=tab]').allInnerTexts();
  t.ok(tabs[1].startsWith("구간 피드백") && tabs.some((x) => x.startsWith("수업 흐름")), `tab order: ${tabs.join(" | ")}`);
  t.ok((await tab("수업 흐름").getAttribute("data-group")) === "more", "수업 흐름 sits in the '자세히' group");
  await visible('[role=tablist][aria-label="리포트 항목"]').screenshot({ path: t.shot("report-tabs.png") });
  await tab("수업 흐름").click();
  const flow = visible('section:has(h2:text("수업 흐름 점검"))');
  const head = await flow.locator("p").first().innerText();
  t.ok(/○ 했음 \d+ · △ 부분적으로 \d+ · × 빠짐 \d+/.test(head), `flow summary: ${head}`);
  t.ok((await flow.locator('text="전시학습 상기"').count()) === 1 && (await flow.locator('text="차시 예고"').count()) === 1, "flow items listed");
  await flow.screenshot({ path: t.shot("flow-checklist.png") });
  const printed = await printText(page);
  t.ok(printed.includes("수업 흐름 점검") && printed.includes("전시학습 상기"), "print includes flow checklist");

  t.step("3. 심층면접: 평가원 10분형 시간 프리셋");
  await page.click('header >> role=link[name="새 분석"s]');
  await chooseCard(page, /^심층면접/);
  await visible('button:has-text("평가원 10분형")').click();
  const prepared = await visible("input[type=number]").nth(0).inputValue();
  const instant = await visible("input[type=number]").nth(1).inputValue();
  t.ok(prepared === "4" && instant === "5", `preset sets 구상형 ${prepared}분 / 즉답형 ${instant}분`);

  t.step("4. 심층면접 분석 → 평가영역 보기 · 스터디 양식");
  await run();
  log = await t.fake.log();
  const ivSchema = log.at(-1).payload.generationConfig.responseJsonSchema;
  t.ok(["speed", "articulation"].every((k) => k in ivSchema.properties.scores.properties.delivery.properties), "delivery has speed/articulation");
  t.ok("noName" in ivSchema.properties.checklist.properties, "checklist has noName");
  const userText = log.at(-1).payload.contents[0].parts.map((p) => p.text || "").join("");
  t.ok(userText.includes("즉답형 답변 시간: 5분 (즉답형 문항 전체 합계)"), "time block sent with totals");
  const domain = visible('section:has(h2:text("평가영역별 보기"))');
  t.ok((await domain.locator("text=인지적 영역").count()) === 1 && (await domain.locator("text=정의적 영역").count()) === 1, "overview: cognitive/affective domains");
  await tab("스터디 양식").click();
  const form = visible('section:has(h2:text("스터디 양식"))');
  t.ok((await form.locator("[aria-current=true]").count()) === 5, "one level marked for each of 5 rows");
  t.ok((await form.locator("text=종합적인 의견").count()) === 1, "종합적인 의견 section");
  await form.screenshot({ path: t.shot("study-form.png") });
  await tab("자기점검표").click();
  t.ok((await page.locator('section:has(h2:text("자기점검표")) >> text=자신의 이름 등 신분을 말하지 않기').count()) === 1, "checklist includes noName item");
  await tab("자기 채점").click();
  t.ok((await visible("text=말 속도").count()) >= 1, "self-scoring form includes new criteria");

  t.ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
}
