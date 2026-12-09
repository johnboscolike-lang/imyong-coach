import type { Metadata, Viewport } from "next";
// 맨 먼저: globals.css의 겹(@layer) 순서 선언이 다른 CSS(Astryx 테마 등)보다 앞서야 함
import "./globals.css";
import { AppHeader } from "@/components/layout/AppHeader";
import { AstryxTheme } from "@/components/layout/AstryxTheme";
import { AuthGate } from "@/components/layout/AuthGate";
import { MobileTabBar } from "@/components/layout/MobileTabBar";
import { ServiceWorker } from "@/components/layout/ServiceWorker";
import { THEME_BOOT } from "@/components/layout/ThemeToggle";
import { RecoveryWatcher } from "@/components/layout/RecoveryWatcher";
import { UnloadGuard } from "@/components/layout/UnloadGuard";
import { UpdateNotice } from "@/components/layout/UpdateNotice";
// Pretendard 글꼴을 프로그램 안에 포함 (인터넷 없이 동작, 화면에 나온 글자 조각만 불러옴 · SIL OFL 1.1)
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
// Astryx(Meta 오픈소스 디자인 시스템) 컴포넌트 스타일 — 기존 Tailwind 화면과 함께 (reset.css는 Tailwind preflight와 겹쳐 쓰지 않음)

export const metadata: Metadata = {
  title: "임용 2차 AI 코치",
  appleWebApp: { capable: true, title: "임용 코치", statusBarStyle: "default" },
  icons: { apple: "/icons/apple-touch-icon.png" },
  description:
    "심층면접·수업실연 연습 영상을 AI로 분석하고 피드백을 받는 로컬 웹 도구",
};

/** 휴대폰: 노치·홈 표시줄까지 화면을 쓰고(safe-area로 여백), 주소창·상태 표시줄 색을 머리글과 같게(틈이 보이지 않게) */
export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#17181a" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className="h-full antialiased" suppressHydrationWarning>
      <head>
        {/* 저장된 화면 밝기를 첫 그림 전에 (깜빡임 방지) */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body className="flex min-h-full flex-col">
        <AstryxTheme>
          {/* 키보드로 쓸 때: 첫 Tab에 나타나, 머리글 링크를 모두 지나지 않고 바로 본문으로 */}
          <a
            href="#main"
            className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-indigo-700 focus:shadow-lg focus:ring-2 focus:ring-indigo-500"
          >
            본문으로 바로 가기
          </a>
          <AppHeader />
          <UpdateNotice />
          <UnloadGuard />
          <RecoveryWatcher />
          <main id="main" tabIndex={-1} className="flex-1 outline-none">
            <AuthGate>{children}</AuthGate>
          </main>
          <MobileTabBar />
          <ServiceWorker />
        </AstryxTheme>
      </body>
    </html>
  );
}
