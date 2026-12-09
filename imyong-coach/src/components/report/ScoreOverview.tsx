"use client";

import { Gauge } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer } from "recharts";
import { Badge } from "@astryxdesign/core/Badge";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { Card, CardHeader } from "@/components/ui/Card";
import { SCORE_MAX, TONE_CLASS, areaAverage, overallScore, toneFor100, toneFor5, type Rubric } from "@/lib/rubrics";
import type { AnalysisReport } from "@/lib/schema/report";

/** 점수 톤 → Astryx 색 (진행 막대·배지) */
const BAR_VARIANT = { excellent: "success", good: "accent", fair: "neutral", weak: "warning", poor: "error" } as const;
const BADGE_VARIANT = { excellent: "success", good: "info", fair: "neutral", weak: "warning", poor: "error" } as const;

/**
 * 리포트 첫 카드(중심 화면): 종합 점수(원이 차오르는 동작 — '동작 줄이기'면 바로 표시), 등급, 총평,
 * 영역별 점수 막대(Astryx ProgressBar)와 영역 균형 레이더(Recharts). 인쇄에도 그대로 들어갑니다.
 */
export function ScoreOverview({ report, rubric }: { report: AnalysisReport; rubric: Rubric }) {
  const overall = overallScore(rubric, report.scores);
  const grade = toneFor100(overall);
  const tone = TONE_CLASS[grade.tone];
  const reduce = useReducedMotion();
  const r = 52;
  const circumference = 2 * Math.PI * r;
  const areas = rubric.areas.map((area) => ({ id: area.id, label: area.label, avg: areaAverage(area, report.scores) }));
  // 가장 약한 영역 (다음 연습에서 먼저 볼 곳)
  const weakest = [...areas].sort((a, b) => a.avg - b.avg)[0];

  return (
    <Card>
      <CardHeader icon={Gauge} title="종합 평가" description={`${rubric.areas.length}개 영역 평균(5점 만점)을 100점으로 환산`} />
      <div className="grid items-center gap-5 p-5 sm:grid-cols-[auto_1fr]">
        <div className="relative mx-auto size-36" role="img" aria-label={`종합 점수 ${overall}점, ${grade.label}`}>
          <svg viewBox="0 0 120 120" className="size-full -rotate-90">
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
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-4xl font-bold tabular-nums tracking-tight">{overall}</span>
            <span className={`text-sm font-semibold ${tone.text}`}>{grade.label}</span>
          </div>
        </div>
        <div className="space-y-3">
          <p className="leading-relaxed text-slate-700">{report.summary}</p>
          {weakest && (
            <p className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
              <span className="shrink-0">
                <Badge variant={BADGE_VARIANT[toneFor5(weakest.avg)]} label="가장 보완할 영역" />
              </span>
              <span>
                <strong className="font-semibold">{weakest.label}</strong> {weakest.avg.toFixed(1)}점 — 아래 &lsquo;다음 연습에서 집중할 점&rsquo;부터 보세요.
              </span>
            </p>
          )}
        </div>
      </div>

      <div className="grid gap-4 border-t border-slate-100 px-5 py-4 lg:grid-cols-[1fr_20rem] lg:items-center">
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
          <div className="h-56 w-full print:hidden" role="img" aria-label={`영역 균형: ${areas.map((a) => `${a.label} ${a.avg.toFixed(1)}`).join(", ")}`}>
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={areas} outerRadius="58%">
                <PolarGrid className="stroke-slate-200" />
                <PolarAngleAxis dataKey="label" tick={{ fontSize: 11, fill: "currentColor" }} className="text-slate-600" />
                <PolarRadiusAxis domain={[0, SCORE_MAX]} tick={false} axisLine={false} />
                <Radar dataKey="avg" className="fill-indigo-500 stroke-indigo-600" fillOpacity={0.25} dot={false} activeDot={false} isAnimationActive={!reduce} />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </Card>
  );
}
