/**
 * 임용 코치 테마 (Astryx neutral 확장) — 차분하고 믿음직한 교실 느낌: 남색(indigo) 강조, 한글은 Pretendard.
 * 고친 뒤 `npx astryx theme build src/themes/imyong/imyongTheme.ts` → `npx astryx theme add imyong`
 */
import { defineTheme } from "@astryxdesign/core/theme";
import { neutralTheme } from "@astryxdesign/theme-neutral";

export const imyongTheme = defineTheme({
  name: "imyong",
  extends: neutralTheme,
  tokens: {
    // [밝게, 어둡게] — 기존 화면(Tailwind indigo-600/400)과 같은 색, 흰 글자 대비 4.5:1 이상
    "--color-accent": ["#4f46e5", "#818cf8"],
    "--font-family-body": "'Pretendard Variable', Pretendard, 'Apple SD Gothic Neo', 'Malgun Gothic', system-ui, sans-serif",
    "--font-family-heading": "'Pretendard Variable', Pretendard, 'Apple SD Gothic Neo', 'Malgun Gothic', system-ui, sans-serif",
  },
});
