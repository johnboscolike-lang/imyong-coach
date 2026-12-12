import Link from "next/link";
import { CircleHelp, GraduationCap, Plug, Smartphone, Timer } from "lucide-react";
import { AccountMenu } from "@/components/layout/AuthGate";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { IS_WEB } from "@/lib/web/mode";
import { FolderSyncBadge } from "@/components/layout/FolderSyncBadge";
import { NavLink } from "@/components/layout/NavLink";

export function AppHeader() {
  return (
    <header className="app-header sticky top-0 z-30 border-b border-slate-200 bg-white/85 backdrop-blur print:hidden">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" className="flex min-w-0 items-center gap-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-indigo-600 text-white">
            <GraduationCap className="size-5" aria-hidden />
          </span>
          {/* 휴대폰에서는 글자가 잘려 '임'만 보이므로 로고만 (이름은 화면 읽기용으로 남김) */}
          <span className="sr-only truncate font-semibold tracking-tight sm:not-sr-only">임용 2차 AI 코치</span>
          <span className="hidden rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600 sm:inline">
            심층면접 · 수업실연
          </span>
        </Link>
        <nav className="flex shrink-0 items-center gap-1 text-sm">
          <FolderSyncBadge />
          {/* 휴대폰에서는 아래 탭 막대가 주요 화면을 맡음 */}
          <span className="hidden sm:contents">
            <NavLink href="/">새 분석</NavLink>
            <NavLink href="/exam">
              <Timer className="size-4 sm:hidden" aria-hidden />
              <span className="sr-only sm:not-sr-only">실전 모드</span>
            </NavLink>
            <NavLink href="/prep">실연 준비</NavLink>
            <NavLink href="/report">리포트</NavLink>
            <NavLink href="/history">기록</NavLink>
          </span>
          {/* 휴대폰 연결(같은 Wi-Fi)은 PC 앱 기능 — 웹판은 휴대폰에서 바로 씀 */}
          {!IS_WEB && (
            <NavLink href="/phone">
              <Smartphone className="size-4 sm:hidden" aria-hidden />
              <span className="sr-only sm:not-sr-only">휴대폰</span>
            </NavLink>
          )}
          {/* 휴대폰: 아래 탭 막대에 자리가 없어 아이콘만 */}
          <NavLink href="/setup">
            <Plug className="size-4 sm:hidden" aria-hidden />
            <span className="sr-only sm:not-sr-only">AI 연결</span>
          </NavLink>
          <NavLink href="/guide">
            <CircleHelp className="size-4 sm:hidden" aria-hidden />
            <span className="sr-only sm:not-sr-only">사용 안내</span>
          </NavLink>
          <ThemeToggle />
          <AccountMenu />
        </nav>
      </div>
    </header>
  );
}
