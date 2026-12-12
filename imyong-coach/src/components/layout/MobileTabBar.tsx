"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import { motion } from "motion/react";
import { BarChart3, BookOpenCheck, FileText, Timer, Video } from "lucide-react";

/**
 * 휴대폰 아래 탭 막대 (640px 미만): 엄지로 누르기 쉬운 5개, 지금 화면은 아이콘 뒤 알약이 미끄러져 옴(Motion), 홈 표시줄 여백 포함.
 * 'AI 연결'은 처음 한 번만 쓰는 화면이라 위쪽 머리글 아이콘으로 옮기고, 매일 쓰는 '실연 준비'를 넣음.
 */
const TABS = [
  { href: "/", label: "연습", icon: Video },
  { href: "/exam", label: "실전", icon: Timer },
  { href: "/prep", label: "실연 준비", icon: BookOpenCheck },
  { href: "/report", label: "리포트", icon: FileText },
  { href: "/history", label: "기록", icon: BarChart3 },
] as const;

export function MobileTabBar() {
  const path = usePathname();
  return (
    <nav
      aria-label="주요 화면"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-1px_8px_rgb(15_23_42_/0.06)] sm:hidden print:hidden"
    >
      <ul className="grid h-16 grid-cols-5">
        {TABS.map(({ href, label, icon: Icon }) => {
          const active = href === "/" ? path === "/" : path.startsWith(href);
          return (
            <li key={href} className="contents">
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={clsx(
                  "press flex flex-col items-center justify-center gap-1 whitespace-nowrap text-xs outline-none focus-visible:bg-indigo-50",
                  active ? "font-semibold text-indigo-700" : "font-medium text-slate-500",
                )}
              >
                <span className="relative grid h-8 w-14 place-items-center">
                  {active && (
                    <motion.span
                      layoutId="tab-pill"
                      className="absolute inset-0 rounded-full bg-indigo-100"
                      transition={{ type: "spring", stiffness: 520, damping: 38 }}
                      aria-hidden
                    />
                  )}
                  <Icon className="relative size-5" strokeWidth={active ? 2.4 : 2} aria-hidden />
                </span>
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
