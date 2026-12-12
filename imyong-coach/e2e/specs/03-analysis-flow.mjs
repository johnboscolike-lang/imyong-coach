// 첫 분석 흐름: 준비 중 화면 · 기다리며 자기 채점 · 다음 연습에서 집중할 점 · 인쇄 · 예전 모델 이름
import { importHistory, printText, selectVideo } from "../lib/app.mjs";

export const title = "분석 대기 화면 · 자기 채점 · 집중할 점 · 인쇄";

export default async function run(t) {
  const { page, errors, visible } = await t.open({ deviceScaleFactor: 2 });

  t.step("1. 입력 화면 문구");
  await page.goto(`${t.base}/`);
  await visible("text=다음 연습에서 집중할 점을 받아볼 수 있어요").waitFor();
  t.ok((await visible("text=수업 흐름(도입–전개–정리)을 점검합니다").count()) === 1, "demo mode card mentions 수업 흐름");
  t.ok((await visible("text=스터디 피드백 양식을 제공합니다").count()) === 1, "interview mode card mentions 스터디 양식");

  t.step("2. 첫 분석 중: 샘플 대신 준비 중 화면");
  await selectVideo(page, t.assets.video);
  await visible('button:has-text("AI 분석 시작")').click();
  await page.waitForURL("**/report");
  await visible("text=분석이 끝나면 여기에 리포트가 나타나요").waitFor();
  t.ok((await visible("text=샘플 데이터").count()) === 0, "no sample banner while running");
  t.ok((await visible('[role=tablist][aria-label="리포트 항목"]').count()) === 0, "no sample report tabs while running");
  t.ok((await visible('button:has-text("인쇄 · PDF")').count()) === 0, "print hidden while waiting");
  await page.screenshot({ path: t.shot("waiting.png") });
  await visible('button:has-text("기다리는 동안 자기 채점하기")').click();
  await visible('button:has-text("자기 채점 저장")').waitFor();
  t.ok(true, "self-score panel opens while waiting");
  await page.waitForSelector("text=AI 분석 완료", { timeout: 180000 });
  await visible('[role=tablist][aria-label="리포트 항목"]').waitFor();
  t.ok((await visible("[role=tab][aria-selected=true]").innerText()).startsWith("자기 채점"), "self-scored while waiting → lands on 자기 채점 (AI comparison)");
  await visible('[role=tab]:has-text("종합")').click();

  t.step("3. 다음 연습에서 집중할 점");
  const next = visible('section:has(h2:text("다음 연습에서 집중할 점"))');
  t.ok((await next.locator("ol > li").count()) === 3, "3 priorities in overview");
  const labels = await next.locator("ol > li span.text-indigo-700").allInnerTexts();
  t.ok(labels[0] === "반드시 보완", `critical scene first (${labels.join(" | ")})`);
  await next.screenshot({ path: t.shot("next-practice.png") });
  t.ok((await printText(page)).includes("다음 연습에서 집중할 점"), "print includes next-practice card");

  t.step("3-1. 좁은 화면: 리포트를 읽다 영상이 재생되면 작게 띄움 (v1.5)");
  const vp = page.viewportSize();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.scrollTo(0, 0));
  t.ok((await page.getByRole("region", { name: "작게 띄운 영상" }).count()) === 0, "no mini player before playing");
  // 헤드리스 Chromium은 H.264를 못 풀 수 있어 재생 시작 신호만 보냄
  await page.evaluate(() => document.querySelector("video[controls]")?.dispatchEvent(new Event("play")));
  await page.getByRole("region", { name: "작게 띄운 영상" }).waitFor({ timeout: 5000 });
  const mini = await page.getByRole("region", { name: "작게 띄운 영상" }).boundingBox();
  t.ok(mini && mini.width < 390 * 0.7 && mini.y + mini.height < 844, `mini player pinned in view (${JSON.stringify(mini)})`);
  await page.getByRole("button", { name: "작은 영상 닫기" }).click();
  await page.getByRole("region", { name: "작게 띄운 영상" }).waitFor({ state: "detached", timeout: 3000 });
  t.ok(true, "closing the mini player puts the video back");
  if (vp) await page.setViewportSize(vp);

  t.step("4. 예전 기록의 모델 이름 읽기 쉽게");
  await page.goto(`${t.base}/history`);
  await importHistory(page, t.assets.oldBackup);
  await page.waitForSelector("text=새 기록 3개");
  t.ok((await visible("text=Gemini 2.5 Pro").count()) >= 1, "gemini-2.5-pro shown as Gemini 2.5 Pro");

  t.ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
}
