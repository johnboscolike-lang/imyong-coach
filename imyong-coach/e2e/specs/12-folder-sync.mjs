// 드라이브 폴더 동기화 (학교 PC ↔ 집 PC): 폴더는 브라우저 안 저장소(OPFS)로 흉내
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { importHistory, localRecords, confirmAction } from "../lib/app.mjs";

export const title = "드라이브 폴더 동기화 · 불러오기 합치기";

const iso = (minFromNow) => new Date(Date.now() + minFromNow * 60000).toISOString();

export default async function run(t) {
  const backup = JSON.parse(fs.readFileSync(t.assets.oldBackup, "utf8"));
  const [A, B, C] = backup.records.map((r) => r.id);
  const BASE = t.base127;

  // 일반 프로필(시크릿 아님): 시크릿 프로필에서는 OPFS 핸들을 IndexedDB에서 되읽을 때 탭이 닫히는 Chromium 동작이 있음
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "imyong-e2e-profile-"));
  const ctx = t.track(await t.chromium.launchPersistentContext(profile, { viewport: { width: 1440, height: 900 } }));
  await ctx.addInitScript(() => {
    let flags = {};
    try {
      flags = { unsupported: localStorage.getItem("__test_unsupported"), perm: localStorage.getItem("__test_perm") };
    } catch {}
    window.showDirectoryPicker = flags.unsupported ? undefined : async () => (await navigator.storage.getDirectory()).getDirectoryHandle("drive", { create: true });
    if (flags.perm) {
      const P = FileSystemHandle.prototype;
      P.queryPermission = async function () {
        return sessionStorage.getItem("__granted") ? "granted" : "prompt";
      };
      P.requestPermission = async function () {
        sessionStorage.setItem("__granted", "1");
        return "granted";
      };
    }
  });
  const { page, errors } = t.wrap(ctx.pages()[0] || (await ctx.newPage()));

  const readSync = () =>
    page.evaluate(async () => {
      const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("drive", { create: true });
      try {
        const text = await (await (await dir.getFileHandle("imyong-history-sync.json")).getFile()).text();
        try {
          return JSON.parse(text);
        } catch {
          return { raw: text };
        }
      } catch {
        return null;
      }
    });
  const writeSync = (content) =>
    page.evaluate(async (content) => {
      const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("drive", { create: true });
      const w = await (await dir.getFileHandle("imyong-history-sync.json", { create: true })).createWritable();
      await w.write(typeof content === "string" ? content : JSON.stringify(content));
      await w.close();
    }, content);
  const removeSync = () =>
    page.evaluate(async () => {
      const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("drive", { create: true });
      await dir.removeEntry("imyong-history-sync.json");
    });
  const card = () => page.locator('section:has(h2:text("드라이브 폴더 동기화"))');
  const importObj = async (obj, name) => {
    const file = t.tmp(name);
    fs.writeFileSync(file, JSON.stringify(obj));
    await importHistory(page, file);
  };
  const waitCard = (text) => card().locator(`text=${text}`).first().waitFor({ timeout: 15000 });

  try {
    t.step("1. 학교 PC: 연결 전");
    await page.goto(`${BASE}/history`);
    await waitCard("폴더 연결하기");
    t.ok((await page.locator('header >> role=button[name="폴더 동기화됨. 누르면 지금 동기화"s]').count()) === 0, "header badge hidden before connecting");

    t.step("2. 백업 불러오기 (3개)");
    await importObj(backup, "backup.json");
    await page.waitForSelector("text=새 기록 3개를 불러왔어요");

    t.step("3. 폴더 연결 → 첫 동기화");
    await card().locator('button:has-text("폴더 연결하기")').click();
    await waitCard("마지막 동기화");
    let f = await readSync();
    t.ok(f && f.records.length === 3 && Array.isArray(f.deleted) && f.deleted.length === 0, "sync file written with 3 records");
    t.ok(f.records.every((r) => r.hasVideo === false), "file records have hasVideo=false");
    await page.locator('header >> role=button[name="폴더 동기화됨. 누르면 지금 동기화"s]').waitFor();

    t.step("4. 같은 파일 다시 불러오기");
    await importObj(backup, "backup.json");
    await page.waitForSelector("text=새로 불러올 내용이 없어요");
    t.ok(true, "re-import: nothing new");

    t.step("5. 기록 삭제 → 자동 동기화");
    await page.click('[role=tab]:has-text("수업실연")');
    await page.click('button[aria-label="2회 기록 삭제"]');
    await confirmAction(page, "삭제");
    await page.waitForTimeout(3000);
    f = await readSync();
    t.ok(f.records.length === 2 && f.deleted.some((x) => x.id === B), "file: B removed, tombstone added");

    t.step("6. 집 PC에서 바뀐 것처럼 파일 수정 → 지금 동기화");
    const recA = f.records.find((r) => r.id === A);
    const recC = f.records.find((r) => r.id === C);
    const self = {
      mode: "demo",
      memo: "",
      savedAt: iso(1),
      scores: Object.fromEntries(Object.entries(recA.report.scores).map(([a, cs]) => [a, Object.fromEntries(Object.keys(cs).map((k) => [k, 3]))])),
    };
    f.records = f.records
      .filter((r) => r.id !== A)
      .concat([{ ...recA, title: "집에서 고친 기록", updatedAt: iso(1), selfScore: self }, { ...recC, id: "home-new-1", title: "집에서 한 분석", createdAt: iso(0) }]);
    f.deleted.push({ id: C, deletedAt: iso(1) });
    await writeSync(f);
    await card().locator('button:has-text("지금 동기화")').click();
    await waitCard("새 기록 1개, 바뀐 기록 1개, 지운 기록 1개 반영");
    let recs = await localRecords(page);
    t.ok(recs.length === 2 && recs.some((r) => r.id === "home-new-1") && !recs.some((r) => r.id === C), "local: D added, C removed");
    t.ok(recs.find((r) => r.id === A).title === "집에서 고친 기록" && recs.find((r) => r.id === A).selfScore, "local: A updated with self-score");

    t.step("7. 수동 불러오기로 갱신 + 지운 기록 되살리기");
    const recA2 = recs.find((r) => r.id === A);
    const recB = backup.records.find((r) => r.id === B);
    await importObj({ ...backup, records: [{ ...recA2, title: "파일로 고친 기록", updatedAt: iso(2) }, recB] }, "manual.json");
    await page.waitForSelector("text=새 기록 1개를 불러왔어요, 1개는 더 최근에 고친 내용");
    await page.waitForTimeout(3000);
    f = await readSync();
    t.ok(f.records.find((r) => r.id === A)?.title === "파일로 고친 기록", "auto-sync wrote updated A");
    t.ok(f.records.find((r) => r.id === B)?.updatedAt, "restored B in file with updatedAt (beats old tombstone)");
    t.ok(!f.deleted.some((x) => x.id === B), "file: superseded tombstone for B pruned");

    t.step("8. 새로고침 → 시작 시 자동 동기화");
    await page.reload();
    await page.locator('header >> role=button[name="폴더 동기화됨. 누르면 지금 동기화"s]').waitFor({ timeout: 15000 });
    t.ok(true, "badge after reload");

    t.step("9. 빈 집 PC 흉내: 브라우저 기록만 지우고(폴더는 그대로) 연결");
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
    await waitCard("폴더 연결하기");
    await page.waitForSelector("text=아직 저장된 기록이 없어요");
    await card().locator('button:has-text("폴더 연결하기")').click();
    await waitCard("새 기록 3개 반영");
    recs = await localRecords(page);
    t.ok(recs.length === 3 && [A, B, "home-new-1"].every((id) => recs.some((r) => r.id === id)) && !recs.some((r) => r.id === C), "pulled A, B, D; C stays deleted");

    t.step("10. 허용 필요 상태");
    await page.evaluate(() => localStorage.setItem("__test_perm", "1"));
    await page.reload();
    await page.locator('header >> role=button[name="폴더 동기화 허용하기"s]').waitFor({ timeout: 15000 });
    await waitCard("허용하고 동기화");
    await page.click('[role=tab]:has-text("심층면접")');
    await page.click('button[aria-label="1회 기록 삭제"]');
    await confirmAction(page, "삭제");
    await waitCard("아직 폴더에 저장하지 못한 변경이 있어요");
    await page.locator('header >> role=button[name="폴더 동기화 허용하기"s]').click();
    await page.locator('header >> role=button[name="폴더 동기화됨. 누르면 지금 동기화"s]').waitFor({ timeout: 15000 });
    f = await readSync();
    t.ok(!f.records.some((r) => r.id === "home-new-1") && f.deleted.some((x) => x.id === "home-new-1"), "after allowing: deletion synced");
    await page.evaluate(() => localStorage.removeItem("__test_perm"));

    t.step("11. 손상된 동기화 파일은 덮어쓰지 않음");
    await writeSync("{oops");
    await card().locator('button:has-text("지금 동기화")').click();
    await waitCard("파일을 읽지 못했어요");
    t.ok((await readSync()).raw === "{oops", "corrupt file left untouched");
    await removeSync();
    await card().locator('button:has-text("다시 시도")').click();
    await waitCard("이 컴퓨터 기록을 폴더에 저장");
    t.ok((await readSync()).records.length === 2, "file recreated from local after removal");

    t.step("12. 지원 안 하는 브라우저");
    await page.evaluate(() => localStorage.setItem("__test_unsupported", "1"));
    await page.reload();
    await waitCard("크롬이나 엣지");
    t.ok((await page.locator("header button, header a").filter({ hasText: /동기화/ }).count()) === 0, "no badge when unsupported");
    await page.evaluate(() => localStorage.removeItem("__test_unsupported"));

    t.ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  } finally {
    await ctx.close().catch(() => {});
    fs.rmSync(profile, { recursive: true, force: true });
  }
}
