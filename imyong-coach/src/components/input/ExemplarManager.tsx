"use client";

import { Button } from "@astryxdesign/core/Button";
import { useEffect } from "react";
import { Star, X } from "lucide-react";
import { MODE_META } from "@/lib/constants";
import { EXEMPLAR_MAX, exemplarTitle, useExemplarStore } from "@/lib/exemplars";
import { useSessionStore } from "@/lib/store";

/** 입력 화면 1단계: 리포트에서 고른 모범 피드백 예시 보기·빼기·사용 여부 */
export function ExemplarManager() {
  const mode = useSessionStore((s) => s.mode);
  const list = useExemplarStore((s) => s.byMode[mode]);
  const on = useExemplarStore((s) => s.on[mode]);
  useEffect(() => useExemplarStore.getState().load(), []);

  return (
    <details className="group" open={list.length > 0}>
      <summary className="flex cursor-pointer select-none items-center gap-1.5 text-sm font-medium text-slate-700">
        <Star className="size-4 text-amber-500" aria-hidden />
        모범 피드백 예시{" "}
        <span className="font-normal text-slate-500">
          ({MODE_META[mode].label} · {list.length}/{EXEMPLAR_MAX}개{list.length > 0 && !on ? " · 사용 안 함" : ""})
        </span>
      </summary>
      <div className="mt-2 space-y-2 text-sm">
        <p className="text-xs text-slate-500">
          리포트의 구간 피드백·대체 표현에서 &lsquo;모범 예시로 저장&rsquo;을 누르면 여기에 모여요. 분석할 때 AI가 이 예시의 문체·구체성·깊이를
          참고해요(내용을 베끼지는 않아요). 예시 하나에 입력 토큰이 조금 늘어요.
        </p>
        {list.length === 0 ? (
          <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">아직 고른 예시가 없어요.</p>
        ) : (
          <>
            <ul className="space-y-1.5">
              {list.map((e) => (
                <li key={e.id} className="flex items-start gap-2 rounded-lg bg-amber-50/60 px-3 py-2 ring-1 ring-amber-100">
                  <span className="shrink-0 rounded bg-white px-1.5 py-px text-xs font-medium text-amber-800 ring-1 ring-amber-200">
                    {e.kind === "segment" ? "구간 피드백" : MODE_META[mode].alternativeLabel}
                  </span>
                  <span className="min-w-0 flex-1 text-xs leading-relaxed text-slate-700">{exemplarTitle(e)}</span>
                  <Button
                    label={`예시 빼기: ${exemplarTitle(e)}`}
                    tooltip="예시 빼기"
                    size="sm"
                    variant="ghost"
                    isIconOnly
                    icon={<X className="size-3.5" aria-hidden />}
                    onClick={() => useExemplarStore.getState().remove(mode, e.id)}
                  />
                </li>
              ))}
            </ul>
            <label className="flex items-center gap-2 text-xs text-slate-600">
              <input type="checkbox" checked={on} onChange={(e) => useExemplarStore.getState().setOn(mode, e.target.checked)} />
              다음 분석에 예시 사용하기
            </label>
          </>
        )}
      </div>
    </details>
  );
}
