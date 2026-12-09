"use client";

import { useEffect } from "react";
import { ArrowDown, Target } from "lucide-react";
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer } from "recharts";
import { Button } from "@astryxdesign/core/Button";
import { Heading } from "@astryxdesign/core/Heading";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { Text } from "@astryxdesign/core/Text";
import { NEXT_PRACTICE_ID } from "@/components/report/NextPracticeCard";
import { Card } from "@/components/ui/Card";
import { pickPriorities } from "@/lib/followUp";
import { scrollBehavior } from "@/lib/motion";
import { SCORE_MAX, TONE_CLASS, areaAverage, overallScore, toneFor100, toneFor5, type Rubric } from "@/lib/rubrics";
import type { AnalysisReport } from "@/lib/schema/report";

/** 점수 톤 → Astryx 진행 막대 색 */
const BAR_VARIANT = { excellent: "success", good: "accent", fair: "neutral", weak: "warning", poor: "error" } as const;
/** 가장 보완할 영역 칸의 바탕 (어두운 화면은 theme-dark.css가 같은 이름을 바꿔 줌) */
const FOCUS_TILE = {
  excellent: "bg-emerald-50 ring-emerald-200",
  good: "bg-indigo-50 ring-indigo-200",
  fair: "bg-sky-50 ring-sky-200",
  weak: "bg-amber-50 ring-amber-200",
  poor: "bg-rose-50 ring-rose-200",
} as const;

/**
 * 리포트 첫 카드(중심 화면). 휴대폰에서도 첫 화면 안에: 종합 점수(원이 차오르며 숫자가 올라감 — '동작 줄이기'면 바로 표시),
 * 가장 보완할 영역과 다음 연습 1순위(버튼으로 집중할 점 카드로). 그 아래 총평, 영역별 막대(Astryx ProgressBar)와 균형 레이더(Recharts).
 */
export function ScoreOverview({ report, rubric }: { report: AnalysisReport; rubric: Rubric }) {
  const overall = overallScore(rubric, report.scores);
  const grade = toneFor100(overall);
  const tone = TONE_CLASS[grade.tone];
  const reduce = useReducedMotion();
  const areas = rubric.areas.map((area) => ({ id: area.id, label: area.label, avg: areaAverage(area, report.scores) }));
  const weakest = [...areas].sort((a, b) => a.avg - b.avg)[0];
  const first = pickPriorities(report, 1)[0];

  const r = 52;
  const circumference = 2 * Math.PI * r;
  const shown = useMotionValue(reduce ? overall : 0);
  const shownText = useTransform(shown, (v) => String(Math.round(v)));
  useEffect(() => {
    if (reduce) {
      shown.set(overall);
      return;
    }
    const a = animate(shown, overall, { duration: 0.9, ease: "easeOut" });
    return () => a.stop();
  }, [overall, reduce, shown]);

  return (
    <Card>
      <div className="grid gap-4 p-4 sm:p-5">
        <div className="flex items-center gap-4 sm:gap-6">
          <div className="relative size-28 shrink-0 sm:size-36" role="img" aria-label={`종합 점수 ${overall}점, ${grade.label}`}>
            <svg viewBox="0 0 120 120" className="size-full -rotate-90" aria-hidden>
              <circle cx="60" cy="60" r={r} className="fill-none stroke-slate-100" strokeWidth="10" />
              <motion.circle
                cx="60"
                cy="60"
                r={r}
                className={`fill-none ${tone.stroke}`}
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={circumference}
                initial={{ strokeDashoffset: reduce ? circumference * (1 - overall / 100) : circumference }}
                animate={{ strokeDashoffset: circumference * (1 - overall / 100) }}
                transition={{ duration: reduce ? 0 : 0.9, ease: "easeOut" }}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center" aria-hidden>
              <motion.span className="text-4xl font-bold tabular-nums tracking-tight sm:text-5xl">{shownText}</motion.span>
              <span className="text-xs text-slate-500">/ 100</span>
            </div>
          </div>
          <div className="min-w-0 space-y-1">
            <Heading level={2} weight="semibold">
              종합 평가
            </Heading>
            <p className={`text-2xl font-bold tracking-tight ${tone.text}`}>{grade.label}</p>
            <Text type="supporting" color="secondary" display="block">
              {rubric.areas.length}개 영역 평균(5점 만점)을 100점으로 환산
            </Text>
          </div>
        </div>

        {weakest && (
          <div className={`rounded-2xl px-4 py-3 ring-1 ring-inset ${FOCUS_TILE[toneFor5(weakest.avg)]}`}>
            <p className="text-xs font-semibold leading-5 tracking-wide text-slate-600 [word-break:keep-all]">가장 보완할 영역</p>
            <p className="mt-0.5 flex flex-wrap items-baseline gap-x-2 leading-snug [word-break:keep-all]">
              <span className="text-lg font-bold text-slate-900">{weakest.label}</span>
              <span className="text-sm tabular-nums text-slate-600">
                {weakest.avg.toFixed(1)} / {SCORE_MAX}
              </span>
            </p>
            {first && (
              <p className="mt-2 flex gap-2 text-sm leading-relaxed text-slate-800">
                <Target className="mt-0.5 size-4 shrink-0 text-slate-500" aria-hidden />
                <span>
                  <span className="font-semibold">다음 연습 1순위</span> · {first.text}
                </span>
              </p>
            )}
            <div className="mt-3">
              <Button
                label="집중할 점 3가지 보기"
                variant="primary"
                icon={<ArrowDown className="size-4" aria-hidden />}
                onClick={() => document.getElementById(NEXT_PRACTICE_ID)?.scrollIntoView({ behavior: scrollBehavior(), block: "start" })}
              />
            </div>
          </div>
        )}

        <p className="leading-relaxed text-slate-700">{report.summary}</p>
      </div>

      <div className="grid gap-4 border-t border-slate-100 px-4 py-4 sm:px-5 lg:grid-cols-[1fr_20rem] lg:items-center">
        <ul className="grid gap-3">
          {areas.map((a) => (
            <li key={a.id}>
              <ProgressBar
                label={a.label}
                value={a.avg}
                max={SCORE_MAX}
                hasValueLabel
                formatValueLabel={(v, max) => `${v.toFixed(1)} / ${max}`}
                variant={BAR_VARIANT[toneFor5(a.avg)]}
              />
            </li>
          ))}
        </ul>
        {areas.length >= 3 && (
          <div
            className="mx-auto aspect-square w-full max-w-[20rem] print:hidden"
            role="img"
            aria-label={`영역 균형(5점 만점): ${areas.map((a) => `${a.label} ${a.avg.toFixed(1)}`).join(", ")}`}
          >
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={areas} outerRadius="70%" margin={{ top: 8, right: 24, bottom: 8, left: 24 }}>
                <PolarGrid className="stroke-slate-200" />
                <PolarAngleAxis dataKey="label" tick={{ fontSize: 11, fill: "currentColor" }} className="text-slate-600" />
                <PolarRadiusAxis type="number" domain={[0, SCORE_MAX]} tickCount={6} tick={false} axisLine={false} allowDataOverflow />
                <Radar
                  dataKey="avg"
                  className="fill-indigo-500 stroke-indigo-600"
                  fillOpacity={0.3}
                  strokeWidth={2}
                  dot={{ r: 3.5, fill: "var(--color-indigo-600)", strokeWidth: 0 }}
                  activeDot={false}
                  isAnimationActive={!reduce}
                  animationDuration={600}
                />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </Card>
  );
}
