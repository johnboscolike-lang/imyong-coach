"use client";

import clsx from "clsx";
import { Button } from "@astryxdesign/core/Button";
import { CirclePlay } from "lucide-react";
import { parseTimestamp } from "@/lib/format";
import { useVideoSeek } from "@/components/report/VideoSeekContext";

export function TimestampButton({ start, end, className }: { start: string; end?: string; className?: string }) {
  const { hasVideo, seekTo } = useVideoSeek();
  if (!start) return null; // 특정 장면이 없는 근거
  const range = end && end !== start ? `${start} – ${end}` : start;
  return (
    <span className={clsx("inline-flex shrink-0 font-mono tabular-nums", className)}>
      <Button
        label={range}
        size="sm"
        isDisabled={!hasVideo}
        tooltip={hasVideo ? `${start} 장면으로 이동` : "영상을 업로드하면 해당 장면으로 이동할 수 있어요"}
        icon={<CirclePlay className="size-3.5" aria-hidden />}
        onClick={() => seekTo(parseTimestamp(start))}
      />
    </span>
  );
}

/**
 * 근거 인용 칩: 영상 속 발화를 따옴표로 보여 주고, 누르면 그 장면으로 영상이 이동(영상이 없거나 시각이 없으면 글만).
 * 휴대폰에서 손가락으로 누르기 쉬운 크기(44px 이상).
 */
export function EvidenceChip({ at, quote }: { at?: string; quote: string }) {
  const { hasVideo, seekTo } = useVideoSeek();
  const body = (
    <>
      <span className="text-sm leading-relaxed text-slate-700">{quote}</span>
    </>
  );
  if (!at || !hasVideo) {
    return (
      <div className="flex flex-wrap items-start gap-2 rounded-xl bg-slate-50 px-3 py-2">
        {at && <TimestampButton start={at} />}
        <p className="min-w-0 flex-1">{body}</p>
      </div>
    );
  }
  return (
    <button
      type="button"
      onClick={() => seekTo(parseTimestamp(at))}
      aria-label={`${at} 장면 보기: ${quote}`}
      className="press group flex min-h-11 w-full items-start gap-2.5 rounded-xl bg-indigo-50/60 px-3 py-2 text-left ring-1 ring-indigo-100 outline-none hover:bg-indigo-50 focus-visible:ring-2 focus-visible:ring-indigo-500"
    >
      <span className="mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-indigo-700 ring-1 ring-indigo-200">
        <CirclePlay className="size-3.5" aria-hidden />
        {at}
      </span>
      <span className="min-w-0 flex-1">{body}</span>
    </button>
  );
}
