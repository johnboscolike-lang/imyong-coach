// 실연 준비(경기 중등특수, v1.5): 아래 탭 · 한눈에 · 카드(가림 → 공개 → 안다/모른다 기록 유지) · 자동 넘김(소리)
//                               · 연습 문항 → 경기형 실전(구상 20 · 수업설계역량 5 · 수업실연 15) · 가로 넘침 없음
export const title = "실연 준비 (경기 중등특수)";

const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, contextOptions: { isMobile: true, hasTouch: true } };

export default async function run(t) {
  const { page, context, errors, visible } = await t.open(PHONE);
  // 가짜 음성 엔진: 읽은 글을 모아 두고 0.3초 뒤 '다 읽음'
  await context.addInitScript(() => {
    window.__spoken = [];
    const voices = [{ name: "Fake 한국어", lang: "ko-KR", localService: true }];
    const synth = {
      getVoices: () => voices,
      speak(u) {
        window.__spoken.push(u.text);
        setTimeout(() => u.onend?.(), 300);
      },
      cancel() {},
      addEventListener() {},
      removeEventListener() {},
    };
    Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      value: class {
        constructor(text) {
          this.text = text;
        }
      },
      configurable: true,
    });
  });
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const tab = (name) => page.getByRole("tab", { name }).filter({ visible: true }).first();
  const counts = () => page.locator('p[aria-live="polite"]').filter({ hasText: "장 중" }).first().innerText();
  const counter = async () => (await page.locator('section[aria-label="카드"] span.tabular-nums').first().innerText()).replace(/\s+/g, " ").trim();

  t.step("1. 아래 탭 막대에서 실연 준비 열기 · 한눈에");
  await page.goto(`${t.base}/`);
  await page.locator('nav[aria-label="주요 화면"] a[href="/prep"]').click();
  await page.waitForURL(`${t.base}/prep`);
  await visible("h1:has-text('경기 중등특수 수업실연 준비')").waitFor();
  t.ok((await page.locator('nav[aria-label="주요 화면"] a[href="/prep"]').getAttribute("aria-current")) === "page", "prep tab is current");
  await visible("text=수업설계역량").first().waitFor();
  t.ok(await visible('a:has-text("원문")').first().isVisible(), "official sources are linked");
  t.ok((await overflow()) <= 0, "no sideways scroll on 한눈에");

  t.step("2. 말하기 틀: 말할 거리 가리기");
  await tab("말하기 틀").click();
  await visible("text=수업설계역량 5분 (답변석에 앉아서)").waitFor();
  const sayCount = await page.locator("li p.text-slate-700").count();
  await page.getByRole("checkbox", { name: "말할 거리 가리기" }).check();
  t.ok((await page.locator("li p.text-slate-700").count()) < sayCount, "hiding the script leaves step names and key words");
  t.ok((await overflow()) <= 0, "no sideways scroll on 말하기 틀");

  t.step("3. 카드: 가린 핵심어 → 눌러서 공개 → 안다 → 기록이 남음");
  await tab("카드").click();
  const cardBtn = page.getByRole("button", { name: "핵심어 보기" });
  await cardBtn.waitFor();
  t.ok((await page.locator("text=(빈칸)").count()) > 0, "key words are hidden at first");
  await cardBtn.click();
  await page.getByRole("button", { name: "핵심어 가리기" }).waitFor();
  t.ok(await visible("text=근거").first().isVisible(), "source shown after reveal");
  await page.getByRole("button", { name: "안다", exact: true }).click();
  await page.waitForFunction(() => /^2 \/ /.test(document.querySelector('section[aria-label="카드"] span.tabular-nums')?.textContent?.trim() ?? ""));
  t.ok(/안다 1/.test(await counts()), `known count updated (${await counts()})`);
  await page.getByRole("button", { name: "모른다", exact: true }).click();
  await page.reload();
  await tab("카드").click();
  t.ok(/안다 1/.test(await counts()) && /모른다 1/.test(await counts()), "marks kept after reload");
  await page.getByRole("checkbox", { name: /모르는 것만/ }).check();
  t.ok((await counter()) === "1 / 94", `only-unsure skips the known card (${await counter()})`);

  t.step("4. 자동 넘김: 3초 가림 → 공개하며 읽기 → 다음 카드");
  await page.getByRole("button", { name: "3초", exact: true }).click();
  await page.getByRole("checkbox", { name: "소리로 읽기" }).check();
  await page.getByRole("button", { name: "자동 넘김", exact: true }).click();
  await page.getByRole("button", { name: "핵심어 가리기" }).waitFor({ timeout: 6000 });
  await page.waitForFunction(() => document.querySelector('section[aria-label="카드"] span.tabular-nums')?.textContent?.replace(/\s+/g, " ").trim() === "2 / 94", null, { timeout: 8000 });
  t.ok((await page.evaluate(() => window.__spoken.length)) >= 1 && !(await page.evaluate(() => window.__spoken[0])).includes("{"), "read the card aloud without braces");
  await page.getByRole("button", { name: "자동 넘김 멈추기" }).click();
  t.ok((await overflow()) <= 0, "no sideways scroll on 카드");

  t.step("5. 이해: 펼쳐 읽기");
  await tab("이해").click();
  const first = page.locator("details summary").first();
  await first.click();
  t.ok(await page.locator("details[open] b").first().isVisible(), "answer opens with emphasized key words");

  t.step("6. 연습 문항 → 경기형 실전");
  await tab("연습 문항").click();
  await page.getByRole("button", { name: /코딩로봇/ }).click();
  await visible("text=조건").first().waitFor();
  await page.getByRole("button", { name: "구상 힌트 보기" }).click();
  await page.getByRole("button", { name: "경기형 실전으로 녹화" }).click();
  await page.waitForURL(`${t.base}/exam`);
  await page.getByRole("spinbutton", { name: "수업설계역량" }).waitFor();
  t.ok((await page.getByRole("spinbutton", { name: "수업설계역량" }).inputValue()) === "5", "design 5 min preset");
  t.ok((await page.getByRole("spinbutton", { name: "수업실연 시간" }).inputValue()) === "15", "lesson 15 min preset");
  t.ok((await page.getByRole("spinbutton", { name: "구상 시간" }).inputValue()) === "20", "planning 20 min preset");
  t.ok((await page.getByRole("button", { name: /경기 중등형/ }).getAttribute("aria-pressed")) === "true", "경기 중등형 is on");
  t.ok(await visible("text=설계 5분 · 실연 15분").first().isVisible(), "summary shows design + lesson");
  t.ok((await page.locator("select").filter({ visible: true }).first().inputValue()) === "__input", "uses the practice problem");
  t.ok((await overflow()) <= 0, "no sideways scroll on exam setup");

  t.ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
  await page.evaluate(() => localStorage.removeItem("imyong-coach:prep:v1"));
}
