"use client";

import { ToggleButton } from "@astryxdesign/core/ToggleButton";
import { useEffect, useState } from "react";
import clsx from "clsx";
import { Star } from "lucide-react";
import { EXEMPLAR_MAX, useExemplarStore, type Exemplar } from "@/lib/exemplars";
import type { EvalMode } from "@/lib/schema/report";
import { useSessionStore } from "@/lib/store";

/** 장면 피드백·대체 표현을 '모범 피드백 예시'로 저장/해제 (샘플 리포트에서는 숨김) */
export function ExemplarButton({ exemplar, mode }: { exemplar: Exemplar; mode: EvalMode }) {
  const available = useSessionStore((s) => Boolean(s.viewing || s.report));
  const saved = useExemplarStore((s) => s.byMode[mode].some((x) => x.id === exemplar.id));
  const [full, setFull] = useState(false);
  useEffect(() => useExemplarStore.getState().load(), []);
  if (!available) return null;

  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <ToggleButton
        label={saved ? "모범 예시로 저장됨" : "모범 예시로 저장"}
        size="sm"
        isPressed={saved}
        onPressedChange={() => setFull(!useExemplarStore.getState().toggle(mode, exemplar))}
        tooltip="다음 분석 때 AI가 이 피드백의 문체·깊이를 참고해요"
        icon={<Star className={clsx("size-3.5", saved && "fill-amber-400 text-amber-500")} aria-hidden />}
      />
      {full && !saved && (
        <span role="alert" className="text-xs text-rose-600">
          {EXEMPLAR_MAX}개까지예요. 입력 화면의 &lsquo;모범 피드백 예시&rsquo;에서 하나를 빼 주세요.
        </span>
      )}
    </span>
  );
}
