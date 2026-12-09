import type { MetadataRoute } from "next";

/** 홈 화면에 추가(PWA) — 휴대폰에서 앱처럼 열기 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "임용 2차 AI 코치",
    short_name: "임용 코치",
    description: "임용 2차 심층면접·수업실연 연습을 AI 채점표로 피드백",
    lang: "ko",
    start_url: "/",
    display: "standalone",
    background_color: "#f8fafc",
    theme_color: "#284795",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
