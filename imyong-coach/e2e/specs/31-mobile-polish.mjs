// 휴대폰 다듬기(v1.3): 아래 시트(초점 가둠·Esc·뒤로 가기) · 아래 동작 막대(탭 막대 위·엄지 영역) · 구상 타이머가 문제 글을 가리지 않음
//                     · 전체 화면 녹화(소리 물결·큰 정지 버튼) · 연습 달력(칸 이름·키보드) · 기록 ⋯ 메뉴 → 삭제 확인 시트
import fs from "node:fs";
import { historyFile, importHistory } from "../lib/app.mjs";
import { importApp } from "../lib/load-ts.mjs";

export const title = "휴대폰 다듬기 (시트 · 동작 막대 · 타이머 · 녹화 · 연습 달력)";

const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, contextOptions: { isMobile: true, hasTouch: true, permissions: ["camera", "microphone"] } };

/** 오늘·어제·그제(연속 3일) + 지난 달 한 번 */
async function makeHistory() {
  const { SAMPLE_REPORTS } = await importApp("src/lib/mock/sampleReport.ts");
  const now = new Date();
  const at = (ago, h) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - ago, h, 0).toISOString();
  const days = [
    [40, 10],
    [2, 9],
    [1, 9],
    [0, 8],
    [0, 7],
  ];
  return historyFile(
    days.map(([ago, h], k) => {
      const createdAt = at(ago, h);
      return { id: `mp-${k}`, version: 1, createdAt, updatedAt: createdAt, mode: "demo", title: `수업실연 ${k + 1}`, promptText: "t", durationSec: 300, report: structuredClone(SAMPLE_REPORTS.demo), meta: null, hasVideo: false };
    }),
  );
}

export default async function run(t) {
  const cam = await t.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
  const { page, errors, visible } = await t.open({ using: cam, ...PHONE });
  const box = (loc) => loc.boundingBox();
  const tabBarTop = async () => (await box(page.locator('nav[aria-label="주요 화면"]'))).y;

  t.step("1. 첫 화면: AI 분석 설정 시트 — 열기 · 초점 가둠 · Esc · 뒤로 가기로 닫기");
  await page.goto(`${t.base}/`);
  const trigger = visible('button:has-text("AI 분석 설정")');
  await trigger.waitFor();
  t.ok((await box(trigger)).height >= 44, "summary row is a ≥44px target");
  await trigger.click();
  const sheet = page.getByRole("dialog", { name: "AI 분석 설정" });
  await sheet.waitFor();
  t.ok(await sheet.getByRole("radiogroup", { name: "분석 모델 선택" }).isVisible(), "model picker inside the sheet");
  const inSheet = () => page.evaluate(() => Boolean(document.activeElement?.closest("[role=dialog], dialog")));
  await page.waitForFunction(() => Boolean(document.activeElement?.closest("[role=dialog], dialog")), null, { timeout: 5000 });
  t.ok(true, "focus moves into the sheet when it opens");
  let stayed = true;
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press("Tab");
    if (!(await inSheet())) stayed = false;
  }
  t.ok(stayed, "focus stays inside the sheet after many Tabs");
  await page.keyboard.press("Escape");
  await sheet.waitFor({ state: "hidden" });
  t.ok(true, "Esc closes the sheet");
  await trigger.click();
  await sheet.waitFor();
  await page.goBack();
  await sheet.waitFor({ state: "hidden" });
  t.ok(page.url() === `${t.base}/`, `back button closes the sheet and stays on the page (${page.url()})`);

  t.step("2. 영상 가져오기 시트: 카메라 · 사진 보관함 · 파일");
  await visible('button:has-text("영상 가져오기")').click();
  const src = page.getByRole("dialog", { name: "영상 가져오기" });
  await src.waitFor();
  const counts = await Promise.all(["카메라로 찍기", "사진 보관함에서", "파일에서"].map((name) => src.getByRole("button", { name: new RegExp(`^${name}`) }).count()));
  t.ok(counts.every((n) => n === 1), `three sources: camera · gallery · file (${counts.join(",")})`);
  const cards = await src.locator(".press").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
  t.ok(cards.length === 3 && cards.every((h) => h >= 44), `source cards ≥44px tall (${cards.join(",")})`);
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), src.getByRole("button", { name: /^사진 보관함에서/ }).click()]);
  t.ok(chooser.isMultiple() === false, "gallery opens a file chooser");
  await src.waitFor({ state: "hidden" });
  await chooser.setFiles(t.assets.video);
  await visible("text=test-40s.mp4").first().waitFor();

  t.step("3. 아래 동작 막대: 탭 막대 바로 위, 스크롤해도 엄지 영역에");
  const bar = page.getByRole("region", { name: "분석 시작하기" });
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight / 2));
  const b = await box(bar);
  const top = await tabBarTop();
  t.ok(b.y + b.height <= top + 1 && b.y > 844 * 0.6, `action bar sits above the tab bar in the thumb zone (bar ${Math.round(b.y)}–${Math.round(b.y + b.height)}, tabs ${Math.round(top)})`);
  t.ok((await box(bar.getByRole("button", { name: "AI 분석 시작" }))).height >= 44, "primary action ≥44px");

  t.step("4. 실전: 구상 타이머 고리 · 문제를 접고 펼침 · 스크롤해도 문제 글을 가리지 않음");
  await page.getByRole("button", { name: "샘플 문항으로 시작" }).click().catch(() => {});
  await page.evaluate(() => document.querySelector('a[href="/exam"]')?.click());
  await page.waitForURL("**/exam");
  await visible('button:has-text("실전 시작")').click();
  await visible('[role=timer][aria-label="남은 구상 시간"]').waitFor();
  const question = page.locator('section[aria-label="문제"]');
  const summary = question.locator("summary");
  await summary.click();
  t.ok((await question.locator("details").getAttribute("open")) === null, "question collapses");
  await summary.click();
  t.ok((await question.locator("details").getAttribute("open")) !== null, "question expands again");
  // 문제 글 첫 줄을 머리글 바로 아래까지 올려도 그 자리를 누르면 문제 글이 잡힘 (위에 덮인 것이 없음)
  const text = question.locator("details p").first();
  await page.evaluate(() => window.scrollTo(0, 0));
  const y0 = (await box(text)).y;
  await page.evaluate((dy) => window.scrollBy(0, dy), y0 - 116);
  await page.waitForTimeout(400);
  const tb = await box(text);
  const hit = await page.evaluate(({ x, y }) => Boolean(document.elementFromPoint(x, y)?.closest('section[aria-label="문제"]')), { x: tb.x + 20, y: tb.y + 8 });
  t.ok(hit, `question text is not covered by the sticky timer (text at y=${Math.round(tb.y)})`);
  const mini = page.locator("div[aria-hidden] .font-mono").filter({ hasText: ":" });
  t.ok((await mini.count()) >= 1, "compact timer appears once the big ring scrolls away");
  const endBar = page.getByRole("region", { name: "구상 마치기" });
  t.ok((await box(endBar)).y + (await box(endBar)).height <= (await tabBarTop()) + 1, "구상 끝 bar above the tab bar");

  t.step("5. 전체 화면 녹화: 화면을 덮고 소리 물결 · 큰 정지 버튼");
  await endBar.getByRole("button", { name: "구상 끝 — 바로 시작" }).click();
  const stop = page.getByRole("button", { name: "녹화 종료", exact: true }).filter({ visible: true });
  await stop.waitFor({ timeout: 20000 });
  const sb = await box(stop);
  t.ok(sb.width >= 64 && sb.height >= 64, `big stop button ${Math.round(sb.width)}x${Math.round(sb.height)}`);
  const covered = await page.evaluate(() => {
    const el = document.elementFromPoint(195, 40);
    return Boolean(el && !el.closest("header"));
  });
  t.ok(covered, "recording view covers the header (full screen)");
  await page.waitForTimeout(1500);
  t.ok((await page.locator("canvas").count()) >= 1, "live waveform canvas drawn");
  await stop.click();
  await visible("text=녹화를 마쳤어요").waitFor({ timeout: 15000 });

  t.step("6. 기록: 연습 달력 칸 이름 · 키보드 이동 · 연속 연습일");
  const file = t.tmp("mobile-history.json");
  fs.writeFileSync(file, JSON.stringify(await makeHistory()));
  await page.goto(`${t.base}/history`);
  await importHistory(page, file);
  await visible("text=새 기록 5개").waitFor();
  const grid = page.getByRole("grid");
  await grid.waitFor();
  t.ok(await visible("text=3일 연속 연습 중").isVisible(), "3-day streak shown");
  const today = grid.locator("button[tabindex='0']");
  const label = await today.getAttribute("aria-label");
  t.ok(/연습 2회 \(오늘\)$/.test(label), `today's cell names the date and count: ${label}`);
  const cb = await box(today);
  t.ok(cb.width >= 44 && cb.height >= 44, `calendar cell ${Math.round(cb.width)}x${Math.round(cb.height)}`);
  await today.focus();
  const day0 = await today.getAttribute("data-day");
  await page.keyboard.press("ArrowLeft");
  await page.waitForFunction((d) => document.activeElement?.getAttribute("data-day") !== d, day0, { timeout: 2000 }).catch(() => {});
  const moved = await page.evaluate(() => document.activeElement?.getAttribute("data-day"));
  t.ok(moved && moved < day0, `ArrowLeft moves focus to the day before (${day0} → ${moved})`);
  const month = await page.locator("#practice-calendar-month").innerText();
  await page.keyboard.press("PageUp");
  await page.waitForTimeout(100);
  t.ok((await page.locator("#practice-calendar-month").innerText()) !== month, "PageUp shows the previous month");
  await page.keyboard.press("PageDown");
  await page.waitForFunction((d) => document.activeElement?.getAttribute("data-day") === d, moved, { timeout: 2000 });
  await page.keyboard.press("Enter");
  await visible('section[aria-label$="기록"]:has-text("연습 1회")').waitFor();
  t.ok(true, "Enter picks the day and lists its records");

  t.step("7. 기록 ⋯ 메뉴(아래 시트) → 삭제 확인 시트 → 삭제");
  const before = await page.locator('section:has(h2:text("기록 목록")) ol > li').count();
  await page.getByRole("button", { name: "1회 기록 더 보기" }).filter({ visible: true }).click();
  // 휴대폰에서는 메뉴가 아래 시트로 열림
  const menu = page.locator("dialog[open]").filter({ hasText: "기록 삭제" });
  await menu.waitFor();
  await menu.getByText("기록 삭제", { exact: true }).click();
  const confirm = page.getByRole("dialog", { name: "이 기록을 삭제할까요?" });
  await confirm.waitFor();
  await confirm.getByRole("button", { name: "삭제" }).click();
  await visible("text=기록을 삭제했어요.").waitFor();
  t.ok((await page.locator('section:has(h2:text("기록 목록")) ol > li').count()) === before - 1, "record removed after confirming in the sheet");

  t.step("8. 가로 넘침 없음");
  for (const path of ["/", "/exam", "/history", "/report"]) {
    await page.goto(`${t.base}${path}`);
    await page.waitForTimeout(500);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    t.ok(over <= 0, `${path}: no horizontal scroll (${over}px)`);
  }
  t.ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
}
