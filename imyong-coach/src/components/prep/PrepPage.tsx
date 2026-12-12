"use client";

import { useState } from "react";
import clsx from "clsx";
import { BookOpenCheck, Layers, ListChecks, NotebookPen, ScrollText } from "lucide-react";
import { Tabs, type TabItem } from "@/components/ui/Tabs";
import { PrepCards } from "@/components/prep/PrepCards";
import { PrepFrame } from "@/components/prep/PrepFrame";
import { PrepOverview } from "@/components/prep/PrepOverview";
import { PrepProblems } from "@/components/prep/PrepProblems";
import { PrepUnderstand } from "@/components/prep/PrepUnderstand";
import { GG_PREP } from "@/lib/prep";

type TabId = "overview" | "frame" | "cards" | "understand" | "problems";

const cardCount = GG_PREP.topics.reduce((n, t) => n + t.cards.length, 0);

const TABS: TabItem<TabId>[] = [
  { id: "overview", label: "한눈에", icon: <ScrollText className="size-4" aria-hidden /> },
  { id: "frame", label: "말하기 틀", icon: <Layers className="size-4" aria-hidden /> },
  { id: "cards", label: "카드", count: cardCount, icon: <ListChecks className="size-4" aria-hidden /> },
  { id: "understand", label: "이해", icon: <BookOpenCheck className="size-4" aria-hidden /> },
  { id: "problems", label: "연습 문항", count: GG_PREP.problems.length, icon: <NotebookPen className="size-4" aria-hidden /> },
];

/** 실연 준비(경기 중등특수): AI·인터넷 없이 휴대폰에서 바로 쓰는 공부 화면 */
export function PrepPage() {
  const [tab, setTab] = useState<TabId>("overview");
  const change = (t: TabId) => {
    setTab(t);
    window.scrollTo({ top: 0 });
  };
  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6 sm:py-8">
      <h1 className="text-xl font-bold tracking-tight sm:text-3xl">경기 중등특수 수업실연 준비</h1>
      {/* 휴대폰: 안내 글은 '한눈에'에서만 (카드·문항 화면은 바로 본문부터) */}
      <p className={clsx("mt-2 text-slate-600", tab !== "overview" && "hidden sm:block")}>
        구상 20분 → 수업설계역량 5분 → 수업실연 15분. 틀을 익히고 카드로 핵심어를 외운 뒤, 연습 문항으로 실전처럼 녹화해 보세요.
      </p>
      <div className="sticky top-14 z-20 -mx-4 mt-3 bg-white/95 px-4 backdrop-blur sm:static sm:mx-0 sm:bg-transparent sm:px-0 sm:backdrop-blur-none print:hidden">
        <Tabs tabs={TABS} value={tab} onChange={change} label="실연 준비" idPrefix="prep" />
      </div>
      <div id="prep-panel" role="tabpanel" aria-labelledby={`prep-tab-${tab}`} className="pt-5">
        {tab === "overview" && <PrepOverview onProblems={() => change("problems")} />}
        {tab === "frame" && <PrepFrame />}
        {tab === "cards" && <PrepCards />}
        {tab === "understand" && <PrepUnderstand />}
        {tab === "problems" && <PrepProblems />}
      </div>
    </div>
  );
}
