"use client";

import { Skeleton } from "@astryxdesign/core/Skeleton";

/** 불러오는 동안 보일 자리 (Astryx Skeleton) — 화면 읽기에는 label을 알림. lines: 카드처럼 보일 줄 높이(px) 목록 */
export function LoadingBlock({ label, lines = [24, 120, 120] }: { label: string; lines?: number[] }) {
  return (
    <div role="status" aria-live="polite" className="space-y-3">
      <span className="sr-only">{label}</span>
      {lines.map((h, i) => (
        <Skeleton key={i} height={h} width={i === 0 ? "40%" : "100%"} radius={i === 0 ? 2 : 4} index={i} />
      ))}
    </div>
  );
}
