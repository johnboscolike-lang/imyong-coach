import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    ".next-web/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // postinstall로 복사되는 ffmpeg.wasm 빌드 산출물
    "public/ffmpeg/**",
    // 데스크톱 앱 빌드 산출물
    "desktop/server/**",
    "desktop/dist/**",
    "desktop/node_modules/**",
    // Astryx CLI가 만드는 테마 산출물·설명 파일
    "src/themes/*/*.d.ts",
    "src/themes/*/*.js",
    "src/themes/*/*.doc.mjs",
  ]),
  // Electron 메인 프로세스 스크립트는 CommonJS
  { files: ["desktop/**/*.cjs"], rules: { "@typescript-eslint/no-require-imports": "off" } },
]);

export default eslintConfig;
