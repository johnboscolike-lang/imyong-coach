// 지난 피드백 반영 확인 · 저장 공간 정리
import { analyze, localRecords, printText, selectVideo, confirmAction } from "../lib/app.mjs";

export const title = "지난 피드백 반영 확인 · 영상 저장 공간 정리";

const PROMPT = "초등 3~4학년군 국어, 학습목표: 상황에 맞는 인사말을 할 수 있다. [조건] ① AAC를 활용할 것 ② 모둠 활동을 포함할 것";

export default async function run(t) {
  const { page, errors, visible } = await t.open({ deviceScaleFactor: 2 });

  t.step("1. 첫 연습 분석 (비교할 기록 없음)");
  await page.goto(`${t.base}/`);
  await page.locator("#prompt-text").fill(PROMPT);
  await visible("text=이 모드의 분석 기록이 생기면").waitFor({ timeout: 10000 });
  t.ok(true, "compare section explains no records yet");
  await selectVideo(page, t.assets.video);
  await analyze(page, { waitSaved: true });
  let log = await t.fake.log();
  t.ok(log.at(-1).followUpIds.length === 0 && !log.at(-1).hasFollowUpSchema, "request 1: no follow-up block/schema");
  t.ok((await visible('[role=tab]:has-text("지난 피드백")').count()) === 0, "no follow-up tab on first report");

  t.step("2. 같은 영상이 그대로면 자기 자신과는 비교하지 않음");
  await page.click('header >> role=link[name="새 분석"s]');
  await visible("text=이 모드의 분석 기록이 생기면").waitFor({ timeout: 10000 });
  t.ok(true, "own record excluded from options");
  t.ok((await visible('button:has-text("리포트 보기")').count()) === 1, "CTA still 리포트 보기 (no accidental re-analysis)");

  t.step("3. 새 영상으로 다시 연습 → 같은 문제 기록 자동 제안");
  await page.setInputFiles('input[type=file][accept^="video"]', t.assets.video);
  await page.waitForSelector("text=같은 문제로 연습한 기록을 찾아 골라 두었어요");
  const firstId = (await localRecords(page))[0].id;
  t.ok((await visible("select").last().inputValue()) === firstId, "select preselected with first record");
  await visible('summary:has-text("확인할 지난 피드백")').click();
  const nItems = await visible('details:has-text("확인할 지난 피드백") li').count();
  t.ok(nItems >= 3 && nItems <= 8, `preview lists ${nItems} points`);
  t.ok((await visible('li:has-text("지난 피드백 확인")').count()) === 1, "CTA checklist shows 지난 피드백 확인");
  await analyze(page, { waitSaved: true });
  log = await t.fake.log();
  t.ok(log.at(-1).followUpIds.length === nItems && log.at(-1).hasFollowUpSchema, `request 2: ${log.at(-1).followUpIds.join(",")} + followUp schema`);
  t.ok(JSON.stringify(log.at(-1).payload.systemInstruction).includes("지난 피드백 반영 확인"), "system instruction has follow-up rules");

  t.step("4. 리포트: 종합 탭 배너 → 지난 피드백 탭");
  const banner = visible('button:has-text("지난 피드백")').filter({ hasText: "자세히 보기" });
  t.ok((await banner.innerText()).includes(`지난 피드백 ${nItems}개 중 개선`), "overview banner with counts");
  await banner.click();
  await visible("text=지난 피드백 반영 확인").waitFor();
  t.ok((await visible("text=fake evidence p1").count()) === 1, "evidence shown");
  t.ok((await visible('button:has-text("00:05")').count()) >= 1, "timestamp button for item");
  t.ok((await visible("text=fake follow-up summary").count()) === 1, "summary shown");
  await page.locator('section:has(h2:text("지난 피드백 반영 확인"))').screenshot({ path: t.shot("followup-card.png") });

  t.step("5. 인쇄용 리포트에도 포함");
  const printed = await printText(page);
  t.ok(printed.includes("지난 피드백 반영 확인") && printed.includes("fake evidence p1"), "print layout includes follow-up");

  t.step("6. 지난 기록 열기");
  await visible('button:has-text("지난 기록 열기")').click();
  await visible("text=저장된 기록").first().waitFor({ timeout: 10000 });
  t.ok((await visible('[role=tab]:has-text("지난 피드백")').count()) === 0, "opened first record (no follow-up tab there)");

  t.step("7. 기록 화면: 반영 표시 + 저장 공간");
  await page.click('header >> role=link[name="기록"s]');
  await page.waitForSelector("text=기록 목록");
  await visible('li:has-text("지난 피드백 개선")').first().waitFor();
  const followRows = await visible('li:has-text("지난 피드백 개선")').allInnerTexts();
  t.ok(followRows.length === 1, `history row shows follow-up result (${JSON.stringify(followRows).slice(0, 300)})`);
  const storage = visible('section:has(h2:text("저장 공간"))');
  await storage.locator("text=분석용 영상 2개").waitFor();
  t.ok((await visible('li:has-text("영상 저장됨")').count()) === 2, "rows show stored video with size");

  t.step("8. 한 기록의 영상만 지우기");
  await visible('button[aria-label="1회 기록 영상만 지우기"]').click();
  await confirmAction(page, "영상 지우기");
  await page.waitForSelector("text=영상을 지웠어요");
  await storage.locator("text=분석용 영상 1개").waitFor();
  t.ok((await visible('li:has-text("영상 저장됨")').count()) === 1, "video removed for round 1, report kept");

  t.step("9. 최근 0개만 남기기로 일괄 정리");
  await storage.locator("select").selectOption("0");
  const btn = storage.locator('button:has-text("정리하기")');
  t.ok((await btn.innerText()).includes("영상 1개"), `button: ${await btn.innerText()}`);
  await btn.click();
  await confirmAction(page, "영상 지우기");
  await storage.locator('button:has-text("정리할 영상 없음")').waitFor();
  t.ok((await visible('li:has-text("영상 저장됨")').count()) === 0, "all videos cleaned");
  const videosLeft = await page.evaluate(
    () =>
      new Promise((res) => {
        const q = indexedDB.open("imyong-coach");
        q.onsuccess = () => {
          const g = q.result.transaction("videos").objectStore("videos").count();
          g.onsuccess = () => res(g.result);
        };
      }),
  );
  t.ok(videosLeft === 0, "IndexedDB videos store empty");

  t.step("10. 영상 지운 기록 열기 → 리포트·지난 피드백 그대로");
  await visible('button:has-text("열기")').first().click();
  await page.waitForURL("**/report");
  await visible('[role=tab]:has-text("지난 피드백")').waitFor();
  t.ok(true, "saved record without video still shows follow-up tab");

  t.ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
}
