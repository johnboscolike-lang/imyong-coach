#!/usr/bin/env node
// 앱 아이콘(1024px PNG) 만들기 — electron-builder가 맥(icns)·윈도(ico)용으로 바꿔 씀. sharp는 Next에 이미 들어 있음.
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "package.json"));
const sharp = require("sharp");
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6366f1"/><stop offset="1" stop-color="#4338ca"/></linearGradient></defs>
  <rect x="64" y="64" width="896" height="896" rx="200" fill="url(#g)"/>
  <path d="M512 250 L842 400 L512 550 L182 400 Z" fill="#fff"/>
  <path d="M322 470 V640 C322 700 412 760 512 760 C612 760 702 700 702 640 V470 L512 556 Z" fill="#e0e7ff"/>
  <rect x="790" y="410" width="26" height="230" rx="13" fill="#fff"/>
  <circle cx="803" cy="660" r="34" fill="#fbbf24"/>
</svg>`;
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "build", "icon.png");
await sharp(Buffer.from(svg)).resize(1024, 1024).png().toFile(out);
console.log("wrote", out);
