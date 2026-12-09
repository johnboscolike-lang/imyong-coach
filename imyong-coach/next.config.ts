import type { NextConfig } from "next";

// 데스크톱 앱(Electron)으로 묶을 때만: 서버를 node_modules 없이 실행할 수 있는 한 폴더(.next/standalone)로
const standalone = process.env.NEXT_OUTPUT_STANDALONE === "1";

// 웹판(Vercel): 이 사이트와 AI 회사 주소로만 연결 허용, 다른 사이트의 스크립트·틀(iframe) 금지
const web = process.env.NEXT_PUBLIC_APP_MODE === "web";
const WEB_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "font-src 'self' data:",
  "worker-src 'self' blob:",
  "connect-src 'self' blob: data: https://openrouter.ai https://generativelanguage.googleapis.com https://api.openai.com https://api.anthropic.com https://api.x.ai",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const nextConfig: NextConfig = {
  // 점검용으로 웹판을 따로 빌드할 때만 다른 폴더(e2e/web-smoke.mjs). 보통은 .next
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  ...(web
    ? {
        async headers() {
          return [
            {
              source: "/:path*",
              headers: [
                { key: "Content-Security-Policy", value: WEB_CSP },
                { key: "Referrer-Policy", value: "no-referrer" },
                { key: "X-Content-Type-Options", value: "nosniff" },
                { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=()" },
              ],
            },
          ];
        },
      }
    : {}),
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
