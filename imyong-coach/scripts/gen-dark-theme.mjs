#!/usr/bin/env node
// 어두운 화면(다크 모드) 색: Tailwind 색 변수를 Radix Colors(WCAG 대비를 맞춘 공개 색 체계, MIT)의 다크 단계로 바꿔 끼웁니다.
// 화면 코드는 그대로 두고 색 변수만 바뀌므로 모든 화면이 한 번에 어두워집니다.  실행: node scripts/gen-dark-theme.mjs
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const radix = require("@radix-ui/colors");
const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, "..", "src", "app", "theme-dark.css");

// Tailwind 단계 → Radix 단계 (1~2 배경, 3~5 요소 배경, 6~8 테두리, 9~10 채운 색, 11~12 글자)
const NEUTRAL = { 50: 1, 100: 3, 200: 6, 300: 7, 400: 10, 500: 11, 600: 11, 700: 12, 800: 12, 900: 12, 950: 12 };
const ACCENT = { 50: 3, 100: 4, 200: 6, 300: 7, 400: 8, 500: 9, 600: 9, 700: 11, 800: 11, 900: 12, 950: 12 };
const MAP = { slate: ["slate", NEUTRAL], indigo: ["indigo", ACCENT], emerald: ["jade", ACCENT], rose: ["ruby", ACCENT], amber: ["amber", ACCENT], sky: ["sky", ACCENT] };

const vars = [];
for (const [tw, [rx, steps]] of Object.entries(MAP)) {
  const scale = radix[`${rx}Dark`];
  for (const [step, r] of Object.entries(steps)) vars.push(`  --color-${tw}-${step}: ${scale[`${rx}${r}`]};`);
}
const surface = radix.slateDark.slate2;
// 카드 배경(bg-white)만 어두운 면으로 — 버튼 위 흰 글자(text-white)는 그대로 흰색
const whiteBg = [
  [".bg-white", "1"],
  [".bg-white\\/80", "0.8"],
  [".bg-white\\/85", "0.85"],
  [".bg-white\\/90", "0.9"],
  [".bg-white\\/95", "0.95"],
  [".hover\\:bg-white:hover", "1"],
  [".focus\\:bg-white:focus", "1"],
];
// 흰 글자를 올리는 진한 버튼·띠(bg-*-600~900): 다크에서도 흰 글자 대비가 4.5:1 이상 되도록 따로 지정
const d = (scale, step) => radix[`${scale}Dark`][`${scale}${step}`];
const l = (scale, step) => radix[scale][`${scale}${step}`];
const solid = [
  [".hover\\:bg-indigo-700:hover", d("indigo", 10)],
  [".bg-slate-900", d("slate", 5)],
  [".bg-slate-800", d("slate", 5)],
  [".hover\\:bg-slate-800:hover", d("slate", 6)],
  [".bg-slate-700", d("slate", 6)],
  [".hover\\:bg-slate-700:hover", d("slate", 7)],
  [".hover\\:bg-rose-700:hover", d("ruby", 10)],
  [".bg-amber-700", l("amber", 11)],
  [".hover\\:bg-amber-800:hover", l("amber", 12)],
  [".hover\\:bg-amber-600:hover", l("amber", 11)],
  [".bg-sky-600", l("sky", 11)],
];
const block = (sel) => `${sel} {
  color-scheme: dark;
  --surface: ${surface};
${vars.join("\n")}
}
${whiteBg.map(([c, a]) => `${sel} ${c} { background-color: color-mix(in oklab, var(--surface) ${Number(a) * 100}%, transparent); }`).join("\n")}
${solid.map(([c, v]) => `${sel} ${c} { background-color: ${v}; }`).join("\n")}`;

// 화면에서만 (인쇄·PDF는 항상 밝은 색)
const css = `/* 자동 생성: node scripts/gen-dark-theme.mjs — 직접 고치지 마세요 (Radix Colors ${require("@radix-ui/colors/package.json").version}, MIT) */
@media screen {
${block(':root[data-theme="dark"]').replace(/^/gm, "  ")}
}
@media screen and (prefers-color-scheme: dark) {
${block(':root:not([data-theme="light"])').replace(/^/gm, "  ")}
}
`;
fs.writeFileSync(out, css);
console.log(`wrote ${path.relative(process.cwd(), out)} (${vars.length} colors)`);
