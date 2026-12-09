#!/usr/bin/env node
// 웹판(Vercel) 점검: 휴대폰 크기(390px)에서 OpenRouter 로그인(가짜) → 샘플 문항 → 영상 올리기 → 2단계 분석 → 리포트
// 실제 OpenRouter·비용 없음 — 브라우저의 openrouter.ai 요청을 가로채 가짜 응답. 화면 사진은 ../docs/screenshots/web-*.png
//   node e2e/web-smoke.mjs   (웹판을 .next-web에 빌드해 실행)
import { execFileSync, spawn } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { ensureAssets } from "./lib/assets.mjs";
import { importApp, ROOT } from "./lib/load-ts.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const OUT = path.resolve(ROOT, "..", "docs", "screenshots");
const PORT = 3170;
const env = { ...process.env, NEXT_PUBLIC_APP_MODE: "web", NEXT_DIST_DIR: ".next-web", APP_MODE: "", GEMINI_API_KEY: "" };
if (!process.argv.includes("--no-build")) execFileSync(process.execPath, [require.resolve("next/dist/bin/next"), "build"], { cwd: ROOT, env, stdio: "inherit" });
const app = spawn(process.execPath, [require.resolve("next/dist/bin/next"), "start", "-p", String(PORT)], { cwd: ROOT, env, stdio: "ignore" });
const base = `http://localhost:${PORT}`;
for (let i = 0; i < 60; i++) {
  if (await fetch(base).then((r) => r.ok).catch(() => false)) break;
  await new Promise((r) => setTimeout(r, 1000));
}

const { SAMPLE_REPORTS } = await importApp("src/lib/mock/sampleReport.ts");
const sample = structuredClone(SAMPLE_REPORTS.interview);
delete sample.mode;
const perception = { transcript: sample.transcript, observations: [{ start: "00:05", end: "00:20", kind: "시선", note: "카메라를 바라봄" }], setting: "휴대폰 앞 카메라" };
delete sample.transcript;
const calls = [];

const browser = await chromium.launch();
let failed = false;
const check = (ok, msg) => {
  console.log(`${ok ? "✓" : "✗"} ${msg}`);
  if (!ok) failed = true;
};
try {
  const assets = await ensureAssets(chromium);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: "ko-KR" });
  // 가짜 OpenRouter
  await ctx.route("https://openrouter.ai/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    calls.push(`${req.method()} ${url.pathname}`);
    if (url.pathname === "/auth") {
      const back = new URL(url.searchParams.get("callback_url"));
      back.searchParams.set("code", "FAKE-CODE");
      back.searchParams.set("state", url.searchParams.get("state"));
      return route.fulfill({ status: 302, headers: { Location: back.toString() } });
    }
    const cors = { "Access-Control-Allow-Origin": "*", "Content-Type": "application/json" };
    if (url.pathname === "/api/v1/auth/keys") return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ key: "sk-or-v1-fakefakefakefake1234" }) });
    if (url.pathname === "/api/v1/key") return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ data: { usage: 0.42, limit: 10, limit_remaining: 9.58 } }) });
    if (url.pathname === "/api/v1/models") {
      const data = [
        { id: "anthropic/claude-sonnet-5.5", name: "Anthropic: Claude Sonnet 5.5", architecture: { input_modalities: ["text", "image"] } },
        { id: "google/gemini-4-hydrogen", name: "Google: Gemini 4 Hydrogen", architecture: { input_modalities: ["text", "image", "video"] } },
      ];
      return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ data }) });
    }
    if (url.pathname === "/api/v1/chat/completions") {
      const body = JSON.parse(req.postData() ?? "{}");
      const hasVideo = JSON.stringify(body.messages).includes('"video_url"');
      if (hasVideo) return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ choices: [{ message: { content: JSON.stringify(perception) } }], usage: { prompt_tokens: 100, completion_tokens: 50 } }) });
      const text = JSON.stringify(sample);
      const chunks = [];
      for (let i = 0; i < text.length; i += 3000) chunks.push(`data: ${JSON.stringify({ choices: [{ delta: { content: text.slice(i, i + 3000) } }] })}\n\n`);
      chunks.push(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "stop" }], usage: { prompt_tokens: 900, completion_tokens: 400 } })}\n\ndata: [DONE]\n\n`);
      return route.fulfill({ status: 200, headers: { ...cors, "Content-Type": "text/event-stream" }, body: chunks.join("") });
    }
    return route.fulfill({ status: 404, headers: cors, body: "{}" });
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));

  await page.goto(`${base}/`);
  await page.waitForURL("**/setup", { timeout: 30_000 });
  await page.getByRole("heading", { name: "AI를 어떻게 연결할까요?" }).waitFor();
  check(true, "first visit goes to the web setup screen");
  check((await page.getByText("ChatGPT 구독으로 로그인").count()) > 0 && (await page.getByText("PC 앱에서").count()) > 0, "ChatGPT/local marked PC-only");
  await page.screenshot({ path: path.join(OUT, "web-mobile-setup.png") });

  await page.getByText("OpenRouter로 로그인 (Claude 등)", { exact: true }).click(); // 카드를 누름
  await page.getByRole("button", { name: "OpenRouter로 로그인" }).click();
  await page.waitForURL("**/setup?connected=openrouter*", { timeout: 30_000 }).catch(() => {});
  await page.getByText("OpenRouter 연결됨").waitFor({ timeout: 30_000 });
  check(calls.some((c) => c === "POST /api/v1/auth/keys"), "PKCE code exchanged in the browser");
  await page.getByRole("button", { name: "연결 테스트" }).click();
  await page.getByText("남은 한도 $9.58").last().waitFor();
  check(true, "credits shown");
  await page.screenshot({ path: path.join(OUT, "web-mobile-connected.png") });
  const stored = await page.evaluate(() => new Promise((res) => {
    const r = indexedDB.open("imyong-coach-settings");
    r.onsuccess = () => {
      const g = r.result.transaction("kv").objectStore("kv").get("web-keys:data");
      g.onsuccess = () => res(JSON.stringify(g.result ? Object.keys(g.result) : []));
    };
  }));
  check(stored.includes("iv") && stored.includes("data"), "key stored encrypted in IndexedDB");

  await page.getByRole("button", { name: "샘플 문제로 바로 연습하기" }).click();
  await page.waitForURL(`${base}/`);
  await page.setInputFiles('input[type=file][accept^="video"]', assets.video);
  await page.locator("text=test-40s.mp4 >> visible=true").first().waitFor();
  await page.screenshot({ path: path.join(OUT, "web-mobile-home.png") });
  await page.locator('button:has-text("AI 분석 시작") >> visible=true').click();
  await page.waitForURL("**/report");
  await page.getByText("AI 분석 완료").first().waitFor({ timeout: 240_000 });
  check(calls.filter((c) => c === "POST /api/v1/chat/completions").length === 2, "perception + grading went straight to OpenRouter from the browser");
  check((await page.getByText(/채점: 내 OpenRouter 크레딧 \+ 영상 인식: 내 OpenRouter 크레딧/).count()) > 0, "payer shown");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: path.join(OUT, "web-mobile-report.png") });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check(overflow <= 1, `no sideways scroll (${overflow}px)`);
  const manifest = await (await fetch(`${base}/manifest.webmanifest`)).json();
  check(manifest.display === "standalone" && manifest.icons.length >= 2, "PWA manifest");
  const csp = (await fetch(base)).headers.get("content-security-policy") ?? "";
  check(csp.includes("connect-src 'self'") && csp.includes("https://openrouter.ai"), "CSP limits connections to the AI providers");
  check(errors.length === 0, `no page errors ${JSON.stringify(errors)}`);
} finally {
  await browser.close();
  app.kill();
}
console.log(failed ? "실패" : "모두 통과");
process.exit(failed ? 1 : 0);
