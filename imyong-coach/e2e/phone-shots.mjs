#!/usr/bin/env node
// 휴대폰 화면 사진 (디자인 점검·README 휴대폰 갤러리용) — 먼저 npm run build
//   node e2e/phone-shots.mjs                          → ../docs/screenshots/phone/ (390px 밝게·어둡게)
//   node e2e/phone-shots.mjs --out /tmp/qa --widths 360,390,430 --screens home,exam
//   v1.4 화면: problems(문제 보관함) · webcam(웹캠 녹화) · progress(진행 카드) · practice(다시 연습)
//   v1.5 화면: prep(경기 중등특수 실연 준비 → 경기형 실전 → 수업설계역량 녹화)
// 가짜 Gemini + 실사용 모드 서버, 기록은 최근 5주에 흩어진 샘플 기록을 불러와서 찍음 (비용 없음)
import { spawn } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { historyFile, importHistory } from "./lib/app.mjs";
import { ensureAssets } from "./lib/assets.mjs";
import { startFakeGemini } from "./lib/fake-gemini.mjs";
import { ROOT, importApp } from "./lib/load-ts.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : dflt;
};
const OUT = path.resolve(arg("out", path.resolve(ROOT, "..", "docs", "screenshots", "phone")));
const WIDTHS = arg("widths", "390").split(",").map(Number);
const SCHEMES = arg("schemes", "light,dark").split(",");
const SCREENS = new Set(arg("screens", "home,sheet,exam,recording,report,history,problems,webcam,progress,practice,prep").split(","));
const PORT = 3161;
const FAKE = 3997;
fs.mkdirSync(OUT, { recursive: true });

/** 최근 5주 동안 띄엄띄엄 한 연습 기록 (달력·연속 연습일·추이용) */
async function sampleHistory() {
  const { SAMPLE_REPORTS } = await importApp("src/lib/mock/sampleReport.ts");
  const days = [34, 33, 30, 27, 26, 22, 20, 19, 15, 13, 12, 12, 8, 6, 5, 3, 2, 1, 0];
  const now = new Date();
  return historyFile(
    days.map((ago, k) => {
      const mode = k % 3 === 2 ? "interview" : "demo";
      const report = structuredClone(SAMPLE_REPORTS[mode]);
      let j = 0;
      for (const crits of Object.values(report.scores))
        for (const cs of Object.values(crits)) cs.score = Math.max(1, Math.min(5, 2 + ((j++ + k) % 3) + (k > 10 ? 1 : 0)));
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ago, 19, 30 - k);
      const createdAt = d.toISOString();
      return { id: `shot-${k}`, version: 1, createdAt, updatedAt: createdAt, mode, title: `${mode === "demo" ? "수업실연" : "심층면접"} 연습 ${k + 1}`, promptText: "샘플", durationSec: 540, report, meta: null, hasVideo: false };
    }),
  );
}

const fake = await startFakeGemini(FAKE);
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "imyong-phone-"));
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
const assets = await ensureAssets(chromium);

try {
  for (const width of WIDTHS) {
    for (const scheme of SCHEMES) {
      const ctx = await browser.newContext({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, colorScheme: scheme, locale: "ko-KR", permissions: ["camera", "microphone"] });
      await ctx.addInitScript(() => {
        // 헤드리스에서 가짜 카메라가 끝나지 않을 때가 있어 캔버스 영상 + 소리(사인파)로 대신
        navigator.mediaDevices.getUserMedia = async () => {
          const c = Object.assign(document.createElement("canvas"), { width: 360, height: 640 });
          const g = c.getContext("2d");
          g.fillStyle = "#334155";
          g.fillRect(0, 0, 360, 640);
          const ac = new AudioContext();
          const osc = ac.createOscillator();
          const dest = ac.createMediaStreamDestination();
          osc.connect(dest);
          osc.start();
          return new MediaStream([...c.captureStream(15).getVideoTracks(), ...dest.stream.getAudioTracks()]);
        };
      });
      const page = await ctx.newPage();
      const p = `${width}-${scheme}`;
      const shot = async (name, opts = {}) => {
        await page.waitForTimeout(500);
        await page.screenshot({ path: path.join(OUT, `${name}-${p}.png`), fullPage: false, ...opts });
        console.log("·", `${name}-${p}`);
      };

      await page.goto(`${base}/history`);
      await importHistory(page, historyPath);
      await page.getByText("새 기록").first().waitFor();

      if (SCREENS.has("history")) {
        await page.goto(`${base}/history`);
        await page.waitForTimeout(1000);
        await shot("history");
        const cal = page.locator("#practice-calendar");
        if (await cal.count()) {
          await cal.scrollIntoViewIfNeeded();
          await shot("history-calendar");
        }
      }

      if (SCREENS.has("report")) {
        await page.goto(`${base}/history`);
        await page.getByRole("button", { name: "열기" }).filter({ visible: true }).first().click();
        await page.waitForURL("**/report");
        await page.waitForTimeout(800);
        await shot("report");
        await page.evaluate(() => window.scrollBy(0, 900));
        await shot("report-scrolled");
      }

      await page.goto(`${base}/`);
      await page.getByRole("button", { name: "샘플 문항으로 시작" }).click();
      if (SCREENS.has("home")) {
        await page.evaluate(() => window.scrollTo(0, 0));
        await shot("home");
        await page.setInputFiles('input[type=file][accept^="video"]', assets.video);
        await page.locator("text=test-40s.mp4 >> visible=true").first().waitFor();
        await shot("home-ready");
        const quick = page.getByRole("group", { name: /빠른 선택|빠르게 고르기/ }).first();
        if (await quick.count()) {
          await quick.scrollIntoViewIfNeeded();
          await shot("home-time");
        }
      }
      if (SCREENS.has("sheet")) {
        const trigger = page.locator("[data-sheet-trigger] >> visible=true").first();
        if (await trigger.count()) {
          await trigger.click();
          await page.getByRole("dialog").first().waitFor();
          await page.waitForTimeout(400);
          await shot("sheet");
          await page.keyboard.press("Escape");
        }
      }

      const btn = (name) => page.getByRole("button", { name, exact: true }).filter({ visible: true }).first();
      const sheet = () => page.locator("dialog[open], [role=dialog]").filter({ visible: true }).last();
      if (SCREENS.has("problems")) {
        await page.goto(`${base}/`);
        await page.getByRole("button", { name: "샘플 문항으로 시작" }).click();
        await btn("이 문제 보관하기").scrollIntoViewIfNeeded();
        await page.evaluate(() => window.scrollBy(0, -120));
        await shot("problems");
        await btn("이 문제 보관하기").click();
        await sheet().waitFor();
        await shot("problems-save");
        await sheet().getByRole("button", { name: "보관하기", exact: true }).click();
        await page.locator("text=을(를) 저장했어요.").filter({ visible: true }).waitFor();
        await btn("다른 문제").click();
        await sheet().waitFor();
        await shot("problems-list");
        await sheet().getByRole("button", { name: /삭제$/ }).first().click();
        await page.locator("dialog[open], [role=dialog], [role=alertdialog]").filter({ hasText: "지울까요?" }).filter({ visible: true }).waitFor();
        await shot("problems-confirm");
        await page.locator("dialog[open], [role=dialog], [role=alertdialog]").filter({ hasText: "지울까요?" }).filter({ visible: true }).getByRole("button", { name: "취소", exact: true }).click();
        await page.keyboard.press("Escape");
      }
      if (SCREENS.has("webcam")) {
        await page.goto(`${base}/`);
        await page.getByRole("tab", { name: /웹캠 녹화/ }).filter({ visible: true }).click();
        await btn("카메라 켜기").click();
        await btn("녹화 시작").waitFor();
        await page.locator("video").filter({ visible: true }).first().scrollIntoViewIfNeeded();
        await shot("webcam");
        await btn("녹화 시작").click();
        await btn("녹화 종료").waitFor({ timeout: 15_000 });
        await page.waitForTimeout(1500);
        await shot("webcam-recording");
        await btn("녹화 종료").click();
        await btn("다시 녹화").waitFor({ timeout: 15_000 });
        await btn("다시 녹화").scrollIntoViewIfNeeded();
        await shot("webcam-done");
      }
      if (SCREENS.has("progress") || SCREENS.has("practice")) {
        await page.goto(`${base}/`);
        await page.setInputFiles('input[type=file][accept^="video"]', assets.video);
        await page.locator("text=test-40s.mp4 >> visible=true").first().waitFor();
        await fetch(`${fake.url}/__mode/slow`);
        await btn("AI 분석 시작").click();
        await page.waitForURL("**/report");
        const card = page.locator("[role=status]").filter({ hasText: "분석 진행 중" });
        await card.waitFor({ timeout: 60_000 });
        await card.scrollIntoViewIfNeeded();
        await page.waitForTimeout(1500);
        if (SCREENS.has("progress")) await shot("progress");
        await page.locator("text=AI 분석 완료").first().waitFor({ timeout: 180_000 });
        await fetch(`${fake.url}/__reset`);
        if (SCREENS.has("progress")) {
          await page.locator("text=AI 분석 완료").first().scrollIntoViewIfNeeded();
          await page.evaluate(() => window.scrollBy(0, 200));
          await shot("progress-done");
          const more = page.getByRole("button", { name: "분석 결과 더 보기" }).filter({ visible: true });
          if (await more.count()) {
            await more.click();
            await page.waitForTimeout(500);
            await shot("progress-menu");
            await page.keyboard.press("Escape");
          }
        }
        if (SCREENS.has("practice")) {
          await page.getByRole("tab", { name: /구간 피드백/ }).filter({ visible: true }).first().click();
          await page.getByRole("button", { name: "이 장면 다시 연습" }).filter({ visible: true }).first().click();
          await page.waitForURL("**/practice");
          await page.waitForTimeout(800);
          await shot("practice");
          await page.getByRole("tab", { name: "파일로 올리기" }).click();
          await page.setInputFiles('input[type=file][accept^="video"]', assets.video);
          await page.locator('video[aria-label="이번 연습 영상"]').waitFor();
          await page.locator('video[aria-label="이번 연습 영상"]').scrollIntoViewIfNeeded();
          await shot("practice-ready");
          await btn("AI로 확인하기").click();
          await page.locator('section[aria-label="확인 결과"]').waitFor({ timeout: 120_000 });
          await page.locator('section[aria-label="확인 결과"]').scrollIntoViewIfNeeded();
          await shot("practice-result");
        }
      }

      if (SCREENS.has("exam") || SCREENS.has("recording")) {
        await page.evaluate(() => document.querySelector('a[href="/exam"]')?.click());
        await page.waitForURL("**/exam");
        await page.waitForTimeout(600);
        await shot("exam-setup");
        const start = page.locator('button:has-text("실전 시작") >> visible=true');
        if (await start.isEnabled()) {
          await start.click();
          await page.locator('[role=timer][aria-label="남은 구상 시간"]').first().waitFor({ timeout: 15_000 });
          await shot("exam");
          await page.evaluate(() => window.scrollBy(0, 400));
          await shot("exam-scrolled");
          if (SCREENS.has("recording")) {
            await page.locator('button:has-text("구상 끝") >> visible=true').first().click();
            await page.locator('button:has-text("녹화 종료") >> visible=true').waitFor({ timeout: 20_000 });
            await page.waitForTimeout(3000);
            await shot("recording");
          }
          await page.locator('button:has-text("그만두기") >> visible=true').first().click().catch(() => {});
        }
      }
      if (SCREENS.has("prep")) {
        const tab = (name) => page.getByRole("tab", { name }).filter({ visible: true }).first();
        await page.goto(`${base}/prep`);
        await page.getByRole("heading", { name: "경기 중등특수 수업실연 준비" }).waitFor();
        await shot("prep");
        await tab(/말하기 틀/).click();
        await shot("prep-frame");
        await tab(/카드/).click();
        await page.getByRole("button", { name: "핵심어 보기" }).waitFor();
        await shot("prep-cards");
        await page.getByRole("button", { name: "핵심어 보기" }).click();
        await shot("prep-cards-revealed");
        await tab(/이해/).click();
        await page.locator("details summary").first().click();
        await shot("prep-understand");
        await tab(/연습 문항/).click();
        await page.getByRole("button", { name: /키오스크/ }).click();
        await page.waitForTimeout(300);
        await shot("prep-problems");
        await page.getByRole("button", { name: "경기형 실전으로 녹화" }).click();
        await page.waitForURL("**/exam");
        await page.waitForTimeout(600);
        await shot("exam-gg");
        await page.evaluate(() => window.scrollBy(0, 500));
        await shot("exam-gg-scrolled");
        await page.locator('button:has-text("실전 시작") >> visible=true').click();
        await page.locator('button:has-text("구상 끝") >> visible=true').first().click();
        await page.locator('button:has-text("녹화 종료") >> visible=true').waitFor({ timeout: 20_000 });
        await page.waitForTimeout(3000);
        await shot("recording-gg");
        await page.locator('button:has-text("그만두기") >> visible=true').first().click().catch(() => {});
      }
      await ctx.close();
    }
  }
} finally {
  await browser.close();
  app.kill();
  await fake.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
}
console.log(`→ ${OUT}`);
