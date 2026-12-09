import { Target } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/Card";
import { TimestampButton } from "@/components/report/TimestampButton";
import { pickPriorities } from "@/lib/followUp";
import type { AnalysisReport } from "@/lib/schema/report";

/** 이 카드의 id (리포트 첫 카드의 '집중할 점 3가지 보기' 버튼이 그리로 내려감) */
export const NEXT_PRACTICE_ID = "next-practice";

/**
 * 다음 연습에서 집중할 점 (보완이 가장 시급한 3가지)
 * 같은 기준으로 고른 항목을 다음 연습 때 '지난 피드백 반영 확인'에서 다시 점검합니다.
 */
export function NextPracticeCard({ report }: { report: AnalysisReport }) {
  const items = pickPriorities(report, 3);
  if (items.length === 0) return null;
  return (
    <Card id={NEXT_PRACTICE_ID} outerClassName="scroll-mt-20">
      <CardHeader
        icon={Target}
        title="다음 연습에서 집중할 점"
        description="보완이 가장 시급한 순서로 골랐어요 · 시간을 누르면 그 장면으로 이동"
      />
      <ol className="divide-y divide-slate-100">
        {items.map((item, i) => (
          <li key={item.text} className="flex gap-3 px-5 py-3.5">
            <span className="grid size-6 shrink-0 place-items-center rounded-full bg-indigo-600 text-xs font-bold text-white">
              {i + 1}
            </span>
            <div className="min-w-0 flex-1">
              <span className="text-xs font-medium text-indigo-700">{item.label}</span>
              <p className="mt-0.5 text-sm leading-relaxed text-slate-800">{item.text}</p>
            </div>
            <TimestampButton start={item.at} className="self-start" />
          </li>
        ))}
      </ol>
      <p className="border-t border-slate-100 px-5 py-2.5 text-xs text-slate-500">
        같은 문제로 다시 연습할 때 입력 화면의 &lsquo;지난 연습과 비교&rsquo;를 켜 두면, 이 점들이 고쳐졌는지 AI가 함께 확인해요.
      </p>
    </Card>
  );
}
