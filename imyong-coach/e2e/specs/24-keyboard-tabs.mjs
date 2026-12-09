// 탭 키보드 이동: ←/→ · Home/End · 처음↔끝 넘어가기 · Tab 키는 선택된 탭만 (리포트 탭 · 영상 입력 탭)
export const title = "탭 키보드 이동";

export default async function run(t) {
  const { page, errors, visible } = await t.open();
  const selected = () => visible('[role=tablist][aria-label="리포트 항목"] [role=tab][aria-selected=true]').innerText();
  const focused = () => page.evaluate(() => document.activeElement?.textContent?.trim() ?? "");

  t.step("1. 리포트 탭 (샘플 리포트)");
  await page.goto(`${t.base}/report`);
  await visible('[role=tab]:has-text("종합")').click();
  await page.keyboard.press("ArrowRight");
  t.ok((await selected()).startsWith("구간 피드백") && (await focused()).startsWith("구간 피드백"), "→ selects and focuses the next tab");
  await page.keyboard.press("End");
  t.ok((await selected()) === "말하기", "End → last tab (in the 자세히 group)");
  await page.keyboard.press("ArrowRight");
  t.ok((await selected()) === "종합", "→ on the last tab wraps to the first");
  await page.keyboard.press("ArrowLeft");
  t.ok((await selected()) === "말하기", "← on the first tab wraps to the last");
  await page.keyboard.press("Home");
  t.ok((await selected()) === "종합" && (await focused()).startsWith("종합"), "Home → first tab"); // Astryx 탭은 굵은 글자 폭용 숨은 글자를 한 번 더 둠
  const tabStops = await page.locator('[role=tablist][aria-label="리포트 항목"] [role=tab][tabindex="0"]').count();
  t.ok(tabStops === 1, "only the selected tab is in the Tab order");
  await page.keyboard.press("Tab");
  t.ok(await page.evaluate(() => !document.activeElement?.closest('[role="tablist"]')), "Tab leaves the tab bar in one step");

  t.step("2. 영상 입력 탭 (새 분석)");
  await page.goto(`${t.base}/`);
  await visible('[role=tab]:has-text("파일 업로드")').click();
  await page.keyboard.press("ArrowRight");
  t.ok((await visible('[role=tab][aria-selected=true]:has-text("웹캠 녹화")').count()) === 1 && (await focused()).includes("웹캠 녹화"), "→ switches to 웹캠 녹화");
  await page.keyboard.press("ArrowLeft");
  t.ok((await visible('[role=tab][aria-selected=true]:has-text("파일 업로드")').count()) === 1, "← back to 파일 업로드");

  t.ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
}
