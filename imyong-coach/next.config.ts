import type { NextConfig } from "next";

// 데스크톱 앱(Electron)으로 묶을 때만: 서버를 node_modules 없이 실행할 수 있는 한 폴더(.next/standalone)로
const standalone = process.env.NEXT_OUTPUT_STANDALONE === "1";

const nextConfig: NextConfig = {
  ...(standalone
    ? {
        output: "standalone" as const,
        // 네이티브 모듈(sharp)을 묶지 않음 — 한 번 빌드로 맥 arm64·x64 모두 동작, 이미지 최적화는 로컬 앱에 필요 없음
        images: { unoptimized: true },
        outputFileTracingExcludes: { "*": ["node_modules/@img/**", "node_modules/sharp/**", ".data/**", "e2e/**", "desktop/**", ".env*"] },
      }
    : {}),
  // 프로그램을 준비(빌드·개발 서버 시작)한 시각 — '오류 정보 복사'에 넣어 어떤 버전인지 알 수 있게
  env: { APP_BUILT_AT: new Date().toISOString() },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
