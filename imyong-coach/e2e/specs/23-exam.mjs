// 실전 모드: 빈 보관함 안내 · 수업실연(구상 타이머 → 자동 녹화 → 자동 종료 → 분석·기록 연결)
//           · 심층면접(즉답형 숨김 → 녹화 중 자동 제시) · 즉답형 버튼 · 그만두기 · 휴대폰 너비
import { localRecords, chooseCard } from "../lib/app.mjs";

export const title = "실전 모드";

const DEMO = "초등 3~4학년군 국어, 학습목표: 상황에 맞는 인사말을 할 수 있다.\n[조건] AAC를 활용할 것";
const IV_PREPARED = "[구상형 1] 통합학급 담임교사와 협력하는 방안을 두 가지 말해 보시오.";
const IV_INSTANT = "[즉답형] 학부모가 개별화교육계획 회의에 불참하겠다고 합니다. 어떻게 대응하겠습니까?";

export default async function run(t) {
  const cam = await t.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
  const { page, context, errors, visible } = await t.open({ using: cam, deviceScaleFactor: 2 });
  // 가짜 음성 엔진: 읽은 글을 모아 두고 1.5초 뒤 '다 읽음'
  await context.addInitScript(() => {
    window.__spoken = [];
    const voices = [
      { name: "Fake EN", lang: "en-US", localService: true },
      { name: "Fake 한국어", lang: "ko-KR", localService: true },
    ];
    const synth = {
      getVoices: () => voices,
      speak(u) {
        window.__spoken.push({ text: u.text, voice: u.voice?.name, lang: u.lang });
        setTimeout(() => u.onend?.(), 1500);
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
  const micOn = () => page.evaluate(() => [...document.querySelectorAll("video")].find((v) => v.srcObject)?.srcObject.getAudioTracks()[0]?.enabled);
  const spin = (name) => page.getByRole("spinbutton", { name });
  const saveProblem = async (text, name) => {
    await page.fill("#prompt-text", text);
    await page.getByRole("button", { name: "이 문제 보관하기", exact: true }).filter({ visible: true }).click();
    await page.getByRole("textbox", { name: "문제 이름" }).filter({ visible: true }).fill(name);
    await page.getByRole("button", { name: "보관하기", exact: true }).filter({ visible: true }).click();
    await visible(`text=보관함에 '${name}'을(를) 저장했어요.`).waitFor();
  };

  t.step("1. 보관함이 비어 있으면 안내 · 시작 못 함");
  await page.goto(`${t.base}/exam`);
  await visible("text=문제가 보관함에 없어요").waitFor();
  t.ok(await visible('button:has-text("실전 시작")').isDisabled(), "start disabled with an empty library");

  t.step("2. 문제 보관 (수업실연 1 · 심층면접 1)");
  await page.goto(`${t.base}/`);
  await page.setInputFiles('input[type=file][accept*="application/pdf"]', [t.assets.png]);
  await saveProblem(DEMO, "국어 인사말");
  await chooseCard(page, /^심층면접/);
  await visible('button[aria-label="문제지 1 삭제"]').click();
  await saveProblem(`${IV_PREPARED}\n${IV_INSTANT}`, "협력·학부모");
  await chooseCard(page, /^수업실연/);

  t.step("3. 수업실연: 무작위 → 구상(문제·문제지·메모) → 자동 녹화 → 자동 종료");
  await page.click('header >> role=link[name="실전 모드"s]');
  await page.waitForURL("**/exam");
  await chooseCard(page, "수업실연");
  t.ok((await visible("select").inputValue()) === "__random", "random pick by default");
  await spin("구상 시간").fill("0.05");
  await spin("수업실연 시간").fill("0.15");
  await page.screenshot({ path: t.shot("setup.png"), fullPage: true });
  await visible('button:has-text("실전 시작")').click();
  await visible('[role=timer][aria-label="남은 구상 시간"]').waitFor();
  t.ok((await visible("text=국어 인사말").count()) >= 1, "picked problem revealed");
  t.ok((await visible("text=상황에 맞는 인사말을 할 수 있다").count()) === 1, "problem text shown while planning");
  t.ok((await page.locator('section[aria-label="문제"] img').count()) === 1, "problem sheet image shown");
  await page.fill("#exam-memo", "도입: 인사 노래");
  await page.screenshot({ path: t.shot("planning.png"), fullPage: true });
  await visible("text=곧 녹화가 시작돼요").waitFor({ timeout: 10000 });
  t.ok(true, "planning ended by the timer → countdown");
  await visible('[role=timer][aria-label="녹화 시간"]').waitFor();
  await visible("text=녹화 00:0").waitFor({ timeout: 10000 });
  t.ok((await visible("text=도입: 인사 노래").count()) === 1, "memo visible while recording");
  await page.screenshot({ path: t.shot("recording.png") });
  await visible("text=녹화를 마쳤어요").waitFor({ timeout: 20000 });
  const summary = await visible('section[aria-label="실전 결과"]').innerText();
  t.ok(/녹화\s+00:(09|10) \/ 제한 00:09/.test(summary), `auto-stopped at the limit: ${summary.replace(/\n/g, " ")}`);
  await page.screenshot({ path: t.shot("done.png"), fullPage: true });

  t.step("4. 바로 AI 분석 → 문제·시간 조건이 들어가고 기록이 문제에 연결");
  await visible('button:has-text("AI 분석 시작")').click();
  await page.waitForURL("**/report");
  await page.waitForSelector("text=AI 분석 완료", { timeout: 180000 });
  const log = await t.fake.log();
  const userText = log.at(-1).payload.contents[0].parts.map((p) => p.text || "").join("");
  t.ok(userText.includes("상황에 맞는 인사말") && userText.includes("수업실연 제한 시간: 9초"), "analysis got the problem and the exam time limit");
  await page.waitForSelector("text=기록에 저장됨", { timeout: 15000 });
  const recs = await localRecords(page);
  t.ok(recs.length === 1 && Boolean(recs[0].problemId), "record linked to the library problem");

  t.step("5. 심층면접: 구상 중 즉답형 숨김 → 녹화 중 자동 제시 → 자동 종료");
  await page.click('header >> role=link[name="실전 모드"s]');
  await visible('button:has-text("다른 문제로 다시 하기")').click();
  await chooseCard(page, "심층면접");
  await visible("select").selectOption({ label: "협력·학부모" });
  await spin("구상 시간").fill("0.05");
  await spin("구상형 답변").fill("0.1");
  await spin("즉답형 답변").fill("0.1");
  await visible('button:has-text("실전 시작")').click();
  await visible('[role=timer][aria-label="남은 구상 시간"]').waitFor();
  t.ok((await visible("text=통합학급 담임교사와 협력").count()) === 1, "구상형 shown while planning");
  t.ok((await page.locator("text=개별화교육계획 회의에 불참").count()) === 0, "즉답형 hidden while planning");
  await visible('button:has-text("구상 끝 — 바로 시작")').click();
  await visible('[role=timer][aria-label="녹화 시간"]').waitFor();
  await visible("text=녹화 00:0").waitFor({ timeout: 10000 });
  t.ok((await page.locator('section[aria-label="즉답형 문항"]').count()) === 0, "즉답형 not shown at the start of recording");
  await visible('section[aria-label="즉답형 문항"]').waitFor({ timeout: 15000 });
  t.ok((await visible('section[aria-label="즉답형 문항"]').innerText()).includes("개별화교육계획 회의에 불참"), "즉답형 revealed after 구상형 time");
  await visible("text=읽는 중 · 녹화 소리 잠시 꺼짐").waitFor({ timeout: 4000 });
  t.ok((await micOn()) === false, "mic muted while the question is read");
  const spoken = await page.evaluate(() => window.__spoken);
  t.ok(spoken.length === 1 && spoken[0].voice === "Fake 한국어" && spoken[0].text === "학부모가 개별화교육계획 회의에 불참하겠다고 합니다. 어떻게 대응하겠습니까?", `read with the Korean voice, label stripped: ${JSON.stringify(spoken)}`);
  await page.locator("text=읽는 중 · 녹화 소리 잠시 꺼짐").waitFor({ state: "detached", timeout: 5000 });
  t.ok((await micOn()) === true, "mic back on after reading");
  await page.screenshot({ path: t.shot("instant.png") });
  await visible("text=녹화를 마쳤어요").waitFor({ timeout: 20000 });
  const ivSummary = await visible('section[aria-label="실전 결과"]').innerText();
  t.ok(/즉답형\s+녹화 00:0[67]에 제시/.test(ivSummary), `reveal time in summary: ${ivSummary.replace(/\n/g, " ")}`);

  t.step("6. 새 분석 화면에 문제·영상이 들어가 있음");
  await page.click('header >> role=link[name="새 분석"s]');
  await page.waitForURL(`${t.base}/`);
  // 숨겨 둔(Activity) 화면이 다시 보이며 값이 반영될 때까지
  const filled = await page
    .waitForFunction((want) => document.querySelector("#prompt-text")?.value.includes(want), IV_INSTANT, { timeout: 5000 })
    .then(() => true)
    .catch(() => false);
  t.ok(filled, `prompt filled with the full interview problem: ${JSON.stringify((await page.inputValue("#prompt-text")).slice(0, 60))}`);
  await visible("text=/exam-.*\\.(webm|mp4)/").first().waitFor();
  t.ok((await spin("즉답형 답변 시간").inputValue()) === "0.1", "time limits from the exam");

  t.step("7. 즉답형 버튼 · 직접 종료 · 그만두기");
  await page.click('header >> role=link[name="실전 모드"s]');
  await visible('button:has-text("다른 문제로 다시 하기")').click();
  await visible("select").selectOption({ label: "협력·학부모" });
  await spin("구상형 답변").fill("");
  await visible('button:has-text("실전 시작")').click();
  await visible('button:has-text("그만두기")').first().click();
  await visible('button:has-text("실전 시작")').waitFor();
  t.ok(true, "quit from planning returns to setup");
  await visible('button:has-text("실전 시작")').click();
  await visible('button:has-text("구상 끝 — 바로 시작")').click();
  await visible('button:has-text("즉답형 보기")').click();
  await visible('section[aria-label="즉답형 문항"]').waitFor();
  t.ok(true, "manual reveal");
  await page.locator("text=읽는 중 · 녹화 소리 잠시 꺼짐").waitFor({ state: "detached", timeout: 6000 });
  const before = (await page.evaluate(() => window.__spoken)).length;
  await visible('button:has-text("다시 듣기")').click();
  await visible("text=읽는 중 · 녹화 소리 잠시 꺼짐").waitFor();
  t.ok((await page.evaluate(() => window.__spoken)).length === before + 1, "다시 듣기 reads again");
  await visible('button:has-text("녹화 종료")').click();
  await visible("text=녹화를 마쳤어요").waitFor({ timeout: 15000 });
  t.ok(/즉답형\s+녹화 00:0\d에 제시/.test(await visible('section[aria-label="실전 결과"]').innerText()), "manual reveal time recorded");

  t.step("8. 휴대폰 너비: 준비 화면 가로 스크롤 없음");
  await visible('button:has-text("다른 문제로 다시 하기")').click();
  await page.setViewportSize({ width: 390, height: 844 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  t.ok(overflow <= 0, `no page horizontal scroll (overflow ${overflow}px)`);
  t.ok(await page.locator('nav[aria-label="주요 화면"] a[href="/exam"]').isVisible(), "실전 tab in the bottom tab bar on phones");

  t.ok(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
}
