"use client";

import { useEffect, useId } from "react";
import { Sparkles, Timer } from "lucide-react";
import { ToggleButton, ToggleButtonGroup } from "@astryxdesign/core/ToggleButton";
import { useSessionStore } from "@/lib/store";
import { TIME_PRESETS, loadSavedTimeLimits, saveTimeLimits } from "@/lib/timeLimits";

/** 시간 조건 입력 — 시간 관리 채점의 기준이 됩니다. 마지막 입력값은 이 컴퓨터에 기억합니다. */
export function TimeLimitInput() {
  const mode = useSessionStore((s) => s.mode);
  const t = useSessionStore((s) => s.timeLimits);
  const loaded = useSessionStore((s) => s.timeLimitsLoaded);
  const setTimeLimits = useSessionStore((s) => s.setTimeLimits);
  const noteId = useId();

  // 처음 한 번: 이 컴퓨터에 기억해 둔 값 불러오기
  useEffect(() => {
    if (loaded) return;
    setTimeLimits(loadSavedTimeLimits() ?? {}, { loaded: true });
  }, [loaded, setTimeLimits]);

  // 바뀔 때마다 기억
  useEffect(() => {
    if (loaded) saveTimeLimits(t);
  }, [t, loaded]);

  return (
    <div className="space-y-3">
      <p className="flex items-center gap-1.5 text-sm font-medium text-slate-700">
        <Timer className="size-4 text-indigo-600" aria-hidden />
        시간 조건 <span className="font-normal text-slate-500">(선택 · 시간 관리 채점 기준)</span>
      </p>

      {mode === "demo" ? (
        <>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <ToggleButton
              label="경기 중등형 (수업설계역량 5분 + 수업실연 15분)"
              isPressed={t.designMin === 5 && t.lessonMin === 15}
              onPressedChange={(on) => setTimeLimits(on ? { designMin: 5, lessonMin: 15 } : { designMin: null })}
              icon={<Sparkles className="size-4" aria-hidden />}
              className="toggle-strong"
            >
              경기 중등형
            </ToggleButton>
            <span className="text-xs text-slate-500">앉아서 수업 설계 5분 → 칠판 앞 실연 15분 (2026~ 경기 중등·특수)</span>
          </div>
          <MinuteField
            label="수업실연 제한 시간"
            value={t.lessonMin}
            presets={TIME_PRESETS.lesson}
            onChange={(lessonMin) => setTimeLimits({ lessonMin })}
          />
          <MinuteField
            label="수업설계역량"
            hint="실연 앞에 앉아서 설계 설명 (없으면 비움)"
            value={t.designMin ?? null}
            presets={TIME_PRESETS.design}
            onChange={(designMin) => setTimeLimits({ designMin })}
          />
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <ToggleButton
              label="평가원 10분형 (구상형 1문항 4분 · 즉답형 2문항 각 2분 30초)"
              isPressed={t.preparedMin === 4 && t.instantMin === 5}
              onPressedChange={(on) => setTimeLimits(on ? { preparedMin: 4, instantMin: 5 } : { preparedMin: null, instantMin: null })}
              icon={<Sparkles className="size-4" aria-hidden />}
              className="toggle-strong"
            >
              평가원 10분형
            </ToggleButton>
            <span className="text-xs text-slate-500">구상형 4분 · 즉답형 2문항 각 2분 30초 · 지역마다 달라요 (예: 경기 15분)</span>
          </div>
          <MinuteField
            label="구상형 답변 시간"
            hint="구상형 문항 전체 합계"
            value={t.preparedMin}
            presets={TIME_PRESETS.prepared}
            onChange={(preparedMin) => setTimeLimits({ preparedMin })}
          />
          <MinuteField
            label="즉답형 답변 시간"
            hint="즉답형 문항 전체 합계"
            value={t.instantMin}
            presets={TIME_PRESETS.instant}
            onChange={(instantMin) => setTimeLimits({ instantMin })}
          />
        </>
      )}

      <div>
        <label htmlFor={noteId} className="mb-1 block text-xs font-medium text-slate-600">
          시도교육청 조건 메모 <span className="font-normal text-slate-500">(선택)</span>
        </label>
        <textarea
          id={noteId}
          value={t.note}
          onChange={(e) => setTimeLimits({ note: e.target.value })}
          rows={2}
          placeholder={
            mode === "demo"
              ? "예) 구상 60분 후 실연 20분, 판서 가능, 학생 없이 진행"
              : "예) 구상 10분 → 구상형 3문항 답변 10분, 즉답형 1문항은 구상 없이 바로 답변"
          }
          className="w-full resize-y rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
        />
      </div>
    </div>
  );
}

function MinuteField({
  label,
  hint,
  value,
  presets,
  onChange,
}: {
  label: string;
  hint?: string;
  value: number | null;
  presets: readonly number[];
  onChange: (v: number | null) => void;
}) {
  const id = useId();
  return (
    <div className="grid gap-2 sm:grid-cols-[9rem_1fr] sm:items-center sm:gap-x-3">
      <label htmlFor={id} className="text-sm font-medium text-slate-700">
        {label}
        {hint && <span className="block text-xs font-normal text-slate-500">{hint}</span>}
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-1.5">
          <input
            id={id}
            type="number"
            inputMode="decimal"
            min={0.5}
            max={180}
            step={0.5}
            value={value ?? ""}
            onChange={(e) => {
              const v = e.target.value === "" ? null : Number(e.target.value);
              onChange(v !== null && Number.isFinite(v) && v > 0 ? v : null);
            }}
            placeholder="-"
            className="h-10 w-20 rounded-lg border border-slate-300 bg-white px-2.5 text-right text-base tabular-nums focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 sm:text-sm"
          />
          <span className="text-sm text-slate-500">분</span>
        </span>
        {/* Astryx ToggleButtonGroup: 하나만 고름, 고른 것을 다시 누르면 비움. 손가락이면 누르는 곳이 44px까지 넓어짐 */}
        <ToggleButtonGroup
          label={`${label} 빠른 선택`}
          value={value === null ? null : String(value)}
          onChange={(v) => onChange(typeof v === "string" ? Number(v) : null)}
          className="rounded-xl bg-slate-100 p-0.5"
        >
          {presets.map((p) => (
            <ToggleButton key={p} value={String(p)} label={`${p}분`} />
          ))}
        </ToggleButtonGroup>
      </div>
    </div>
  );
}
