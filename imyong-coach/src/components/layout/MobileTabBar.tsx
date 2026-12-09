"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import { BarChart3, FileText, Plug, Timer, Video } from "lucide-react";

/** 휴대폰 아래 탭 막대 (640px 미만): 엄지로 누르기 쉬운 주요 화면 5개, 홈 표시줄 여백 포함 */
const TABS = [
  { href: "/", label: "연습", icon: Video },
  { href: "/exam", label: "실전", icon: Timer },
  { href: "/report", label: "리포트", icon: FileText },
  { href: "/history", label: "기록", icon: BarChart3 },
  { href: "/setup", label: "AI 연결", icon: Plug },
] as const;

export function MobileTabBar() {
  const path = usePathname();
  return (
    <nav
      aria-label="주요 화면"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:hidden print:hidden"
    >
      <ul className="grid grid-cols-5">
        {TABS.map(({ href, label, icon: Icon }) => {
          const active = path === href;
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={clsx(
                  "flex h-16 flex-col items-center justify-center gap-0.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500",
                  active ? "text-indigo-700" : "text-slate-600",
                )}
              >
                <Icon className="size-5" aria-hidden />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
