"use client";

import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Target } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/Card";
import { Delta } from "@/components/history/Delta";
import { SCORE_MAX, type Rubric } from "@/lib/rubrics";

/** 목표선: '우수'(4점) */
const GOAL = 4;

/**
 * 가장 약한 영역 추이 (Recharts): 최근 회차에서 가장 낮은 영역 하나를 골라 회차별 점수를 선으로.
 * 계열이 하나라 범례 없이 제목이 이름. 휴대폰 너비에 맞춰 늘고 줄며, 표 대신 아래 한 줄 요약과 화면 읽기용 설명이 있음.
 */
export function WeakestAreaChart({ rubric, rounds }: { rubric: Rubric; rounds: { round: number; areas: number[]; date: string }[] }) {
  if (rounds.length === 0) return null;
  const latest = rounds[rounds.length - 1].areas;
  const wi = latest.reduce((m, v, i) => (v < latest[m] ? i : m), 0);
  const area = rubric.areas[wi];
  const data = rounds.map((r) => ({ name: `${r.round}회`, date: r.date, value: Number(r.areas[wi].toFixed(2)) }));
  const first = data[0].value;
  const last = data[data.length - 1].value;
  const summary = `${area.label}: ${data.map((d) => `${d.name} ${d.value.toFixed(1)}점`).join(", ")}`;

  return (
    <Card>
      <CardHeader icon={Target} title={`가장 약한 영역 추이 · ${area.label}`} description={`최근 회차에서 가장 낮은 영역 · ${SCORE_MAX}점 만점 · 점선은 목표(우수 ${GOAL}점)`} />
      <div className="px-2 pb-4 pt-3 sm:px-4">
        <p className="flex flex-wrap items-baseline gap-x-3 px-3 text-sm text-slate-500">
          <span>
            최근 <b className="text-lg text-slate-900">{last.toFixed(1)}</b>점
          </span>
          {data.length > 1 && (
            <span>
              첫 회 대비 <Delta value={last - first} digits={1} unit="점" />
            </span>
          )}
          <span>목표까지 {Math.max(0, GOAL - last).toFixed(1)}점</span>
        </p>
        <div role="img" aria-label={`가장 약한 영역 추이 그래프. ${summary}`} className="mt-2 h-44 sm:h-56">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 12, right: 16, bottom: 4, left: -16 }} accessibilityLayer={false}>
              <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: "var(--chart-text)" }} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={16} />
              <YAxis domain={[0, SCORE_MAX]} ticks={[0, 1, 2, 3, 4, 5]} tick={{ fontSize: 11, fill: "var(--chart-text)" }} tickLine={false} axisLine={false} width={40} />
              <ReferenceLine y={GOAL} stroke="var(--chart-ref)" strokeDasharray="4 4" />
              <Tooltip
                cursor={{ stroke: "var(--chart-ref)", strokeWidth: 1 }}
                formatter={(v) => [`${Number(v).toFixed(1)}점`, area.label]}
                labelFormatter={(l, p) => `${l} · ${p?.[0]?.payload?.date ?? ""}`}
                contentStyle={{ borderRadius: 10, border: "1px solid var(--chart-grid)", background: "var(--surface, #fff)", fontSize: 12 }}
              />
              <Line
                type="monotone"
                dataKey="value"
                stroke="var(--chart-accent)"
                strokeWidth={2}
                dot={{ r: 4, fill: "var(--chart-accent)", stroke: "var(--surface, #fff)", strokeWidth: 2 }}
                activeDot={{ r: 6 }}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    </Card>
  );
}
