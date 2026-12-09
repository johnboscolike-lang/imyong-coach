"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, FileText, Plug, Timer, Video } from "lucide-react";
import { Tab, TabList } from "@astryxdesign/core/TabList";

/** 휴대폰 아래 탭 막대 (640px 미만): Astryx TabList(주요 화면 navigation), 엄지로 누르기 쉬운 5개, 홈 표시줄 여백 포함 */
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
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:hidden print:hidden">
      <TabList value={path} onChange={() => {} /* 링크가 이동 */} aria-label="주요 화면" layout="fill" size="lg">
        {TABS.map(({ href, label, icon: Icon }) => (
          <Tab
            key={href}
            value={href}
            href={href}
            as={Link}
            label={label}
            icon={<Icon className="size-5" aria-hidden />}
            className="!h-16 !flex-col !gap-0.5 !text-xs"
          />
        ))}
      </TabList>
    </div>
  );
}
