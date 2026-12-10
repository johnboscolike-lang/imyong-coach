// 다음 연습 계획: 기록 화면 카드(집중할 기준·지난 피드백·다시 연습·체크리스트) · 계획에서 바로 다시 연습 · 입력 화면 한 줄 요약
import fs from "node:fs";
import { historyFile, importHistory } from "../lib/app.mjs";
import { importApp } from "../lib/load-ts.mjs";

export const title = "다음 연습 계획";

async function makeHistory() {
  const { SAMPLE_REPORTS } = await importApp("src/lib/mock/sampleReport.ts");
  const { segmentTarget } = await importApp("src/lib/practice/targets.ts");
  const { getRubric } = await importApp("src/lib/rubrics/index.ts");
  const day = 24 * 3600e3;
  const now = Date.now();
  const records = [3, 2, 1].map((daysAgo, k) => {
    const report = structuredClone(SAMPLE_REPORTS.demo);
    report.scores.operation.questioning.score = [2, 2, 1][k];
    report.scores.operation.feedback.score = 4;
    report.segments[0] = { ...report.segments[0], sentiment: "critical", criterion: "operation.questioning", title: `닫힌 발문 장면 ${k + 1}`, suggestion: `열린 발문으로 바꾸고 3초 기다리기 (${k + 1}회)` };
    const createdAt = new Date(now - daysAgo * day).toISOString();
    return { id: `plan-${k}`, version: 1, createdAt, updatedAt: createdAt, mode: "demo", title: `수업실연 ${k + 1}`, promptText: "인사말 수업", durationSec: 600, report, meta: null, hasVideo: false };
  });
  const last = records[2];
  last.report.followUp = {
    base: { recordId: "plan-1", createdAt: records[1].createdAt, overall: 60 },
    summary: "",
    items: [
      { id: "p1", source: "반드시 보완", point: "닫힌 발문을 줄이고 기다리기", status: "not_yet", evidence: "", at: "" },
      { id: "p2", source: "개선 권장", point: "칭찬을 구체적으로", status: "improved", evidence: "", at: "" },
    ],
  };
  const other = segmentTarget(last.report.segments[1], getRubric("demo"));
  last.practice = [{ id: "att-1", targetKey: other.key, targetLabel: "두 번째 장면", createdAt: new Date(now - 3600e3).toISOString(), verdict: "partly", score: 3, summary: "", nextTry: "", model: "gemini-4-hydrogen" }];
  return historyFile(records);
}

export default async function run(t) {
  const file = t.tmp("plan-history.json");
  fs.writeFileSync(file, JSON.stringify(await makeHistory()));
  const { page, errors, visible } = await t.open({ deviceScaleFactor: 2 });
  const card = () => visible('section:has(h2:text("다음 연습 계획"))');

  t.step("1. 기록 불러오기 → 다음 연습 계획 카드");
  await page.goto(`${t.base}/history`);
  await importHistory(page, file);
  await visible("text=새 기록 3개").waitFor();
  await card().waitFor();
  const focus = card().locator('section[aria-label="집중할 기준"] ol > li');
  const first = await focus.first().innerText();
  t.ok(first.includes("발문") && first.includes("계속 낮음") && first.includes("장면 지적 3회"), "focus #1: 발문, persistent weak, flagged 3×");
  t.ok(first.includes("열린 발문으로 바꾸고 3초 기다리기 (3회)"), "latest tip shown");
  t.ok((await card().locator('section[aria-label="아직 고쳐지지 않은 지난 피드백"]').innerText()).includes("닫힌 발문을 줄이고 기다리기"), "unresolved follow-up listed (not the improved one)");
  t.ok((await card().locator('section[aria-label="다시 연습이 더 필요한 장면"]').innerText()).includes("두 번째 장면"), "scene needing more practice listed");
  t.ok((await card().innerText()).includes("이번 주 분석") , "week stats shown");
  await card().screenshot({ path: t.shot("plan-card.png") });

  t.step("2. 체크리스트: 체크하면 새로고침해도 남음");
  const boxes = card().locator('section[aria-label="이번 주 체크리스트"] input[type=checkbox]');
  const n = await boxes.count();
  t.ok(n >= 3, `${n} checklist items`);
  await boxes.first().check();
  await visible(`text=1/${n} 완료`).waitFor();
  await page.reload();
  await card().waitFor();
  t.ok(await card().locator('section[aria-label="이번 주 체크리스트"] input[type=checkbox]').first().isChecked(), "check kept after reload");

  t.step("3. 계획에서 바로 장면 다시 연습 → 그 기록으로");
  await focus.first().locator('button:has-text("이 장면 다시 연습")').click();
  await page.waitForURL("**/practice");
  await visible('h2:has-text("닫힌 발문 장면 3")').waitFor();
  t.ok(true, "practice page opened with the latest flagged scene");
  await visible('a:has-text("리포트로 돌아가기")').click();
  await page.waitForURL("**/report");
  await visible("text=저장된 기록").first().waitFor();
  t.ok((await visible("text=수업실연 3").count()) >= 1, "report shows that record");

  t.step("4. 입력 화면 한 줄 요약");
  await page.click('header >> role=link[name="새 분석"s]');
  const banner = visible('div:has(> a:has-text("다음 연습 계획 보기"))');
  await banner.waitFor();
  t.ok((await banner.innerText()).includes("이번 연습에서 집중할 점") && (await banner.innerText()).includes("발문"), "banner lists focus criteria");
  await banner.locator('a:has-text("다음 연습 계획 보기")').click();
  await page.waitForURL("**/history");
  await card().waitFor();
  t.ok(true, "banner links to the plan");

  t.ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
}
