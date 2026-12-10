// 사용 안내 화면: 머리글에서 열기 · 흐름·기능표·두 컴퓨터·비용·문제 해결 · 휴대폰 너비
export const title = "사용 안내 화면";

export default async function run(t) {
  const { page, errors, visible } = await t.open({ deviceScaleFactor: 2 });

  t.step("1. 머리글에서 사용 안내 열기");
  await page.goto(`${t.base}/`);
  await page.click('header >> role=link[name="사용 안내"s]');
  await page.waitForURL("**/guide");
  const headings = await visible("main h2").allInnerTexts();
  const want = ["연습 한 번의 흐름", "기능 한눈에 보기", "학교·집 두 컴퓨터에서 쓰기", "비용 아끼기", "문제가 생기면", "개인정보·안전"];
  t.ok(want.every((h) => headings.some((x) => x.includes(h))), `sections: ${headings.join(" | ")}`);
  t.ok((await visible("main ol > li").count()) === 6, "6 steps in the practice flow");
  t.ok((await page.locator("main table tbody tr").count()) >= 8, "feature table");
  await page.screenshot({ path: t.shot("guide.png"), fullPage: true });

  t.step("2. 안내 안의 링크");
  await visible('main a:has-text("기록·다음 연습 계획")').click();
  await page.waitForURL("**/history");
  t.ok(true, "link to history works");

  t.step("3. 휴대폰 너비: 머리글 아이콘 · 가로 스크롤 없음");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${t.base}/guide`);
  t.ok(await page.locator('header a[href="/guide"] svg').isVisible(), "help icon visible on phones");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  t.ok(overflow <= 0, `no page horizontal scroll (overflow ${overflow}px)`);

  t.ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
}
