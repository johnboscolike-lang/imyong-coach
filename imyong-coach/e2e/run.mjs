#!/usr/bin/env node
// 자동 점검 실행기
//   npm run e2e                     전체 (필요하면 빌드 → 가짜 Gemini + 실사용 모드 서버 → 모든 점검)
//   npm run e2e -- history sync     이름에 'history'나 'sync'가 들어간 점검만
//   npm run e2e -- --no-build       빌드 확인 건너뛰기
// 실제 Gemini·API 키는 쓰지 않습니다 (가짜 서버, 비용 없음). 자세한 내용은 e2e/README.md
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ensureAssets } from "./lib/assets.mjs";
import { startFakeGemini } from "./lib/fake-gemini.mjs";
import { createT } from "./lib/harness.mjs";
import { ROOT } from "./lib/load-ts.mjs";

const args = process.argv.slice(2);
const noBuild = args.includes("--no-build");
const filters = args.filter((a) => !a.startsWith("--"));
const APP_PORT = Number(process.env.E2E_APP_PORT || 3100);
const FAKE_PORT = Number(process.env.E2E_FAKE_PORT || 3999);
const OUT_DIR = path.join(ROOT, "e2e", ".output");
const SPEC_TIMEOUT_MS = 10 * 60 * 1000;

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require("playwright"));
} catch {
  console.error("Playwright를 찾지 못했습니다. Claude 클라우드 환경에는 미리 설치되어 있고, 내 컴퓨터에서는");
  console.error("  npm i -D playwright && npx playwright install chromium");
  console.error("으로 설치한 뒤 다시 실행하세요.");
  process.exit(2);
}

const cleanups = [];
async function cleanupAll() {
  while (cleanups.length) await cleanups.pop()().catch(() => {});
}
process.on("SIGINT", async () => {
  await cleanupAll();
  process.exit(130);
});

async function isUp(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(1500) });
    return res.ok;
  } catch {
    return false;
  }
}

function buildIfNeeded() {
  if (noBuild) return;
  const check = spawnSync(process.execPath, ["scripts/build-stamp.mjs", "build-check"], { cwd: ROOT });
  if (check.status === 0) {
    console.log("· 빌드가 최신이라 건너뜁니다.");
    return;
  }
  console.log("· 실사용 모드로 빌드합니다 (1분 정도)…");
  const build = spawnSync(process.execPath, [require.resolve("next/dist/bin/next"), "build"], { cwd: ROOT, stdio: "inherit" });
  if (build.status !== 0) throw new Error("빌드에 실패했습니다.");
  spawnSync(process.execPath, ["scripts/build-stamp.mjs", "build-write"], { cwd: ROOT });
}

async function startApp(fakeUrl) {
  const appUrl = `http://127.0.0.1:${APP_PORT}`;
  if (await isUp(`${appUrl}/api/gemini/config`)) {
    throw new Error(`${APP_PORT}번 포트를 이미 다른 프로그램이 쓰고 있어요. 그 프로그램을 끄거나 E2E_APP_PORT로 다른 포트를 지정하세요.`);
  }
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.rmSync(path.join(OUT_DIR, "data"), { recursive: true, force: true });
  const logFile = fs.openSync(path.join(OUT_DIR, "next-start.log"), "w");
  const child = spawn(process.execPath, [require.resolve("next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", String(APP_PORT)], {
    cwd: ROOT,
    stdio: ["ignore", logFile, logFile],
    env: {
      ...process.env,
      GEMINI_API_KEY: "fake-key",
      GEMINI_BASE_URL: fakeUrl,
      // 목록에 없는 모델을 넣어 두어 '무시하고 기본 모델 사용'도 함께 확인
      GEMINI_MODEL: "gemini-4-argon",
      GEMINI_MOCK: "",
      GEMINI_THINKING_LEVEL: "",
      // 2단계 분석(채점 엔진 OpenAI)도 가짜 서버로
      OPENAI_API_KEY: "fake-openai-key",
      OPENAI_MODEL: "gpt-fake",
      OPENAI_BASE_URL: `${fakeUrl}/v1`,
      APP_MODE: "",
      // 화면에서 저장한 설정·토큰이 섞이지 않게 점검 전용 데이터 폴더
      IMYONG_DATA_DIR: path.join(OUT_DIR, "data"),
      // 새 버전 확인: 가짜 GitHub에 묻고, ZIP으로 받은 것처럼 (저장소 안에서 돌리므로)
      UPDATE_CHECK_URL: fakeUrl,
      UPDATE_INSTALL_KIND: "zip",
    },
  });
  cleanups.push(async () => {
    child.kill("SIGTERM");
    await new Promise((r) => setTimeout(r, 300));
  });
  for (let i = 0; i < 60; i++) {
    if (await isUp(`${appUrl}/api/gemini/config`)) return;
    if (child.exitCode !== null) break;
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`앱 서버가 켜지지 않았어요. ${path.join(OUT_DIR, "next-start.log")}를 확인하세요.`);
}

async function main() {
  const specDir = path.join(ROOT, "e2e", "specs");
  const all = fs
    .readdirSync(specDir)
    .filter((f) => f.endsWith(".mjs"))
    .sort();
  const chosen = filters.length ? all.filter((f) => filters.some((q) => f.includes(q))) : all;
  if (chosen.length === 0) {
    console.error(`해당하는 점검이 없어요. 있는 점검: ${all.join(", ")}`);
    process.exit(2);
  }
  const specs = [];
  for (const file of chosen) specs.push({ file, mod: await import(pathToFileURL(path.join(specDir, file)).href) });
  const needsApp = specs.some((s) => s.mod.needsApp !== false);

  let fakeUrl = "";
  let assets = null;
  let browser = null;
  if (needsApp) {
    if (await isUp(`http://127.0.0.1:${FAKE_PORT}/__log`)) {
      throw new Error(`${FAKE_PORT}번 포트를 이미 쓰고 있어요. 이전 테스트 서버를 끄거나 E2E_FAKE_PORT로 바꾸세요.`);
    }
    assets = await ensureAssets(chromium);
    buildIfNeeded();
    const fake = await startFakeGemini(FAKE_PORT);
    cleanups.push(fake.close);
    fakeUrl = fake.url;
    await startApp(fakeUrl);
    browser = await chromium.launch();
    cleanups.push(() => browser.close());
  }

  const results = [];
  for (const { file, mod } of specs) {
    const name = file.replace(/\.mjs$/, "");
    console.log(`\n▶ ${name}${mod.title ? ` — ${mod.title}` : ""}`);
    if (needsApp) await fetch(`${fakeUrl}/__reset`);
    const t = createT({
      name,
      base: `http://localhost:${APP_PORT}`,
      base127: `http://127.0.0.1:${APP_PORT}`,
      fakeUrl,
      browser,
      chromium,
      assets,
      outDir: OUT_DIR,
    });
    const started = Date.now();
    let error = null;
    let timer;
    try {
      await Promise.race([
        mod.default(t),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error(`시간 초과 (${SPEC_TIMEOUT_MS / 60000}분)`)), SPEC_TIMEOUT_MS);
        }),
      ]);
    } catch (err) {
      error = err;
      console.log(`    ✗ ${err?.message ?? err}`);
      if (err?.stack && !String(err.message).startsWith("FAIL:")) console.log(err.stack.split("\n").slice(1, 6).join("\n"));
    } finally {
      clearTimeout(timer);
      await t.cleanup();
    }
    results.push({ name, ok: !error, sec: (Date.now() - started) / 1000 });
  }

  await cleanupAll();
  console.log("\n결과");
  for (const r of results) console.log(`  ${r.ok ? "✓" : "✗"} ${r.name} (${r.sec.toFixed(0)}초)`);
  const failed = results.filter((r) => !r.ok).length;
  console.log(failed ? `\n${failed}개 실패 · 스크린샷과 서버 로그: e2e/.output/` : `\n모두 통과 (${results.length}개)`);
  process.exit(failed ? 1 : 0);
}

main().catch(async (err) => {
  console.error(`\n${err?.message ?? err}`);
  await cleanupAll();
  process.exit(2);
});
