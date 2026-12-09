#!/usr/bin/env node
// 데스크톱 앱에 넣을 서버 준비: Next standalone 빌드 → desktop/server (node_modules 없이 실행되는 한 폴더)
// standalone은 정적 파일(.next/static)·public을 따로 복사해야 함 (Next 문서). 개발자의 .env·데이터는 넣지 않음.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const desktop = path.resolve(here, "..");
const app = path.resolve(desktop, "..");
const out = path.join(desktop, "server");

const npm = process.platform === "win32" ? "npm.cmd" : "npm";
console.log("· Next standalone 빌드…");
execFileSync(npm, ["run", "build"], { cwd: app, stdio: "inherit", env: { ...process.env, NEXT_OUTPUT_STANDALONE: "1" }, shell: process.platform === "win32" });

fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(path.join(app, ".next", "standalone"), out, { recursive: true });
fs.cpSync(path.join(app, ".next", "static"), path.join(out, ".next", "static"), { recursive: true });
fs.cpSync(path.join(app, "public"), path.join(out, "public"), { recursive: true });
fs.cpSync(path.join(app, "assets"), path.join(out, "assets"), { recursive: true });
// 혹시 섞여 들어온 개발용 파일 제거 (키·기록이 앱에 들어가지 않게)
for (const name of fs.readdirSync(out)) {
  if (name.startsWith(".env") || name === ".data" || name === "e2e" || name === "desktop") fs.rmSync(path.join(out, name), { recursive: true, force: true });
}
if (!fs.existsSync(path.join(out, "server.js"))) throw new Error("server.js가 없어요. standalone 빌드를 확인하세요.");
if (!fs.existsSync(path.join(out, "public", "ffmpeg"))) throw new Error("public/ffmpeg가 없어요. imyong-coach에서 npm install(postinstall)을 먼저 실행하세요.");
console.log(`· 서버 준비 완료: ${path.relative(process.cwd(), out)}`);
