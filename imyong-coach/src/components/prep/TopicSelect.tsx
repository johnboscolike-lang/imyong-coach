import { useId } from "react";
import type { PrepTopic } from "@/lib/prep";

export const ALL = "all";

/** 주제 고르기 — 휴대폰에서는 기본 고르기 창이 가장 편해서 select 그대로 */
export function TopicSelect({
  topics,
  value,
  onChange,
  counts,
}: {
  topics: PrepTopic[];
  value: string;
  onChange: (id: string) => void;
  counts?: Record<string, number>;
}) {
  const id = useId();
  return (
    <div className="flex min-w-0 items-center gap-2">
      <label htmlFor={id} className="shrink-0 text-sm font-medium text-slate-700">
        주제
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-10 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 text-base sm:max-w-xs sm:text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
      >
        <option value={ALL}>전체 주제</option>
        {topics.map((t) => (
          <option key={t.id} value={t.id}>
            {t.title}
            {counts?.[t.id] !== undefined ? ` (${counts[t.id]})` : ""}
          </option>
        ))}
      </select>
    </div>
  );
}
