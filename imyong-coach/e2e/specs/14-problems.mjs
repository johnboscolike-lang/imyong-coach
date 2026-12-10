// 문제 보관함: 보관 · 불러오기(첨부·시간 조건 복원) · 기록 연결 · 같은 문제 비교 · 지난 기록 묶기 · 기록 화면 필터 · 폴더 동기화
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { analyze, confirmAction, loadProblem, localRecords, selectVideo } from "../lib/app.mjs";

export const title = "문제 보관함 · 문제별 기록 · 폴더 동기화";

const P1 = "초등 3~4학년군 국어, 학습목표: 상황에 맞는 인사말을 할 수 있다.\n[조건] ① AAC를 활용할 것 ② 모둠 활동을 포함할 것";
const P2 = "초등 5~6학년군 수학, 학습목표: 분수의 덧셈을 할 수 있다. [조건] 구체물 조작 활동을 포함할 것";

export default async function run(t) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "imyong-e2e-problems-"));
  // 폴더 동기화(OPFS 핸들 다시 읽기) 때문에 일반 프로필 사용
  const ctx = t.track(await t.chromium.launchPersistentContext(profile, { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }));
  await ctx.addInitScript(() => {
    window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle("drive", { create: true });
  });
  const { page, errors, visible } = t.wrap(ctx.pages()[0] || (await ctx.newPage()));
  const BASE = t.base127;

  const problemsInDb = () =>
    page.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const q = indexedDB.open("imyong-coach-problems");
          q.onsuccess = () => {
            const tx = q.result.transaction(["problems", "files"]);
            const out = {};
            const g = tx.objectStore("problems").getAll();
            g.onsuccess = () => (out.problems = g.result);
            const k = tx.objectStore("files").getAllKeys();
            k.onsuccess = () => (out.fileKeys = k.result);
            tx.oncomplete = () => {
              q.result.close();
              resolve(out);
            };
          };
          q.onerror = reject;
        }),
    );
  const drive = (fn, arg) =>
    page.evaluate(
      async ({ fn, arg }) => {
        const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("drive", { create: true });
        const readJson = async (name) => JSON.parse(await (await (await dir.getFileHandle(name)).getFile()).text());
        const listFiles = async () => {
          const out = [];
          try {
            const sub = await dir.getDirectoryHandle("imyong-problem-files");
            for await (const [name, h] of sub.entries()) out.push({ name, size: (await h.getFile()).size });
          } catch {}
          return out;
        };
        const writeJson = async (name, obj) => {
          const w = await (await dir.getFileHandle(name, { create: true })).createWritable();
          await w.write(JSON.stringify(obj));
          await w.close();
        };
        if (fn === "index") return readJson("imyong-problems.json");
        if (fn === "files") return listFiles();
        if (fn === "writeIndex") return writeJson("imyong-problems.json", arg);
      },
      { fn, arg },
    );
  const saveButton = () => page.getByRole("button", { name: "이 문제 보관하기", exact: true }).filter({ visible: true });
  const submitSave = () => page.getByRole("button", { name: "보관하기", exact: true }).filter({ visible: true });
  const syncCard = () => page.locator('section:has(h2:text("드라이브 폴더 동기화"))');

  try {
    t.step("1. 문제 글·문제지 2장·시간 조건 입력 → 보관");
    await page.goto(`${BASE}/`);
    t.ok(await saveButton().isDisabled(), "save disabled while the problem is empty");
    await page.fill("#prompt-text", P1);
    await page.setInputFiles('input[type=file][accept*="application/pdf"]', [t.assets.png, t.assets.pdf]);
    await page.waitForFunction(() => document.querySelectorAll("section ul > li").length >= 2);
    await page.getByRole("spinbutton", { name: "수업실연 제한 시간" }).fill("15");
    await saveButton().click();
    const titleInput = page.getByRole("textbox", { name: "문제 이름" }).filter({ visible: true });
    t.ok((await titleInput.inputValue()).startsWith("초등 3~4학년군 국어"), `default title from first line: ${await titleInput.inputValue()}`);
    await titleInput.fill("국어 인사말 수업");
    await submitSave().click();
    await visible("text=보관함에 '국어 인사말 수업'을(를) 저장했어요.").waitFor();
    t.ok((await visible("text=아직 연습 기록 없음").count()) === 1, "bar shows the active problem (no practice yet)");
    let db = await problemsInDb();
    const p1 = db.problems[0];
    t.ok(db.problems.length === 1 && p1.attachments.length === 2 && p1.timeLimits.lessonMin === 15 && db.fileKeys.length === 2, "problem stored with 2 attachments + 15분");
    await page.locator('section:has(h2:text("수업 조건 입력"))').screenshot({ path: t.shot("problem-active.png") });

    t.step("2. 보관함 문제로 분석 → 기록에 연결");
    await selectVideo(page, t.assets.video);
    await analyze(page, { waitSaved: true });
    let recs = await localRecords(page);
    t.ok(recs.length === 1 && recs[0].problemId === p1.id, "record linked to the problem");
    await page.click('header >> role=link[name="새 분석"s]');
    await visible("text=연습 1회").first().waitFor();
    t.ok(true, "bar shows 연습 1회 with latest score");

    t.step("3. 새로고침(입력 초기화) → 보관함에서 불러오기");
    await page.reload();
    await page.getByRole("button", { name: "보관함에서 불러오기 (1)", exact: true }).filter({ visible: true }).click();
    const item = visible('li:has-text("국어 인사말 수업")');
    t.ok((await item.innerText()).includes("사진 1 · PDF 1 · 15분 · 연습 1회"), "list shows contents and practice count");
    await loadProblem(page, "국어 인사말 수업");
    t.ok((await page.inputValue("#prompt-text")) === P1, "prompt text restored");
    const tileNames = await page.locator('section:has(h2:text("수업 조건 입력")) ul > li p').allInnerTexts();
    t.ok(tileNames.length === 2 && tileNames[0].includes("capture-page2.png") && tileNames[1].includes("sheet.pdf"), `attachments restored in order: ${tileNames.join(", ")}`);
    t.ok((await page.getByRole("spinbutton", { name: "수업실연 제한 시간" }).inputValue()) === "15", "time limit restored");
    await visible("text=같은 문제로 연습한 기록을 찾아 골라 두었어요").waitFor();
    t.ok((await visible("select").last().inputValue()) === recs[0].id, "compare preselects this problem's record");

    t.step("4. 글을 크게 바꿔도 같은 문제로 비교 · 보관함에 반영");
    await page.fill("#prompt-text", "조건을 완전히 새로 적었습니다. 학생 B의 행동지원 계획을 포함하세요.");
    await visible("text=보관함에 저장된 내용과 달라졌어요").waitFor();
    t.ok((await visible("select").last().inputValue()) === recs[0].id, "compare still uses the problem link (not text similarity)");
    await page.getByRole("button", { name: "보관함에 반영", exact: true }).filter({ visible: true }).click();
    await visible("text=바뀐 내용을 보관함에 반영했어요.").waitFor();
    t.ok((await visible("text=보관함에 저장된 내용과 달라졌어요").count()) === 0, "differences cleared after saving");
    db = await problemsInDb();
    t.ok(db.problems[0].promptText.startsWith("조건을 완전히 새로") && db.problems[0].updatedAt > p1.updatedAt, "problem updated in storage");

    t.step("5. 연결 없이 분석한 기록 → 새 문제로 보관하며 묶기");
    await page.getByRole("button", { name: "연결 끊기", exact: true }).filter({ visible: true }).click();
    await page.fill("#prompt-text", P2);
    await selectVideo(page, t.assets.video); // 3번의 새로고침으로 영상 선택이 비었음
    await analyze(page, { waitSaved: true });
    recs = await localRecords(page);
    const unlinked = recs.find((r) => r.promptText === P2);
    t.ok(unlinked && !unlinked.problemId, "second record has no problem");
    await page.click('header >> role=link[name="새 분석"s]');
    await saveButton().click();
    await visible("text=같은 문제로 보이는 지난 기록 1개도 이 문제로 묶기").waitFor();
    await page.getByRole("textbox", { name: "문제 이름" }).filter({ visible: true }).fill("수학 분수 수업");
    await submitSave().click();
    await visible("text=지난 기록 1개도 이 문제로 묶었어요.").waitFor();
    db = await problemsInDb();
    const p2 = db.problems.find((p) => p.title === "수학 분수 수업");
    recs = await localRecords(page);
    t.ok(recs.find((r) => r.id === unlinked.id).problemId === p2.id, "past record linked to the new problem");

    t.step("6. 기록 화면: 문제별로 보기");
    await page.click('header >> role=link[name="기록"s]');
    await page.waitForSelector("text=기록 목록");
    const filter = visible('label:has-text("문제별로 보기") select');
    const options = await filter.locator("option").allInnerTexts();
    t.ok(options[0] === "모든 기록 (2)" && options.includes("국어 인사말 수업 (1)") && options.includes("수학 분수 수업 (1)"), `filter options: ${options.join(" / ")}`);
    t.ok((await visible("li >> text=· 문제: 국어 인사말 수업").count()) === 1, "record row shows its problem");
    await filter.selectOption({ label: "국어 인사말 수업 (1)" });
    await visible("text=회차는 고른 문제 안에서 다시 세요.").waitFor();
    t.ok((await page.locator('section:has(h2:text("기록 목록")) ol > li').count()) === 1, "list filtered to one record");
    await page.screenshot({ path: t.shot("history-filter.png") });

    t.step("7. 보관함: 이름 바꾸기 · 지우기");
    await page.click('header >> role=link[name="새 분석"s]');
    // 방금 보관한 문제가 연결된 상태라 목록은 '다른 문제'로 엶
    await page.getByRole("button", { name: "다른 문제", exact: true }).filter({ visible: true }).click();
    await page.getByRole("button", { name: "수학 분수 수업 이름 바꾸기", exact: true }).filter({ visible: true }).click();
    await page.getByRole("textbox", { name: "새 문제 이름" }).fill("수학 분수 수업 B");
    await page.getByRole("textbox", { name: "새 문제 이름" }).press("Enter");
    await visible('li:has-text("수학 분수 수업 B")').waitFor();
    await page.getByRole("button", { name: "수학 분수 수업 B 삭제", exact: true }).filter({ visible: true }).click();
    await confirmAction(page, "지우기");
    await visible("text=을(를) 보관함에서 지웠어요.").waitFor();
    db = await problemsInDb();
    t.ok(db.problems.length === 1 && db.fileKeys.length === 2, "deleted; shared attachments kept for the remaining problem");

    t.step("8. 폴더 연결 → 보관함도 폴더에 저장");
    await page.click('header >> role=link[name="기록"s]');
    await syncCard().locator('button:has-text("폴더 연결하기")').click();
    await syncCard().locator("text=마지막 동기화").waitFor({ timeout: 15000 });
    const index = await drive("index");
    t.ok(index.problems.length === 1 && index.problems[0].id === p1.id && index.deleted.some((d) => d.id === p2.id), "index: 1 problem + deletion of the other");
    const files = await drive("files");
    t.ok(files.length === 2 && files.every((f) => /^[0-9a-f]{64}\.(png|pdf)$/.test(f.name)), `attachment files by content hash: ${files.map((f) => f.name.slice(-8)).join(", ")}`);

    t.step("9. 빈 집 PC 흉내: 브라우저 저장소만 지우고 같은 폴더 연결");
    await page.goto(`${BASE}/api/gemini/config`);
    await page.evaluate(async () => {
      localStorage.clear();
      for (const n of ["imyong-coach", "imyong-coach-settings", "imyong-coach-problems"])
        await new Promise((r) => {
          const q = indexedDB.deleteDatabase(n);
          q.onsuccess = q.onerror = q.onblocked = r;
        });
    });
    await page.goto(`${BASE}/history`);
    await syncCard().locator('button:has-text("폴더 연결하기")').click();
    await syncCard().locator("text=보관함 문제 1개").waitFor({ timeout: 15000 });
    db = await problemsInDb();
    t.ok(db.problems.length === 1 && db.fileKeys.length === 2, "problem and both attachments pulled from the folder");
    await page.click('header >> role=link[name="새 분석"s]');
    await page.getByRole("button", { name: "보관함에서 불러오기 (1)", exact: true }).filter({ visible: true }).click();
    t.ok((await visible('li:has-text("국어 인사말 수업")').innerText()).includes("연습 1회"), "practice count follows (records synced too)");
    await loadProblem(page, "국어 인사말 수업");
    t.ok((await page.locator('section:has(h2:text("수업 조건 입력")) ul > li').count()) === 2, "attachments usable on the other computer");

    t.step("10. 문제지 파일이 아직 안 온 문제는 기다렸다가 가져옴 (목록에서 지우지 않음)");
    const idx = await drive("index");
    const ghost = { ...idx.problems[0], id: "from-school-1", title: "학교에서 보관한 문제", attachments: [{ ...idx.problems[0].attachments[0], hash: "a".repeat(64) }], updatedAt: new Date(Date.now() + 60000).toISOString() };
    await drive("writeIndex", { ...idx, problems: [...idx.problems, ghost] });
    await page.click('header >> role=link[name="기록"s]');
    await syncCard().locator('button:has-text("지금 동기화")').click();
    await syncCard().locator("text=문제지 파일을 기다리는 문제 1개").waitFor({ timeout: 15000 });
    t.ok((await problemsInDb()).problems.length === 1, "problem without its file not added yet");
    t.ok((await drive("index")).problems.some((p) => p.id === "from-school-1"), "waiting problem kept in the folder index");

    t.ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  } finally {
    await ctx.close().catch(() => {});
    fs.rmSync(profile, { recursive: true, force: true });
  }
}
