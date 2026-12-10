// 피드백 품질: 모범 피드백 예시(리포트에서 고르기 → 다음 분석 지시문에 포함) · 점수 안정화(두 번 채점 평균)
import { analyze, localRecords, openAdvanced, selectVideo } from "../lib/app.mjs";

export const title = "모범 피드백 예시 · 점수 안정화";

const userTextOf = (entry) => entry.payload.contents[0].parts.map((p) => p.text || "").join("");

export default async function run(t) {
  const { page, errors, visible } = await t.open({ deviceScaleFactor: 2 });
  const tab = (name) => visible(`[role=tab]:has-text("${name}")`);

  t.step("1. 첫 분석 → 리포트에서 모범 예시 고르기");
  await page.goto(`${t.base}/`);
  await selectVideo(page, t.assets.video);
  await analyze(page, { waitSaved: true });
  let log = await t.fake.log();
  t.ok(!userTextOf(log.at(-1)).includes("선생님이 고른 좋은 피드백 예시"), "no exemplar block before any pick");
  await tab("구간 피드백").click();
  // 아직 저장하지 않은 버튼만 ('저장됨'도 '저장'을 포함하므로 aria-pressed로 구분)
  const unsaved = (section) => visible(`section:has(h2:text("${section}")) button[aria-pressed=false]:has-text("모범 예시로 저장")`);
  await unsaved("구간별 피드백").first().click();
  await visible('button[aria-pressed=true]:has-text("모범 예시로 저장됨")').first().waitFor();
  await tab("대체 발문").click();
  await unsaved("만능틀 탈피 제안").first().click();
  await tab("구간 피드백").click();
  await unsaved("구간별 피드백").first().click();
  await unsaved("구간별 피드백").first().click();
  await visible("text=3개까지예요").waitFor();
  t.ok(true, "4th pick blocked with a message (max 3)");

  t.step("2. 입력 화면에서 확인 · 점수 안정화 켜기 → 두 번 채점");
  await page.click('header >> role=link[name="새 분석"s]');
  await openAdvanced(page);
  const toggleText = await visible('button[aria-controls="advanced-settings"]').innerText();
  t.ok(toggleText.includes("모범 예시 3개"), `chip shows exemplars: ${toggleText.replace(/\n/g, " ")}`);
  const manager = visible('details:has(summary:has-text("모범 피드백 예시"))');
  t.ok((await manager.locator("summary").innerText()).includes("3/3개"), "manager shows 3/3");
  t.ok((await manager.locator("li").count()) === 3 && (await manager.locator('input[type=checkbox]').isChecked()), "3 items listed, used for next analysis");
  t.ok((await visible("div.sticky button").last().innerText()).includes("리포트 보기"), "picking exemplars does not force a re-analysis");
  await visible('label:has-text("점수 안정화") input[type=checkbox]').check();
  t.ok((await visible("div.sticky button").last().innerText()).includes("AI 분석 시작"), "turning stabilization on enables re-analysis");
  const before = (await t.fake.log()).length;
  await analyze(page, { waitSaved: true });
  log = await t.fake.log();
  const runs = log.slice(before);
  t.ok(runs.length === 2, `two generate calls (${runs.length})`);
  t.ok(runs.every((r) => userTextOf(r).includes("[선생님이 고른 좋은 피드백 예시") && userTextOf(r).includes("예시 3")), "both calls carry the 3 exemplars");
  const card = await page.locator("text=AI 분석 완료").locator("xpath=../..").innerText();
  t.ok(card.includes("2회 채점 평균"), "completion card says 2 runs averaged");

  t.step("3. 리포트: 평균 점수 · 갈린 기준 · 각 채점 점수");
  await tab("종합").click();
  const note = visible('div:has(> p:has-text("점수 안정화: 같은 영상을 2번 채점한 평균이에요"))');
  await note.waitFor();
  t.ok(true, "overview note shown");
  await tab("채점표").click();
  t.ok((await visible("text=/2회 채점: \\d · \\d/").count()) >= 10, "rubric rows show each run's score");
  // 저장소는 id 순서라 만든 시각으로 정렬해 가장 최근 기록
  const rec = (await localRecords(page)).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).at(-1);
  const cells = Object.values(rec.report.scores).flatMap((a) => Object.values(a));
  t.ok(cells.every((c) => c.runs?.length === 2) && cells.some((c) => !Number.isInteger(c.score)), "stored scores averaged (some half points) with runs");
  t.ok(rec.report.consistency?.runs === 2 && Array.isArray(rec.report.consistency.spread), "consistency saved on the record");
  t.ok(rec.meta.runs === 2, "meta.runs saved");
  await page.locator("#report-panel").screenshot({ path: t.shot("rubric-runs.png") });

  t.step("4. 기록 화면의 변화표도 반 점 표시");
  await page.click('header >> role=link[name="기록"s]');
  await visible('section:has(h2:text("세부 기준별 변화"))').waitFor();
  t.ok((await visible('section:has(h2:text("세부 기준별 변화")) tbody button:text-matches("\\\\d\\\\.5")').count()) >= 1, "trend table shows .5 cells");

  t.step("5. 예시 끄기 → 다음 분석에는 빠짐");
  await page.click('header >> role=link[name="새 분석"s]');
  await openAdvanced(page);
  await visible('details:has(summary:has-text("모범 피드백 예시")) input[type=checkbox]').uncheck();
  await visible('label:has-text("점수 안정화") input[type=checkbox]').uncheck();
  await page.fill("#prompt-text", "예시 끄기 확인");
  const before2 = (await t.fake.log()).length;
  await analyze(page);
  log = await t.fake.log();
  t.ok(log.length - before2 === 1 && !userTextOf(log.at(-1)).includes("선생님이 고른 좋은 피드백 예시"), "one call, no exemplar block");

  t.ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
}
