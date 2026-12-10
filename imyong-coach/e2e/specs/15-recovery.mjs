// 분석 결과 복구: AI 분석 중 창이 닫혀도 서버가 끝까지 분석 → 다시 열면 기록에 저장 · 취소하면 멈춤
import { localRecords, selectVideo } from "../lib/app.mjs";

export const title = "창이 닫혀도 분석 결과 되찾기";

const pending = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("imyong-coach:pending-analysis") ?? "null"));
const job = (t, id) => fetch(`${t.base}/api/gemini/job?id=${id}`).then((r) => r.json());

export default async function run(t) {
  const { page, context, errors, visible } = await t.open();

  t.step("1. 평소처럼 끝나면 표시가 지워지고, 기록 번호 = 작업 번호");
  await page.goto(`${t.base}/`);
  await selectVideo(page, t.assets.video);
  await visible('button:has-text("AI 분석 시작")').click();
  await page.waitForURL("**/report");
  await page.waitForFunction(() => localStorage.getItem("imyong-coach:pending-analysis"), null, { timeout: 120000 });
  const first = await pending(page);
  t.ok(first.record.title === "test-40s.mp4" && /^[0-9a-f-]{36}$/.test(first.jobId), "pending marker written at the AI step");
  await page.waitForSelector("text=기록에 저장됨", { timeout: 180000 });
  t.ok((await pending(page)) === null, "marker cleared after completion");
  t.ok((await localRecords(page)).some((r) => r.id === first.jobId), "record id equals job id");
  await page.waitForTimeout(300);
  t.ok((await job(t, first.jobId)).status === "missing", "server forgot the delivered result");

  t.step("2. AI 분석 중에 창 닫기 → 다시 열면 진행 중 안내 → 끝나면 기록에 저장");
  await t.fake.mode("slow");
  await page.click('header >> role=link[name="새 분석"s]');
  await page.locator("#prompt-text").fill("창 닫기 테스트용 문제");
  await visible('button:has-text("AI 분석 시작")').click();
  await page.waitForURL("**/report");
  await page.waitForFunction(() => localStorage.getItem("imyong-coach:pending-analysis"), null, { timeout: 120000 });
  await visible("text=AI 분석 중에 창이 닫혀도 분석은 계속되고").waitFor();
  const second = await pending(page);
  await page.waitForTimeout(1500);
  await page.close({ runBeforeUnload: false });
  t.ok(true, "closed the tab during the AI step");

  const { page: p2, errors: errors2, visible: visible2 } = t.wrap(await context.newPage());
  await p2.goto(`${t.base}/history`);
  await visible2("text=창이 닫히기 전에 시작한 AI 분석이 아직 진행 중이에요").waitFor({ timeout: 40000 });
  t.ok((await job(t, second.jobId)).status === "running", "server kept analyzing after the tab closed");
  await visible2("text=창이 닫힌 동안 끝난 AI 분석 결과를 기록에 저장했어요").waitFor({ timeout: 60000 });
  t.ok((await localRecords(p2)).some((r) => r.id === second.jobId && r.promptText === "창 닫기 테스트용 문제" && !r.hasVideo), "recovered record saved (report only)");
  t.ok((await pending(p2)) === null, "marker cleared after recovery");
  await p2.locator("[role=status]").filter({ hasText: "결과를 기록에 저장했어요" }).screenshot({ path: t.shot("recovered.png") });
  // 알림의 버튼 (기록 화면의 '다음 연습 계획'에도 같은 이름의 버튼이 있음)
  await visible2('[role=status]:has-text("결과를 기록에 저장했어요") button:has-text("기록 열기")').click();
  await p2.waitForURL("**/report");
  await visible2("text=저장된 기록").first().waitFor();
  t.ok(true, "opened the recovered record");

  t.step("3. 취소하면 서버 분석도 멈춤");
  await p2.goto(`${t.base}/`);
  await selectVideo(p2, t.assets.video);
  await visible2('button:has-text("AI 분석 시작")').click();
  await p2.waitForURL("**/report");
  await p2.waitForFunction(() => localStorage.getItem("imyong-coach:pending-analysis"), null, { timeout: 120000 });
  const third = await pending(p2);
  await visible2('button:has-text("취소")').click();
  await visible2("text=분석을 취소했어요").waitFor();
  await p2.waitForTimeout(500);
  t.ok((await pending(p2)) === null && ["cancelled", "missing"].includes((await job(t, third.jobId)).status), "marker cleared and server job cancelled");

  t.step("4. 서버에 없는 작업(프로그램이 꺼졌던 경우) → 안내 후 정리");
  await t.fake.mode("ok");
  await p2.evaluate(() =>
    localStorage.setItem(
      "imyong-coach:pending-analysis",
      JSON.stringify({
        jobId: "00000000-0000-4000-8000-000000000000",
        startedAt: new Date().toISOString(),
        heartbeat: Date.now() - 60000,
        record: { mode: "demo", title: "x.mp4", promptText: "", durationSec: 40, timeLimits: { lessonMin: null, preparedMin: null, instantMin: null, note: "" } },
      }),
    ),
  );
  await p2.reload();
  await visible2("text=지난번 AI 분석은 끝나지 않았어요").waitFor({ timeout: 15000 });
  t.ok((await pending(p2)) === null, "stale marker cleared");

  t.ok(errors.length + errors2.length === 0, `no page errors ${JSON.stringify([...errors, ...errors2])}`);
}
