#!/usr/bin/env node
// 포장된 데스크톱 앱 점검 (Playwright의 Electron 지원):
//  1) 처음 켜면 'AI 연결' 마법사가 뜨는지  2) 모의 엔진(GEMINI_MOCK=1)으로 샘플 문항 → 영상 → 분석 → 리포트
// 사용: node desktop/scripts/smoke.mjs "<앱 실행 파일 경로>" [스크린샷 폴더]
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..", "..");
const require = createRequire(path.join(root, "package.json"));
const { _electron: electron } = require("playwright");

const exe = process.argv[2];
const shots = process.argv[3] ?? path.join(root, "e2e", ".output", "desktop-smoke");
if (!exe || !fs.existsSync(exe)) throw new Error(`앱 실행 파일이 없어요: ${exe}`);
fs.mkdirSync(shots, { recursive: true });
const video = path.join(root, "e2e", ".assets", "test-40s.mp4");

async function run(label, env, steps) {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), "imyong-smoke-"));
  const app = await electron.launch({ executablePath: exe, args: [`--user-data-dir=${userData}`], env: { ...process.env, ...env } });
  try {
    const win = await app.firstWindow();
    await win.waitForURL(/127\.0\.0\.1:\d+\//, { timeout: 90_000 });
    try {
      await steps(win);
    } catch (err) {
      await win.screenshot({ path: path.join(shots, `fail-${label.replace(/\s+/g, "_")}.png`) }).catch(() => {});
      console.log("url:", win.url(), "\n", (await win.locator("body").innerText().catch(() => "")).slice(0, 400));
      throw err;
    }
    console.log(`✓ ${label}`);
  } finally {
    await app.close();
    fs.rmSync(userData, { recursive: true, force: true });
  }
}

// 화면 표시 여부(visible) 대신 문서 내용으로 확인·클릭 — 점검 환경에서는 Electron 창이 그려지지 않을 수 있음
const hasText = (win, text, timeout = 60_000) => win.waitForFunction((t) => document.body.innerText.includes(t), text, { timeout });
const clickText = (win, selector, text) =>
  win.evaluate(
    ([sel, t]) => {
      const el = [...document.querySelectorAll(sel)].find((e) => e.textContent.includes(t));
      if (!el) throw new Error(`없음: ${t}`);
      el.click();
    },
    [selector, text],
  );

await run("처음 켜면 AI 연결 마법사", { GEMINI_MOCK: "", GEMINI_API_KEY: "" }, async (win) => {
  await hasText(win, "AI를 어떻게 연결할까요?");
  for (const t of ["ChatGPT 구독으로 로그인", "OpenRouter로 로그인 (Claude 등)", "API 키 붙여넣기", "내 PC의 무료 모델"]) await hasText(win, t, 5000);
  await win.screenshot({ path: path.join(shots, "1-wizard.png") }).catch(() => {});
});

await run("모의 엔진으로 샘플 연습 → 리포트", { GEMINI_MOCK: "1" }, async (win) => {
  await hasText(win, "샘플 문항으로 시작");
  await clickText(win, "button", "샘플 문항으로 시작");
  await win.setInputFiles('input[type=file][accept^="video"]', video);
  await hasText(win, "test-40s.mp4");
  await clickText(win, "button", "AI 분석 시작");
  await win.waitForURL("**/report");
  await hasText(win, "분석 완료", 240_000);
  await win.screenshot({ path: path.join(shots, "2-report.png") }).catch(() => {});
});
console.log(`스크린샷: ${shots}`);
