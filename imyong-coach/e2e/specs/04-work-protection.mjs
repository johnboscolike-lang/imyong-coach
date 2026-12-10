// 작업 보호: 웹캠 녹화 원본 저장 · 창 닫기 경고 · 예상 비용
export const title = "녹화 저장 · 창 닫기 경고 · 예상 비용";

export default async function run(t) {
  const browser = await t.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
  const { page, context, errors } = await t.open({ using: browser, dialogs: "none", contextOptions: { acceptDownloads: true } });
  // 저장 창(showSaveFilePicker) 흉내: 브라우저 안 저장소(OPFS)의 saved 폴더에 씀
  await context.addInitScript(() => {
    let noPicker = false;
    try {
      noPicker = Boolean(localStorage.getItem("__test_no_picker"));
    } catch {}
    window.__pickerCalls = [];
    window.showSaveFilePicker = noPicker
      ? undefined
      : async (opts) => {
          window.__pickerCalls.push({ suggestedName: opts.suggestedName, startIn: typeof opts.startIn === "string" ? opts.startIn : "handle", types: opts.types });
          const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("saved", { create: true });
          return dir.getFileHandle(opts.suggestedName, { create: true });
        };
  });
  const dialogs = [];
  page.on("dialog", (d) => {
    dialogs.push(d.type());
    void d.dismiss();
  });

  // 창 닫기 시도 → beforeunload 경고가 뜨면 취소(페이지 유지)하고 true
  const triesToWarn = async () => {
    const before = dialogs.length;
    await page.close({ runBeforeUnload: true });
    await page.waitForTimeout(800);
    return dialogs.slice(before).includes("beforeunload") && !page.isClosed();
  };
  const record = async (p, seconds) => {
    await p.goto(`${t.base}/`);
    await p.click('[role=tab]:has-text("웹캠 녹화")');
    await p.click('button:has-text("카메라 켜기")');
    await p.click('button:has-text("녹화 시작")');
    await p.waitForSelector('button:has-text("녹화 종료")', { timeout: 10000 });
    await p.waitForTimeout(seconds * 1000);
    await p.click('button:has-text("녹화 종료")');
    await p.waitForSelector('button:has-text("다시 녹화")', { timeout: 15000 });
  };

  t.step("1. 웹캠 녹화 후 저장 안내");
  await record(page, 4);
  t.ok(await page.locator('button:has-text("녹화 영상 저장")').isVisible(), "save button on recorded card");
  t.ok(await page.locator("text=녹화 원본은 새로고침하거나 창을 닫으면 사라져요").isVisible(), "unsaved hint shown");

  t.step("2. 저장 안 한 녹화가 있으면 창 닫기 경고");
  t.ok(await triesToWarn(), "beforeunload warning with unsaved recording");

  t.step("3. 녹화 영상 저장 (저장 창)");
  await page.click('button:has-text("녹화 영상 저장")');
  await page.waitForSelector('button:has-text("녹화 영상 저장됨")');
  const saved = await page.evaluate(async () => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("saved");
    const out = [];
    for await (const [name, h] of dir.entries()) out.push({ name, size: (await h.getFile()).size });
    return { files: out, calls: window.__pickerCalls };
  });
  t.ok(saved.files.length === 1 && /^webcam-.*\.webm$/.test(saved.files[0].name) && saved.files[0].size > 10000, `file written ${JSON.stringify(saved.files)}`);
  t.ok(saved.calls[0].types[0].accept["video/webm"][0] === ".webm" && saved.calls[0].startIn === "videos", "picker got clean mime + videos start (no folder connected)");
  t.ok(!(await page.locator("text=녹화 원본은 새로고침하거나 창을 닫으면 사라져요").isVisible()), "hint hidden after save");

  t.step("4. 분석 중에는 창 닫기 경고");
  await page.click('button:has-text("AI 분석 시작")');
  await page.waitForURL("**/report");
  await page.waitForSelector("text=분석 진행 중");
  t.ok(await triesToWarn(), "beforeunload warning while analysis running");
  await page.waitForSelector("text=AI 분석 완료", { timeout: 180000 });

  t.step("5. 예상 비용 표시");
  const card = await page.locator("text=AI 분석 완료").locator("xpath=../..").innerText();
  t.ok(card.includes("예상 비용 약 $0.18"), `completion card cost: ${(card.match(/예상 비용[^\n·]*/) || [""])[0]}`);
  t.ok((await page.locator('button:has-text("녹화 영상 저장됨"):visible').count()) === 1, "completion card shows saved recording state");
  await page.waitForSelector("text=기록에 저장됨", { timeout: 15000 });
  await page.click('header >> role=link[name="기록"s]');
  await page.waitForSelector("text=기록 목록");
  t.ok((await page.locator("li >> text=약 $0.18").count()) === 1, "history row shows per-analysis cost");
  const foot = await page.locator("text=이번 달 AI 분석 예상 비용").innerText();
  t.ok(foot.includes("약 $0.18") && foot.includes("분석 1회"), `monthly total: ${foot.slice(0, 40)}`);
  t.ok(await page.locator(`text=${t.base}`).isVisible(), "current address shown in footer");

  t.step("6. 저장했고 분석도 끝났으면 경고 없이 닫힘");
  const before = dialogs.length;
  await page.close({ runBeforeUnload: true });
  await new Promise((r) => setTimeout(r, 800));
  t.ok(dialogs.length === before && page.isClosed(), "no warning when nothing to lose");

  t.step("7. 저장 창이 없는 브라우저는 일반 다운로드");
  const { page: p2, errors: errors2 } = t.wrap(await context.newPage(), { dialogs: "dismiss" });
  await p2.goto(`${t.base}/`);
  await p2.evaluate(() => localStorage.setItem("__test_no_picker", "1"));
  await record(p2, 2);
  const [download] = await Promise.all([p2.waitForEvent("download"), p2.click('button:has-text("녹화 영상 저장")')]);
  t.ok(/^webcam-.*\.webm$/.test(download.suggestedFilename()), `download fallback: ${download.suggestedFilename()}`);
  await p2.waitForSelector('button:has-text("녹화 영상 저장됨")');

  t.ok(errors.length + errors2.length === 0, `no page errors ${JSON.stringify([...errors, ...errors2])}`);
}
