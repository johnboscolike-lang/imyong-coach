// 학교·집 맞추기: AI 요청 사항·모범 예시의 폴더 동기화 · 전체 백업에 문제 보관함·설정 포함
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { analyze, importHistory, loadProblem, openAdvanced, selectVideo } from "../lib/app.mjs";

export const title = "요청 사항·모범 예시 동기화 · 전체 백업에 보관함 포함";

export default async function run(t) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "imyong-e2e-extras-"));
  const ctx = t.track(await t.chromium.launchPersistentContext(profile, { viewport: { width: 1440, height: 900 }, acceptDownloads: true }));
  await ctx.addInitScript(() => {
    window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle("drive", { create: true });
  });
  const { page, errors, visible } = t.wrap(ctx.pages()[0] || (await ctx.newPage()));
  const BASE = t.base127;
  const requestBox = () => visible('textarea[placeholder^="예) 예시 대사는 짧게"]');
  const readDrive = (name) =>
    page.evaluate(async (name) => {
      const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("drive", { create: true });
      try {
        return JSON.parse(await (await (await dir.getFileHandle(name)).getFile()).text());
      } catch {
        return null;
      }
    }, name);
  const clearBrowser = async () => {
    await page.goto(`${BASE}/api/gemini/config`);
    await page.evaluate(async () => {
      localStorage.clear();
      for (const n of ["imyong-coach", "imyong-coach-settings", "imyong-coach-problems"])
        await new Promise((r) => {
          const q = indexedDB.deleteDatabase(n);
          q.onsuccess = q.onerror = q.onblocked = r;
        });
    });
  };
  const syncCard = () => page.locator('section:has(h2:text("드라이브 폴더 동기화"))');

  try {
    t.step("1. 학교 PC: 요청 사항 쓰기 · 분석 후 모범 예시 저장 · 문제 보관");
    await page.goto(`${BASE}/`);
    await openAdvanced(page);
    await visible('summary:has-text("AI에게 추가로 요청할 점")').click();
    await requestBox().fill("학교에서 쓴 요청: 발문을 특히 자세히 봐 줘.");
    await page.fill("#prompt-text", "학교에서 보관한 문제");
    await page.setInputFiles('input[type=file][accept*="application/pdf"]', [t.assets.png]);
    await page.waitForFunction(() => document.querySelectorAll("section ul > li").length >= 1);
    await page.getByRole("button", { name: "이 문제 보관하기", exact: true }).filter({ visible: true }).click();
    await page.getByRole("button", { name: "보관하기", exact: true }).filter({ visible: true }).click();
    await visible("text=을(를) 저장했어요.").waitFor();
    await selectVideo(page, t.assets.video);
    await analyze(page, { waitSaved: true });
    await visible('[role=tab]:has-text("구간 피드백")').click();
    await visible('section:has(h2:text("구간별 피드백")) button[aria-pressed=false]:has-text("모범 예시로 저장")').first().click();
    await visible('button[aria-pressed=true]:has-text("모범 예시로 저장됨")').first().waitFor();

    t.step("2. 전체 백업 파일에 보관함·설정까지");
    await page.click('header >> role=link[name="기록"s]');
    const [download] = await Promise.all([page.waitForEvent("download"), visible('button:has-text("전체 백업")').click()]);
    const backupPath = t.tmp("full-backup.json");
    await download.saveAs(backupPath);
    const backup = JSON.parse(fs.readFileSync(backupPath, "utf8"));
    const hash = backup.problems?.[0]?.attachments?.[0]?.hash;
    t.ok(backup.records.length === 1 && backup.problems.length === 1 && backup.problemFiles?.[hash]?.data?.length > 100, "backup has records, the problem and its sheet file");
    t.ok(backup.settings.requests.demo.text.includes("학교에서 쓴 요청") && backup.settings.exemplars.demo.items.length === 1, "backup has request and exemplar");

    t.step("3. 폴더 연결 → 설정 파일도 저장");
    await syncCard().locator('button:has-text("폴더 연결하기")').click();
    await syncCard().locator("text=마지막 동기화").waitFor({ timeout: 15000 });
    const settingsFile = await readDrive("imyong-settings.json");
    t.ok(settingsFile?.settings?.requests?.demo?.text.includes("학교에서 쓴 요청") && settingsFile.settings.exemplars.demo.items.length === 1, "imyong-settings.json written to the folder");

    t.step("4. 집 PC 흉내: 저장소 비우고 같은 폴더 연결 → 요청 사항·모범 예시 받음");
    await clearBrowser();
    await page.goto(`${BASE}/history`);
    await syncCard().locator('button:has-text("폴더 연결하기")').click();
    await syncCard().locator("text=요청 사항·모범 예시").waitFor({ timeout: 15000 });
    await page.click('header >> role=link[name="새 분석"s]');
    await openAdvanced(page);
    await requestBox().waitFor();
    t.ok((await requestBox().inputValue()).includes("학교에서 쓴 요청"), "request text arrived");
    const manager = visible('details:has(summary:has-text("모범 피드백 예시"))');
    t.ok((await manager.locator("summary").innerText()).includes("1/3개"), "exemplar arrived");

    t.step("5. 집에서 요청을 고치면 폴더에도 (더 최근 것이 남음)");
    await requestBox().fill("집에서 고친 요청");
    await page.waitForTimeout(3500);
    const after = await readDrive("imyong-settings.json");
    t.ok(after.settings.requests.demo.text === "집에서 고친 요청" && after.settings.requests.demo.updatedAt > settingsFile.settings.requests.demo.updatedAt, "auto-sync wrote the newer request");

    t.step("6. 다른 PC에서 백업 파일만으로 옮기기 (폴더 없이)");
    await page.click('header >> role=link[name="기록"s]');
    await syncCard().locator('button:has-text("연결 끊기")').click().catch(() => {});
    await clearBrowser();
    await page.goto(`${BASE}/history`);
    await importHistory(page, backupPath);
    const notice = visible("[role=status]").filter({ hasText: "불러왔어요" });
    await notice.waitFor();
    const text = await notice.innerText();
    t.ok(text.includes("새 기록 1개") && text.includes("문제 보관함 1개") && text.includes("AI 요청 사항·모범 예시"), `import notice: ${text}`);
    await page.click('header >> role=link[name="새 분석"s]');
    await page.getByRole("button", { name: "보관함에서 불러오기 (1)", exact: true }).filter({ visible: true }).click();
    await loadProblem(page, "학교에서 보관한 문제");
    t.ok((await page.locator('section:has(h2:text("수업 조건 입력")) ul > li').count()) === 1, "problem sheet restored from the backup");
    await openAdvanced(page);
    t.ok((await requestBox().inputValue()).includes("학교에서 쓴 요청"), "request restored from the backup");

    t.ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  } finally {
    await ctx.close().catch(() => {});
    fs.rmSync(profile, { recursive: true, force: true });
  }
}
