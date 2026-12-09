"use client";

import { useMemo } from "react";
import { ShieldCheck } from "lucide-react";
import { lintReport, type LintCode } from "@/lib/quality/reportLint";
import type { AnalysisReport } from "@/lib/schema/report";

const LABEL: Record<LintCode, string> = {
  quote_not_in_transcript: "발화 기록에 없는 인용",
  timestamp_out_of_range: "영상 길이를 넘는 시각",
  critical_but_high_score: "반드시 보완인데 점수가 높음",
  strength_but_low_score: "잘한 점인데 점수가 낮음",
  vague_evidence: "막연한 채점 근거",
  unbalanced_segments: "잘한 점·보완점 쏠림",
  missing_opening: "두괄식 판정 빠짐",
  opening_not_in_transcript: "첫 문장 인용이 발화 기록에 없음",
  missing_tail_questions: "꼬리 질문 빠짐",
};

/**
 * 자동 품질 점검 (AI 비용 없음): AI 피드백이 근거 원칙·일관성 규칙을 지켰는지 코드로 확인한 결과.
 * 문제가 없으면 아무것도 보이지 않습니다.
 */
export function QualityNote({ report, durationSec }: { report: AnalysisReport; durationSec: number | null }) {
  const issues = useMemo(() => lintReport(report, { durationSec }), [report, durationSec]);
  if (issues.length === 0) return null;
  return (
    <details className="rounded-2xl border border-amber-200 bg-amber-50/60 px-4 py-3 text-sm">
      <summary className="flex cursor-pointer items-center gap-1.5 font-medium text-amber-900">
        <ShieldCheck className="size-4 text-amber-700" aria-hidden />
        자동 점검: AI 피드백에서 확인해 볼 곳 {issues.length}개
      </summary>
      <p className="mt-1.5 text-slate-700">
        AI가 근거 원칙을 어긴 것 같은 곳이에요. 해당 부분은 영상으로 직접 확인하고, 반복되면 &lsquo;다시 분석&rsquo;을 눌러 보세요.
      </p>
      <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-slate-700">
        {issues.slice(0, 8).map((i, n) => (
          <li key={n}>
            <span className="font-medium">{LABEL[i.code]}</span> — {i.message}
          </li>
        ))}
      </ul>
    </details>
  );
}
