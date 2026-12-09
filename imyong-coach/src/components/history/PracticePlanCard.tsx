"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { FolderOpen, Lightbulb, ListChecks, Repeat2 } from "lucide-react";
import { Button } from "@astryxdesign/core/Button";
import { Card, CardHeader } from "@/components/ui/Card";
import { FOLLOW_UP_STATUS_META, MODE_META } from "@/lib/constants";
import type { HistoryRecord } from "@/lib/history/types";
import { buildPracticePlan, weekKey, type PlanScene } from "@/lib/plan";
import { startPracticeFromRecord } from "@/lib/practice/session";
import { VERDICT_META } from "@/lib/practice/types";
import type { Rubric } from "@/lib/rubrics";
import type { EvalMode } from "@/lib/schema/report";
import { useNow } from "@/lib/useNow";

const SCORE_CLASS: Record<number, string> = {
  1: "bg-rose-600 text-white",
  2: "bg-rose-100 text-rose-900",
  3: "bg-slate-100 text-slate-700",
  4: "bg-sky-100 text-sky-900",
  5: "bg-sky-600 text-white",
};

const fmtDay = (iso: string) => new Date(iso).toLocaleDateString("ko-KR", { month: "numeric", day: "numeric" });

function readChecks(key: string | null): Set<string> {
  if (!key) return new Set();
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? "[]");
    return new Set(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

/** 이번 주 체크 표시 (이 컴퓨터에만, 주가 바뀌면 새로) */
function useWeeklyChecks(mode: EvalMode, now: number | null) {
  const key = now ? `imyong-coach:plan-checks:${mode}:${weekKey(now)}` : null;
  // 이번 화면에서 바꾼 값 (저장이 안 되는 브라우저에서도 표시는 되도록)
  const [changed, setChanged] = useState<{ key: string; set: Set<string> } | null>(null);
  const checked = useMemo(() => (changed && changed.key === key ? changed.set : readChecks(key)), [changed, key]);
  const toggle = (id: string) => {
    if (!key) return;
    const next = new Set(checked);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    try {
      localStorage.setItem(key, JSON.stringify([...next]));
    } catch {
      /* 저장 불가 — 이번 화면에서만 표시 */
    }
    setChanged({ key, set: next });
  };
  return { checked, toggle };
}

/** 기록 전체에서 뽑은 다음 연습 계획 (AI 비용 없음) */
export function PracticePlanCard({
  records,
  rubric,
  mode,
  onOpen,
}: {
  /** 이 모드(·고른 문제)의 기록, 오래된 것 → 최근 */
  records: HistoryRecord[];
  rubric: Rubric;
  mode: EvalMode;
  onOpen: (id: string) => void;
}) {
  const router = useRouter();
  const now = useNow();
  const plan = useMemo(() => (now ? buildPracticePlan(records, rubric, now) : null), [records, rubric, now]);
  const { checked, toggle } = useWeeklyChecks(mode, now);
  const [busy, setBusy] = useState(false);

  if (!plan) return null;

  async function practice(scene: PlanScene) {
    setBusy(true);
    try {
      if (await startPracticeFromRecord(scene.recordId, scene.target)) router.push("/practice");
    } finally {
      setBusy(false);
    }
  }

  const done = plan.checklist.filter((c) => checked.has(c.id)).length;

  return (
    <Card>
      <CardHeader
        icon={ListChecks}
        title="다음 연습 계획"
        description={`${MODE_META[mode].label} 최근 ${plan.basis.count}회 기록(${fmtDay(plan.basis.from)}~${fmtDay(plan.basis.to)})에서 뽑았어요 · AI 비용 없음`}
      />
      <div className="grid gap-5 p-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
        <div className="space-y-5">
          <section aria-label="집중할 기준">
            <h3 className="text-sm font-semibold text-slate-800">집중할 기준</h3>
            {plan.focus.length === 0 ? (
              <p className="mt-1.5 text-sm text-slate-500">최근 기록에서 특별히 낮은 기준이 없어요. 새 문제로 연습해 보세요.</p>
            ) : (
              <ol className="mt-2 space-y-2.5">
                {plan.focus.map((f, i) => (
                  <li key={f.key} className="rounded-xl bg-slate-50 px-3.5 py-3">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="grid size-5 place-items-center rounded-full bg-indigo-600 text-[11px] font-bold text-white">{i + 1}</span>
                      <b className="text-slate-900">{f.label}</b>
                      <span className="text-xs text-slate-500">{f.areaLabel}</span>
                      <span className="flex gap-0.5" aria-label={`최근 점수 ${f.scores.filter((v) => v !== null).join(", ")}`}>
                        {f.scores.map((v, k) =>
                          v === null ? null : (
                            <span key={k} className={clsx("grid size-5 place-items-center rounded text-[11px] font-semibold", SCORE_CLASS[Math.round(v)])}>
                              {v}
                            </span>
                          ),
                        )}
                      </span>
                      {f.persistentWeak && (
                        <span className="rounded bg-rose-50 px-1.5 py-px text-xs font-semibold text-rose-700 ring-1 ring-rose-200">계속 낮음</span>
                      )}
                      {f.flagged > 0 && <span className="rounded bg-amber-50 px-1.5 py-px text-xs text-amber-800 ring-1 ring-amber-200">장면 지적 {f.flagged}회</span>}
                    </div>
                    {f.tip && (
                      <p className="mt-1.5 flex gap-1.5 text-sm leading-relaxed text-slate-700">
                        <Lightbulb className="mt-0.5 size-4 shrink-0 text-amber-500" aria-hidden />
                        <span className="line-clamp-3">{f.tip}</span>
                      </p>
                    )}
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {f.scene && (
                        <Button
                          label="이 장면 다시 연습"
                          variant="primary"
                          size="sm"
                          isDisabled={busy}
                          icon={<Repeat2 className="size-3.5" aria-hidden />}
                          onClick={() => void practice(f.scene!)}
                        />
                      )}
                      <Button label="기록 열기" size="sm" icon={<FolderOpen className="size-3.5" aria-hidden />} onClick={() => onOpen(f.scene?.recordId ?? f.recordId)} />
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>

          {plan.unresolved && (
            <section aria-label="아직 고쳐지지 않은 지난 피드백">
              <h3 className="text-sm font-semibold text-slate-800">
                아직 고쳐지지 않은 지난 피드백 <span className="font-normal text-slate-500">({fmtDay(plan.unresolved.createdAt)} 비교 결과)</span>
              </h3>
              <ul className="mt-2 space-y-1.5">
                {plan.unresolved.items.map((item) => (
                  <li key={item.id} className="flex items-start gap-2 text-sm">
                    <span className={`mt-0.5 shrink-0 rounded-full px-1.5 py-px text-xs font-medium ring-1 ${FOLLOW_UP_STATUS_META[item.status].className}`}>
                      {FOLLOW_UP_STATUS_META[item.status].label}
                    </span>
                    <span className="text-slate-700">{item.point}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {plan.practiceAgain.length > 0 && (
            <section aria-label="다시 연습이 더 필요한 장면">
              <h3 className="text-sm font-semibold text-slate-800">다시 연습이 더 필요한 장면</h3>
              <ul className="mt-2 space-y-1.5">
                {plan.practiceAgain.map((p) => (
                  <li key={`${p.recordId}-${p.targetKey}`} className="flex flex-wrap items-center gap-2 text-sm">
                    <span className={`shrink-0 rounded-full px-1.5 py-px text-xs font-medium ring-1 ${VERDICT_META[p.verdict].className}`}>
                      {VERDICT_META[p.verdict].label}
                    </span>
                    <span className="min-w-0 flex-1 text-slate-700">
                      {p.label} <span className="text-xs text-slate-500">· {p.attempts}회 연습</span>
                    </span>
                    {p.scene && (
                      <Button label="다시 연습" size="sm" isDisabled={busy} onClick={() => void practice(p.scene!)} />
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <section aria-label="이번 주 체크리스트" className="rounded-xl border border-slate-200 p-4">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-800">이번 주 체크리스트</h3>
            <span className="text-xs text-slate-500">
              {done}/{plan.checklist.length} 완료
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            이번 주 분석 {plan.week.analyses}회 · 다시 연습 {plan.week.practices}회{plan.week.practices ? ` (개선됨 ${plan.week.improved})` : ""}
          </p>
          {plan.checklist.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">지금은 따로 할 일이 없어요.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {plan.checklist.map((c) => (
                <li key={c.id}>
                  <label className="flex cursor-pointer items-start gap-2 text-sm">
                    <input type="checkbox" checked={checked.has(c.id)} onChange={() => toggle(c.id)} className="mt-0.5 size-4 accent-indigo-600" />
                    <span className={clsx(checked.has(c.id) ? "text-slate-500 line-through" : "text-slate-700")}>{c.text}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs text-slate-500">체크 표시는 이 컴퓨터에만 저장되고, 새 주가 되면 새로 시작해요.</p>
        </section>
      </div>
    </Card>
  );
}
