#!/usr/bin/env node
// 경기 중특 쇼츠용 휴대폰 화면 캡처 (390×716 CSS px, 3배) + 누를 곳 좌표(taps.json) — 먼저 npm run build
//   node e2e/shorts-shots.mjs --out ../docs/screenshots/shorts-gg
// 가짜 Gemini + 실사용 모드 서버, 샘플 기록, 가짜 카메라. 실전 화면의 시간은 Playwright 시계로 앞당겨 찍음.
import { spawn } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { historyFile, importHistory } from "./lib/app.mjs";
import { startFakeGemini } from "./lib/fake-gemini.mjs";
import { ROOT, importApp } from "./lib/load-ts.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : dflt;
};
const OUT = path.resolve(arg("out", path.resolve(ROOT, "..", "docs", "screenshots", "shorts-gg")));
const DPR = 3;
const PORT = 3162;
const FAKE = 3998;
fs.mkdirSync(OUT, { recursive: true });

async function sampleHistory() {
  const { SAMPLE_REPORTS } = await importApp("src/lib/mock/sampleReport.ts");
  const now = new Date();
  const createdAt = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 19, 30).toISOString();
  return historyFile([
    { id: "gg-1", version: 1, createdAt, updatedAt: createdAt, mode: "demo", title: "경기형 수업실연 연습", promptText: "샘플", durationSec: 1140, report: structuredClone(SAMPLE_REPORTS.demo), meta: null, hasVideo: false },
  ]);
}

const fake = await startFakeGemini(FAKE);
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "imyong-shorts-"));
const historyPath = path.join(dataDir, "history.json");
fs.writeFileSync(historyPath, JSON.stringify(await sampleHistory()));
const app = spawn(process.execPath, [require.resolve("next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", String(PORT)], {
  cwd: ROOT,
  stdio: "ignore",
  env: { ...process.env, GEMINI_API_KEY: "fake-key", GEMINI_BASE_URL: fake.url, GEMINI_MOCK: "", IMYONG_DATA_DIR: dataDir, UPDATE_CHECK_URL: fake.url, OPENAI_API_KEY: "", APP_MODE: "" },
});
const base = `http://localhost:${PORT}`;
for (let i = 0; i < 60; i++) {
  try {
    if ((await fetch(`${base}/api/gemini/config`)).ok) break;
  } catch {
    /* 아직 */
  }
  await new Promise((r) => setTimeout(r, 1000));
}

const browser = await chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
const taps = {};
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 716 }, isMobile: true, hasTouch: true, deviceScaleFactor: DPR, colorScheme: "light", reducedMotion: "reduce", locale: "ko-KR", timezoneId: "Asia/Seoul", permissions: ["camera", "microphone"] });
  await ctx.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const c = Object.assign(document.createElement("canvas"), { width: 360, height: 640 });
      const g = c.getContext("2d");
      const grad = g.createLinearGradient(0, 0, 0, 640);
      grad.addColorStop(0, "#3b4a63");
      grad.addColorStop(1, "#1e293b");
      g.fillStyle = grad;
      g.fillRect(0, 0, 360, 640);
      const ac = new AudioContext();
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      gain.gain.value = 0.3;
      const dest = ac.createMediaStreamDestination();
      osc.connect(gain).connect(dest);
      osc.start();
      return new MediaStream([...c.captureStream(15).getVideoTracks(), ...dest.stream.getAudioTracks()]);
    };
  });
  const page = await ctx.newPage();
  page.on("dialog", (d) => void d.accept().catch(() => {}));
  await page.clock.install();
  const shot = async (name, tapLocator) => {
    await page.waitForTimeout(450);
    // 화면 전환 효과가 끝나 본문이 다 보일 때까지
    await page.waitForFunction(() => [...document.querySelectorAll("main *")].slice(0, 3).every((el) => getComputedStyle(el).opacity === "1"), null, { timeout: 5000 }).catch(() => {});
    if (tapLocator) {
      const b = await tapLocator.boundingBox();
      if (b) taps[name] = [Math.round((b.x + b.width / 2) * DPR), Math.round((b.y + b.height / 2) * DPR)];
    }
    await page.screenshot({ path: path.join(OUT, `${name}.png`) });
    console.log("·", name, taps[name] ?? "");
  };
  const tab = (name) => page.getByRole("tab", { name }).filter({ visible: true }).first();
  const scrollTo = async (loc, offset = 120) => {
    await loc.evaluate((el, off) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - off), offset);
    await page.waitForTimeout(250);
  };

  await page.goto(`${base}/history`);
  await importHistory(page, historyPath);
  await page.getByText("새 기록").first().waitFor();

  // 리포트 (샘플 기록)
  await page.goto(`${base}/history`);
  await page.getByRole("button", { name: "열기" }).filter({ visible: true }).first().click();
  await page.waitForURL("**/report");
  await page.waitForTimeout(900);
  await shot("22-report");
  await page.evaluate(() => window.scrollBy(0, 700));
  await shot("23-report-scrolled");

  // 첫 화면 → 아래 탭 '실연 준비'
  await page.goto(`${base}/`);
  await page.waitForTimeout(800);
  await shot("00-home", page.locator('nav[aria-label="주요 화면"] a[href="/prep"]'));
  await page.locator('nav[aria-label="주요 화면"] a[href="/prep"]').click();
  await page.waitForURL("**/prep");
  await page.getByRole("heading", { name: "경기 중등특수 수업실연 준비" }).waitFor();
  await shot("01-prep");
  await scrollTo(page.getByRole("heading", { name: "무엇을 보나" }), 80);
  await shot("02-prep-criteria");

  // 말하기 틀
  await page.evaluate(() => window.scrollTo(0, 0));
  await tab(/말하기 틀/).click();
  await shot("03-frame", page.getByRole("checkbox", { name: "말할 거리 가리기" }));
  await page.getByRole("checkbox", { name: "말할 거리 가리기" }).check();
  await scrollTo(page.getByRole("heading", { name: /수업설계역량 5분/ }), 130);
  await shot("04-frame-hidden");
  await page.getByRole("checkbox", { name: "말할 거리 가리기" }).uncheck();
  await scrollTo(page.getByRole("heading", { name: /수업실연 15분/ }), 130);
  await shot("05-frame-flow");

  // 카드: 수업설계 5분 주제
  await page.evaluate(() => window.scrollTo(0, 0));
  await tab(/카드/).click();
  await page.locator("select").filter({ visible: true }).first().selectOption("design-5min");
  await page.getByRole("button", { name: "핵심어 보기" }).waitFor();
  await shot("06-cards-q", page.getByRole("button", { name: "핵심어 보기" }));
  await page.getByRole("button", { name: "핵심어 보기" }).click();
  await shot("07-cards-a", page.getByRole("button", { name: "안다", exact: true }));
  await page.getByRole("button", { name: "안다", exact: true }).click();
  await shot("08-cards-next", page.getByRole("button", { name: "자동 넘김", exact: true }));
  await page.getByRole("button", { name: "3초", exact: true }).click();
  await page.getByRole("button", { name: "자동 넘김", exact: true }).click();
  await shot("09-auto-q");
  await page.getByRole("button", { name: "핵심어 가리기" }).waitFor({ timeout: 6000 });
  await shot("10-auto-a");
  await page.getByRole("button", { name: "자동 넘김 멈추기" }).click();

  // 이해
  await page.evaluate(() => window.scrollTo(0, 0));
  await tab(/이해/).click();
  await page.locator("select").filter({ visible: true }).first().selectOption("design-5min");
  const sum = page.locator("details summary").nth(1);
  await shot("11-understand", sum);
  await sum.click();
  await shot("12-understand-open");

  // 연습 문항 → 키오스크
  await page.evaluate(() => window.scrollTo(0, 0));
  await tab(/연습 문항/).click();
  const kiosk = page.getByRole("button", { name: /키오스크/ });
  await scrollTo(kiosk, 330);
  await shot("13-problems", kiosk);
  await kiosk.click();
  await scrollTo(kiosk, 150);
  await shot("14-problem-open");
  const hint = page.getByRole("button", { name: "구상 힌트 보기" });
  await scrollTo(hint, 420);
  await shot("15-problem-hint", hint);
  await hint.click();
  const go = page.getByRole("button", { name: "경기형 실전으로 녹화" });
  await scrollTo(go, 470);
  await shot("16-problem-go", go);
  await go.click();
  await page.waitForURL("**/exam");
  await page.waitForTimeout(700);
  await shot("17-exam-gg", page.getByRole("button", { name: /경기 중등형/ }));
  await scrollTo(page.getByText("수업설계역량", { exact: true }).first(), 300);
  await shot("18-exam-gg-times", page.locator('button:has-text("실전 시작") >> visible=true'));

  // 실전: 구상 → 수업설계역량 → 수업실연 (시계를 앞당겨 찍음)
  await page.locator('button:has-text("실전 시작") >> visible=true').click();
  await page.locator('[role=timer][aria-label="남은 구상 시간"]').first().waitFor({ timeout: 15_000 });
  await page.clock.fastForward("07:21");
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot("19-planning", page.locator('button:has-text("구상 끝") >> visible=true').first());
  await page.locator('button:has-text("구상 끝") >> visible=true').first().click();
  await page.locator('button:has-text("녹화 종료") >> visible=true').waitFor({ timeout: 20_000 });
  await page.waitForTimeout(2500);
  await shot("20-rec-design");
  await page.clock.fastForward("04:57");
  await page.waitForTimeout(1500);
  await shot("21-rec-lesson");
  await page.locator('button:has-text("그만두기") >> visible=true').first().click().catch(() => {});
  await page.waitForTimeout(800);

  fs.writeFileSync(path.join(OUT, "taps.json"), JSON.stringify(taps, null, 1));
  await ctx.close();
} finally {
  await browser.close();
  app.kill();
  await fake.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
}
console.log(`→ ${OUT}`);
