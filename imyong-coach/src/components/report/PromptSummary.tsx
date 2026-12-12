"use client";

import { Card as AstryxCard } from "@astryxdesign/core/Card";
import Image from "next/image";
import { FileText, MessageSquarePlus, Timer } from "lucide-react";
import { MODE_META } from "@/lib/constants";
import type { EvalMode } from "@/lib/schema/report";
import type { PromptAttachment } from "@/lib/store";
import { hasLimits, koreanDuration, type TimeLimits } from "@/lib/timeLimits";

export function PromptSummary({
  mode,
  text,
  attachments,
  timeLimits,
  requests,
}: {
  mode: EvalMode;
  text: string;
  /** 문제지 첨부 (저장된 기록에는 없음) */
  attachments: PromptAttachment[];
  timeLimits?: TimeLimits | null;
  /** AI에게 덧붙인 요청 사항 */
  requests?: string;
}) {
  const showTime = hasLimits(timeLimits);
  const empty = !text.trim() && attachments.length === 0 && !showTime && !requests?.trim();
  const timeParts = timeLimits
    ? [
        timeLimits.designMin ? `수업설계 ${koreanDuration(timeLimits.designMin * 60)}` : null,
        timeLimits.lessonMin ? `실연 ${koreanDuration(timeLimits.lessonMin * 60)}` : null,
        timeLimits.preparedMin ? `구상형 ${koreanDuration(timeLimits.preparedMin * 60)}` : null,
        timeLimits.instantMin ? `즉답형 ${koreanDuration(timeLimits.instantMin * 60)}` : null,
      ].filter(Boolean)
    : [];
  return (
    <AstryxCard elevation="low" padding={0}>
    <details className="group" open={!empty}>
      <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-medium">
        <FileText className="size-4 text-indigo-600" aria-hidden />
        {mode === "demo" ? "입력한 수업 조건" : "입력한 면접 문항"}
        <span className="ml-auto rounded-full bg-slate-100 px-2 py-0.5 text-xs font-normal text-slate-600">
          {MODE_META[mode].label}
        </span>
      </summary>
      <div className="space-y-3 border-t border-slate-100 px-4 py-3">
        {showTime && (
          <p className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
            <Timer className="size-3.5 text-indigo-600" aria-hidden />
            <span className="font-medium">시간 조건</span>
            {timeParts.length > 0 ? timeParts.join(" · ") : "메모만 입력"}
          </p>
        )}
        {empty ? (
          <p className="text-sm text-slate-500">입력한 문제가 없습니다. 영상만으로 분석합니다.</p>
        ) : (
          <>
            {text.trim() && (
              <p className="max-h-48 overflow-y-auto whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
                {text}
              </p>
            )}
            {attachments.length > 0 && (
              <ul className="grid grid-cols-3 gap-2">
                {attachments.map((att, i) => (
                  <li key={att.id} className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                    {att.kind === "image" ? (
                      <a href={att.url} target="_blank" rel="noreferrer" className="relative block aspect-[3/4]" title="크게 보기">
                        <Image src={att.url} alt={`첨부한 문제지 ${i + 1}`} fill unoptimized className="object-cover" />
                      </a>
                    ) : (
                      <a
                        href={att.url}
                        target="_blank"
                        rel="noreferrer"
                        className="flex aspect-[3/4] flex-col items-center justify-center gap-1 text-xs font-semibold text-slate-600"
                        title="PDF 열기"
                      >
                        <FileText className="size-6 text-rose-500" aria-hidden /> PDF
                      </a>
                    )}
                    <p className="truncate px-1.5 py-1 text-xs text-slate-500" title={att.file.name}>
                      {i + 1}. {att.file.name}
                    </p>
                  </li>
                ))}
              </ul>
            )}
            {requests?.trim() && (
              <div className="rounded-lg bg-indigo-50/60 px-3 py-2 text-xs text-slate-700">
                <p className="mb-0.5 flex items-center gap-1 font-medium text-indigo-700">
                  <MessageSquarePlus className="size-3.5" aria-hidden /> AI에게 요청한 점
                </p>
                <p className="whitespace-pre-wrap">{requests}</p>
              </div>
            )}
          </>
        )}
      </div>
    </details>
    </AstryxCard>
  );
}
