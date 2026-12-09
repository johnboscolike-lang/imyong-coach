"use client";

import clsx from "clsx";
import { MessagesSquare, Presentation } from "lucide-react";
import { SelectableCard } from "@astryxdesign/core/SelectableCard";
import { SelectableCardGroup } from "@astryxdesign/core/SelectableCardGroup";
import { MODE_META } from "@/lib/constants";
import { getRubric } from "@/lib/rubrics";
import { EVAL_MODES, type EvalMode } from "@/lib/schema/report";
import { useSessionStore } from "@/lib/store";

const ICONS = { interview: MessagesSquare, demo: Presentation } as const;

export function ModeToggle() {
  const mode = useSessionStore((s) => s.mode);
  const setMode = useSessionStore((s) => s.setMode);

  return (
    <SelectableCardGroup
      label="평가 모드 선택"
      isLabelHidden
      value={mode}
      onChange={(m: string) => setMode(m as EvalMode)}
      controlClassName="grid! gap-2 sm:grid-cols-2 sm:gap-3"
    >
      {EVAL_MODES.map((m) => {
        const meta = MODE_META[m];
        const Icon = ICONS[m];
        const selected = m === mode;
        return (
          <SelectableCard key={m} value={m} label={`${meta.label} (${meta.sublabel})`} padding={3}>
            <span className="flex items-start gap-3">
              <span
                className={clsx(
                  "grid size-10 shrink-0 place-items-center rounded-lg transition-colors",
                  selected ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600",
                )}
              >
                <Icon className="size-5" aria-hidden />
              </span>
              <span className="min-w-0">
                <span className="flex flex-wrap items-baseline gap-x-2">
                  <span className="font-semibold">{meta.label}</span>
                  <span className="text-xs text-slate-600">{meta.sublabel}</span>
                </span>
                {/* 휴대폰: 고르지 않은 카드는 설명을 접어 화면을 덜 차지하게 */}
                <span className={clsx("mt-1 text-sm text-slate-600", selected ? "block" : "hidden sm:block")}>{meta.description}</span>
                <span className="mt-2.5 hidden flex-wrap gap-1 sm:flex">
                  {getRubric(m).areas.map((area) => (
                    <span
                      key={area.id}
                      className={clsx(
                        "rounded-md px-1.5 py-0.5 text-xs",
                        selected ? "bg-white text-indigo-700 ring-1 ring-indigo-200" : "bg-slate-100 text-slate-600",
                      )}
                    >
                      {area.label}
                    </span>
                  ))}
                </span>
              </span>
            </span>
          </SelectableCard>
        );
      })}
    </SelectableCardGroup>
  );
}
