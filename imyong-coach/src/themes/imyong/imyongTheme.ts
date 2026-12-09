/**
 * 임용 코치 테마 (Astryx neutral 확장) — 차분하고 믿음직한 교실 느낌: 남색 강조, 한글은 Pretendard.
 * 앱의 Tailwind 색(globals.css의 남색 indigo-*, theme-dark.css의 어두운 단계)과 같은 값이라 두 체계가 한 화면처럼 보입니다.
 * 고친 뒤 `npx astryx theme build src/themes/imyong/imyongTheme.ts`
 */
import { defineTheme } from "@astryxdesign/core/theme";
import { neutralTheme } from "@astryxdesign/theme-neutral";

const FONT = "'Pretendard Variable', Pretendard, 'Apple SD Gothic Neo', 'Malgun Gothic', system-ui, sans-serif";

export const imyongTheme = defineTheme({
  name: "imyong",
  extends: neutralTheme,
  tokens: {
    // [밝게, 어둡게] — 남색. 밝게: 흰 글자 대비 8:1, 어둡게: 검은 글자(#111) 대비 8:1
    "--color-accent": ["#284795", "#9eb1ff"],
    "--color-accent-muted": ["#dce4f5", "#1d2e62"],
    "--color-text-accent": ["#1f3a7d", "#9eb1ff"],
    "--color-icon-accent": ["#284795", "#9eb1ff"],
    // 바탕·글자·선: 앱의 slate 단계와 같게
    "--color-background-body": ["#f8fafc", "#111113"],
    "--color-background-surface": ["#ffffff", "#18191b"],
    "--color-background-card": ["#ffffff", "#18191b"],
    "--color-background-popover": ["#ffffff", "#18191b"],
    "--color-background-muted": ["#f1f5f9", "#212225"],
    "--color-text-primary": ["#0f172a", "#edeef0"],
    "--color-text-secondary": ["#475569", "#b0b4ba"],
    "--color-border": ["#e2e8f0", "#363a3f"],
    "--radius-container": "1rem",
    "--font-family-body": FONT,
    "--font-family-heading": FONT,
  },
});
