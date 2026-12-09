"use client";

import { useState } from "react";
import { ToggleButton } from "@astryxdesign/core/ToggleButton";
import { Clock, Lightbulb, MessageSquareQuote } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/Card";
import { ExemplarButton } from "@/components/report/ExemplarButton";
import { PracticeButton } from "@/components/report/PracticeButton";
import { exemplarFromSegment } from "@/lib/exemplars";
import { TimestampButton } from "@/components/report/TimestampButton";
import { segmentTarget } from "@/lib/practice/session";
import { SENTIMENT_META } from "@/lib/constants";
import type { Rubric } from "@/lib/rubrics";
import type { SegmentFeedback } from "@/lib/schema/report";

type Sentiment = SegmentFeedback["sentiment"];
const SENTIMENTS: Sentiment[] = ["critical", "improve", "strength"];

/**
 * 구간별 피드백: 장면마다 실제 발화 → 관찰 → 왜 중요한지 → 개선 방법 → 그대로 해 볼 예시
 * (예전 기록에는 자세한 항목이 없을 수 있어 있는 것만 보여 줌)
 */
export function SegmentFeedbackList({ segments, rubric }: { segments: SegmentFeedback[]; rubric: Rubric }) {
  const [sentiment, setSentiment] = useState<Sentiment | null>(null);
  const [stage, setStage] = useState<string | null>(null);

  const areaLabel = (id: string) => rubric.areas.find((a) => a.id === id)?.label ?? id;
  const criterionLabel = (ref: string | undefined) => {
    if (!ref) return null;
    const [a, c] = ref.split(".");
    const area = rubric.areas.find((x) => x.id === a);
    const crit = area?.criteria.find((x) => x.id === c);
    return area && crit ? `${area.label} · ${crit.label}` : null;
  };
  const stages = [...new Set(segments.map((s) => s.stage).filter((v): v is string => Boolean(v)))];
  const shown = segments.filter((s) => (!sentiment || s.sentiment === sentiment) && (!stage || s.stage === stage));

  return (
    <Card>
      <CardHeader
        icon={Clock}
        title="구간별 피드백"
        description="장면마다 실제 발화 → 관찰 → 왜 중요한지 → 개선 방법 → 그대로 해 볼 예시 · 시간을 누르면 영상이 이동해요"
      />

      <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-100 px-5 py-3 print:hidden">
        <ToggleButton label={`전체 ${segments.length}`} size="sm" className="toggle-strong" isPressed={!sentiment} onPressedChange={() => setSentiment(null)} />
        {SENTIMENTS.map((s) => {
          const n = segments.filter((x) => x.sentiment === s).length;
          return n ? (
            <ToggleButton
              key={s}
              label={`${SENTIMENT_META[s].label} ${n}`}
              size="sm"
              className="toggle-strong"
              isPressed={sentiment === s}
              onPressedChange={(on) => setSentiment(on ? s : null)}
            />
          ) : null;
        })}
        {stages.length > 1 && (
          <>
            <span className="mx-1 h-4 w-px bg-slate-200" aria-hidden />
            {stages.map((st) => (
              <ToggleButton key={st} label={st} size="sm" className="toggle-strong" isPressed={stage === st} onPressedChange={(on) => setStage(on ? st : null)} />
            ))}
          </>
        )}
      </div>

      <ol className="divide-y divide-slate-100">
        {shown.map((seg, i) => {
          const meta = SENTIMENT_META[seg.sentiment];
          const crit = criterionLabel(seg.criterion);
          return (
            <li key={`${seg.start}-${i}`} className="flex flex-col gap-3 px-5 py-4 sm:flex-row">
              <div className="sm:w-36 sm:shrink-0">
                <TimestampButton start={seg.start} end={seg.end} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ring-1 ${meta.className}`}>{meta.label}</span>
                  {seg.stage && <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs text-indigo-700">{seg.stage}</span>}
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{crit ?? areaLabel(seg.area)}</span>
                </div>
                <h3 className="mt-1.5 font-medium">{seg.title}</h3>

                {seg.quote && (
                  <blockquote className="mt-2 border-l-2 border-slate-300 pl-3 text-sm italic leading-relaxed text-slate-600">
                    “{seg.quote}”
                  </blockquote>
                )}
                <p className="mt-2 text-sm leading-relaxed text-slate-700">{seg.observation}</p>
                {seg.why && (
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                    <span className="font-medium text-slate-700">{seg.sentiment === "strength" ? "왜 좋은가요? " : "왜 중요한가요? "}</span>
                    {seg.why}
                  </p>
                )}
                <p className="mt-2 flex gap-2 rounded-lg bg-amber-50/70 px-3 py-2 text-sm leading-relaxed text-slate-800">
                  <Lightbulb className="mt-0.5 size-4 shrink-0 text-amber-500" aria-hidden />
                  <span>
                    <span className="font-medium">{seg.sentiment === "strength" ? "더 발전시키려면 " : "이렇게 바꿔 보세요 "}</span>
                    {seg.suggestion}
                  </span>
                </p>
                {seg.example && (
                  <div className="mt-2 rounded-lg bg-indigo-50/70 px-3 py-2 text-sm leading-relaxed">
                    <p className="mb-0.5 flex items-center gap-1 text-xs font-semibold text-indigo-700">
                      <MessageSquareQuote className="size-3.5" aria-hidden /> 그대로 해 보기
                    </p>
                    <p className="text-indigo-950">{seg.example}</p>
                  </div>
                )}
                <div className="mt-2 flex flex-wrap items-center gap-2 print:hidden">
                  {seg.sentiment !== "strength" && <PracticeButton target={segmentTarget(seg, rubric)} />}
                  <ExemplarButton exemplar={exemplarFromSegment(seg)} mode={rubric.mode} />
                </div>
              </div>
            </li>
          );
        })}
        {shown.length === 0 && <li className="px-5 py-8 text-center text-sm text-slate-500">조건에 맞는 장면이 없어요.</li>}
      </ol>
    </Card>
  );
}
