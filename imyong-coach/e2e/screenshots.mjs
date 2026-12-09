#!/usr/bin/env node
// 화면 사진 찍기 → ../docs/screenshots/ (README·릴리스용)
//   node e2e/screenshots.mjs        (먼저 npm run build 필요 — 가짜 Gemini + 실사용 모드 서버로 찍음, 비용 없음)
// 컴퓨터(1440px)·휴대폰(390px) × 밝게·어둡게: AI 연결 · 첫 화면 · 실전(구상 타이머) · 리포트 · 기록 · 휴대폰 연결 + 휴대폰 쪽 화면
import { spawn } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { ensureAssets } from "./lib/assets.mjs";
import { startFakeGemini } from "./lib/fake-gemini.mjs";
import { ROOT } from "./lib/load-ts.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const OUT = path.resolve(ROOT, "..", "docs", "screenshots");
const PORT = 3160;
const FAKE = 3998;
fs.mkdirSync(OUT, { recursive: true });

const fake = await startFakeGemini(FAKE);
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "imyong-shots-"));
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
const VIEWS = { desktop: { width: 1440, height: 900 }, mobile: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } };
const shot = async (page, name) => {
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: false });
  console.log("·", name);
};

try {
  for (const scheme of ["light", "dark"]) {
    for (const [view, vp] of Object.entries(VIEWS)) {
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, ...(vp.isMobile ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), colorScheme: scheme, locale: "ko-KR", permissions: ["camera", "microphone"] });
      // 맥의 헤드리스 Chromium은 가짜 카메라 플래그가 있어도 getUserMedia가 끝나지 않을 때가 있어, 화면 사진용으로만 캔버스 영상으로 대신함
      await ctx.addInitScript(() => {
        navigator.mediaDevices.getUserMedia = async () => {
          const c = Object.assign(document.createElement("canvas"), { width: 640, height: 360 });
          c.getContext("2d").fillRect(0, 0, 640, 360);
          const audio = new AudioContext().createMediaStreamDestination().stream;
          return new MediaStream([...c.captureStream(15).getVideoTracks(), ...audio.getAudioTracks()]);
        };
      });
      const page = await ctx.newPage();
      const p = `${view}-${scheme}`;

      await page.goto(`${base}/setup`);
      await page.getByText("AI를 어떻게 연결할까요?").waitFor();
      await page.getByText("API 키 붙여넣기", { exact: true }).click(); // 카드를 누름 (라디오는 카드 안에 숨어 있음)
      await shot(page, `${p}-setup`);

      await page.goto(`${base}/`);
      await page.getByRole("button", { name: "샘플 문항으로 시작" }).click();
      await page.setInputFiles('input[type=file][accept^="video"]', assets.video);
      await page.locator("text=test-40s.mp4 >> visible=true").first().waitFor();
      await shot(page, `${p}-home`);

      await page.locator('button:has-text("AI 분석 시작") >> visible=true').click();
      await page.waitForURL("**/report");
      await page.getByText("AI 분석 완료").first().waitFor({ timeout: 180_000 });
      await page.evaluate(() => window.scrollTo(0, 0));
      await shot(page, `${p}-report`);
      // 문항별 평가(두괄식·꼬리 질문)
      const tab = page.getByRole("tab", { name: "문항별" });
      if (await tab.count()) {
        await tab.first().click();
        await page.getByText("예상 꼬리 질문").first().scrollIntoViewIfNeeded();
        await shot(page, `${p}-report-questions`);
      }

      // 실전 모드는 화면 안 이동으로 (입력한 샘플 문항이 유지되게)
      await page.evaluate(() => document.querySelector('a[href="/exam"]')?.click());
      await page.waitForURL("**/exam");
      const start = page.locator('button:has-text("실전 시작") >> visible=true');
      await start.waitFor();
      if (await start.isEnabled()) {
        await start.click();
        await page.locator('[role=timer][aria-label="남은 구상 시간"]').waitFor({ timeout: 15_000 }).catch(() => {});
        await shot(page, `${p}-exam-prep`);
        await page.locator('button:has-text("그만두기") >> visible=true').first().click().catch(() => {});
      }

      await page.goto(`${base}/history`);
      await page.waitForTimeout(1200);
      await shot(page, `${p}-history`);

      // 휴대폰 연결 켜기(화면 버튼과 같은 요청)
      await fetch(`${base}/api/companion`, { method: "POST", headers: { "Content-Type": "application/json", Origin: base }, body: JSON.stringify({ action: "enable" }) });
      await page.goto(`${base}/phone`);
      await page.getByAltText("휴대폰 연결 QR 코드").waitFor({ timeout: 15_000 }).catch(() => {});
      await shot(page, `${p}-phone`);
      await ctx.close();
    }

    // 휴대폰 쪽 화면 (같은 Wi-Fi로 QR을 찍었을 때)
    const status = await (await fetch(`${base}/api/companion`, { headers: { Host: `localhost:${PORT}` } })).json();
    if (status.url) {
      const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, colorScheme: scheme, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148" });
      const pp = await phone.newPage();
      await pp.goto(status.url);
      await pp.getByText("답변을 찍어 PC로 보내기").waitFor();
      await shot(pp, `phone-companion-${scheme}`);
      await phone.close();
      await fetch(`${base}/api/companion`, { method: "POST", headers: { "Content-Type": "application/json", Origin: base }, body: JSON.stringify({ action: "newCode" }) });
    }
  }
} finally {
  await fetch(`${base}/api/companion`, { method: "POST", headers: { "Content-Type": "application/json", Origin: base }, body: JSON.stringify({ action: "disable" }) }).catch(() => {});
  await browser.close();
  app.kill();
  await fake.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
}
console.log(`→ ${OUT}`);
