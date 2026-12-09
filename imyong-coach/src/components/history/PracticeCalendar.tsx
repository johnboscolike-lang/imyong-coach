"use client";

import { useMemo, useRef, useState } from "react";
import clsx from "clsx";
import { ChevronLeft, ChevronRight, Flame, FolderOpen } from "lucide-react";
import { Button } from "@astryxdesign/core/Button";
import { Card, CardHeader } from "@/components/ui/Card";
import { MODE_META } from "@/lib/constants";
import { countByDay, currentStreak, dayKey, level, longestStreak, monthGrid } from "@/lib/history/calendar";
import type { HistoryRecord } from "@/lib/history/types";
import { useNow } from "@/lib/useNow";

const WEEKDAYS = ["월", "화", "수", "목", "금", "토", "일"];
/** 칸 진하기: 0회 · 1회 · 2회 · 3회 이상 (숫자도 함께 적어 색만으로 구분하지 않음) */
const LEVEL = ["heat-0", "heat-1", "heat-2", "heat-3"];
const fmtLong = (d: Date) => d.toLocaleDateString("ko-KR", { month: "long", day: "numeric", weekday: "short" });
const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString("ko-KR", { hour: "numeric", minute: "2-digit" });

/**
 * 연습 달력 (히트맵): 한 달을 휴대폰 너비에 꽉 맞게 7칸씩. 칸마다 '날짜 · 연습 n회' 이름이 있고,
 * 키보드는 grid 방식(←/→ 하루, ↑/↓ 한 주, Home/End 주의 처음·끝, PageUp/PageDown 한 달)으로 옮겨 다닙니다.
 * 날을 고르면 그날 기록이 아래에 나와 바로 열 수 있어요.
 */
export function PracticeCalendar({ records, onOpen }: { records: HistoryRecord[]; onOpen: (id: string) => void }) {
  const now = useNow();
  const today = useMemo(() => (now ? new Date(now) : null), [now]);
  const counts = useMemo(() => countByDay(records.map((r) => r.createdAt)), [records]);
  const [focus, setFocus] = useState<Date | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const gridRef = useRef<HTMLTableElement>(null);

  if (!today) return null;
  const active = focus ?? today;
  const weeks = monthGrid(active.getFullYear(), active.getMonth());
  const monthLabel = active.toLocaleDateString("ko-KR", { year: "numeric", month: "long" });
  const streak = currentStreak(counts, today);
  const best = longestStreak(counts);
  const monthDays = weeks.flat().filter((d): d is Date => d !== null);
  const monthPractice = monthDays.filter((d) => counts.has(dayKey(d)));
  const monthTotal = monthPractice.reduce((s, d) => s + (counts.get(dayKey(d)) ?? 0), 0);
  const activeKey = dayKey(active);
  const pickedRecords = picked ? records.filter((r) => dayKey(new Date(r.createdAt)) === picked).reverse() : [];

  const moveTo = (d: Date) => {
    setFocus(d);
    // 다음 그림 뒤 그 칸으로 초점 (다른 달이면 칸이 새로 그려짐)
    requestAnimationFrame(() => gridRef.current?.querySelector<HTMLButtonElement>(`[data-day="${dayKey(d)}"]`)?.focus());
  };
  const shift = (days: number) => moveTo(new Date(active.getFullYear(), active.getMonth(), active.getDate() + days));
  const shiftMonth = (n: number) => {
    const last = new Date(active.getFullYear(), active.getMonth() + n + 1, 0).getDate();
    return new Date(active.getFullYear(), active.getMonth() + n, Math.min(active.getDate(), last));
  };

  function onKeyDown(e: React.KeyboardEvent) {
    const wd = (active.getDay() + 6) % 7;
    const keys: Record<string, () => void> = {
      ArrowLeft: () => shift(-1),
      ArrowRight: () => shift(1),
      ArrowUp: () => shift(-7),
      ArrowDown: () => shift(7),
      Home: () => shift(-wd),
      End: () => shift(6 - wd),
      PageUp: () => moveTo(shiftMonth(-1)),
      PageDown: () => moveTo(shiftMonth(1)),
    };
    const run = keys[e.key];
    if (!run) return;
    e.preventDefault();
    run();
  }

  return (
    <Card>
      <CardHeader title="연습 달력" description="날마다 몇 번 연습했는지 · 칸을 고르면 그날 기록" />
      <div id="practice-calendar" className="space-y-4 px-3 pb-5 pt-4 sm:px-5">
        {/* 연속 연습일 · 이번 달 요약 */}
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={clsx(
              "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold",
              streak > 0 ? "bg-amber-50 text-amber-900 ring-1 ring-amber-200" : "bg-slate-100 text-slate-600",
            )}
          >
            <Flame className={clsx("size-4", streak > 0 ? "text-amber-600" : "text-slate-400")} aria-hidden />
            {streak > 0 ? `${streak}일 연속 연습 중` : "오늘 연습으로 연속 기록 시작"}
          </span>
          <span className="text-sm text-slate-600">
            이번 달 <b className="text-slate-900">{monthPractice.length}</b>일 · <b className="text-slate-900">{monthTotal}</b>회
            {best > 1 && <> · 최장 {best}일</>}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2">
          <Button label="이전 달" isIconOnly variant="ghost" icon={<ChevronLeft className="size-5" aria-hidden />} onClick={() => setFocus(shiftMonth(-1))} />
          <h3 className="text-base font-semibold text-slate-900" aria-live="polite" id="practice-calendar-month">
            {monthLabel}
          </h3>
          <Button label="다음 달" isIconOnly variant="ghost" icon={<ChevronRight className="size-5" aria-hidden />} onClick={() => setFocus(shiftMonth(1))} />
        </div>

        {/* 휴대폰: 칸이 44px 이상이 되게 카드 끝까지 넓힘 */}
        <table
          ref={gridRef}
          role="grid"
          aria-labelledby="practice-calendar-month"
          className="-mx-3 w-[calc(100%+1.5rem)] table-fixed border-separate border-spacing-0.5 sm:mx-0 sm:w-full sm:border-spacing-1"
          onKeyDown={onKeyDown}
        >
          <thead>
            <tr>
              {WEEKDAYS.map((w, i) => (
                <th key={w} scope="col" className={clsx("pb-1 text-xs font-medium", i === 6 ? "text-rose-600" : "text-slate-500")}>
                  {w}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weeks.map((week, wi) => (
              <tr key={wi}>
                {week.map((d, di) => {
                  if (!d) return <td key={di} role="gridcell" aria-hidden />;
                  const k = dayKey(d);
                  const n = counts.get(k) ?? 0;
                  const isToday = k === dayKey(today);
                  const future = d > today && !isToday;
                  return (
                    <td key={di} role="gridcell" className="p-0">
                      <button
                        type="button"
                        data-day={k}
                        tabIndex={k === activeKey ? 0 : -1}
                        aria-label={`${fmtLong(d)} ${n ? `연습 ${n}회` : "연습 없음"}${isToday ? " (오늘)" : ""}`}
                        aria-pressed={picked === k}
                        onClick={() => {
                          setFocus(d);
                          setPicked(picked === k ? null : k);
                        }}
                        className={clsx(
                          "press relative grid aspect-square w-full min-h-11 place-items-center rounded-lg text-sm font-semibold tabular-nums transition-colors",
                          "outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2",
                          future ? "bg-transparent text-slate-500" : LEVEL[level(n)],
                          isToday && "ring-2 ring-amber-500 ring-offset-1",
                          picked === k && "outline-2 outline-offset-2 outline-indigo-700",
                        )}
                      >
                        {d.getDate()}
                        {n > 1 && (
                          <span className="absolute right-1 top-0.5 text-[11px] font-bold leading-none opacity-90" aria-hidden>
                            {n}
                          </span>
                        )}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>

        <div className="flex items-center justify-end gap-1.5 text-xs text-slate-500" aria-hidden>
          적음
          {LEVEL.map((c, i) => (
            <span key={i} className={clsx("grid size-5 place-items-center rounded text-[11px] font-semibold", c)}>
              {i === 3 ? "3+" : i}
            </span>
          ))}
          많음
        </div>

        {picked && (
          <section aria-label={`${picked} 기록`} className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
            <p className="text-sm font-semibold text-slate-800">
              {fmtLong(new Date(`${picked}T00:00`))} · 연습 {pickedRecords.length}회
            </p>
            {pickedRecords.length === 0 ? (
              <p className="mt-1 text-sm text-slate-500">이날은 연습 기록이 없어요.</p>
            ) : (
              <ul className="mt-2 space-y-2">
                {pickedRecords.map((r) => (
                  <li key={r.id} className="flex items-center gap-3">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-slate-800">{r.title}</span>
                      <span className="text-xs text-slate-500">
                        {MODE_META[r.mode].label} · {fmtTime(r.createdAt)}
                      </span>
                    </span>
                    <Button label="열기" size="sm" icon={<FolderOpen className="size-3.5" aria-hidden />} onClick={() => onOpen(r.id)} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>
    </Card>
  );
}
