"use client";

import { LoadingBlock } from "@/components/ui/Loading";
import { useEffect, useId, useState } from "react";
import Link from "next/link";
import { Archive, Play, School, Shuffle } from "lucide-react";
import { Button } from "@astryxdesign/core/Button";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { ActionBar } from "@/components/ui/ActionBar";
import { SelectableCard } from "@astryxdesign/core/SelectableCard";
import { SelectableCardGroup } from "@astryxdesign/core/SelectableCardGroup";
import { ToggleButton, ToggleButtonGroup } from "@astryxdesign/core/ToggleButton";
import { MAX_VIDEO_MINUTES, MODE_META } from "@/lib/constants";
import { GG_DEMO_TIMES, PLAN_PRESETS, initialTimes, isGgTimes, loadExamPrefs, recordLimitSec, type ExamTimes } from "@/lib/exam";
import { useProblemsStore } from "@/lib/problems/store";
import type { Problem } from "@/lib/problems/types";
import type { EvalMode } from "@/lib/schema/report";
import { takeGgPreset, takePreferInput } from "@/lib/sample";
import { useSessionStore } from "@/lib/store";
import { koreanDuration, limitsForMode } from "@/lib/timeLimits";

/** 고른 문제: 보관함 무작위 / 보관함의 특정 문제 / 지금 입력 화면의 문제 */
export type ExamChoice = { kind: "random" } | { kind: "problem"; id: string } | { kind: "input" };

export interface ExamSetupResult {
  mode: EvalMode;
  choice: ExamChoice;
  times: ExamTimes;
  autoStop: boolean;
  /** 심층면접: 즉답형을 소리로 읽어 주기 */
  readAloud: boolean;
}

const RANDOM = "__random";
const INPUT = "__input";

function NumberField({
  label,
  value,
  onChange,
  presets,
  max,
  hint,
}: {
  label: string;
  value: number | null;
  onChange: (v: number | null) => void;
  presets?: number[];
  max: number;
  hint?: string;
}) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-slate-700">
        {label}
      </label>
      <div className="flex flex-wrap items-center gap-1.5">
        <input
          id={id}
          type="number"
          min={1}
          max={max}
          value={value ?? ""}
          onChange={(e) => {
            const n = Number(e.target.value);
            onChange(e.target.value === "" || !Number.isFinite(n) || n <= 0 ? null : Math.min(max, n));
          }}
          className="h-10 w-20 rounded-lg border border-slate-300 bg-white px-2.5 text-base tabular-nums sm:text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
        />
        <span className="text-sm text-slate-500">분</span>
        {presets && (
          <ToggleButtonGroup
            label={`${label} 빠르게 고르기`}
            value={value === null ? null : String(value)}
            onChange={(v) => v && onChange(Number(v))}
            className="rounded-lg bg-slate-100 p-0.5"
          >
            {presets.map((p) => (
              <ToggleButton key={p} value={String(p)} label={`${p}분`} />
            ))}
          </ToggleButtonGroup>
        )}
      </div>
      {hint && <p className="text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

/** 실전 모드 준비: 모드 · 문제(무작위/선택) · 구상·답변 시간 · 자동 종료 */
export function ExamSetup({ onStart, busy, error }: { onStart: (r: ExamSetupResult) => void; busy: boolean; error: string | null }) {
  const sessionMode = useSessionStore((s) => s.mode);
  const hasInput = useSessionStore((s) => s.promptText.trim().length > 0 || s.promptFiles.length > 0);
  const problems = useProblemsStore((s) => s.problems);
  const status = useProblemsStore((s) => s.status);
  const [prefs] = useState(loadExamPrefs);
  const [mode, setMode] = useState<EvalMode>(sessionMode);
  const [pick, setPick] = useState<string>(() => (takePreferInput() ? INPUT : RANDOM));
  // 실연 준비 화면에서 왔으면 경기형 시간으로 (수업실연 모드)
  const [ggStart] = useState(takeGgPreset);
  const [times, setTimes] = useState<ExamTimes>(() =>
    ggStart && sessionMode === "demo" ? { ...GG_DEMO_TIMES } : initialTimes(sessionMode, null, prefs.planMin[sessionMode] ?? null),
  );
  const [autoStop, setAutoStop] = useState(prefs.autoStop);
  const [readAloud, setReadAloud] = useState(prefs.readAloud);
  const selectId = useId();

  useEffect(() => {
    void useProblemsStore.getState().load();
  }, []);

  const list = problems.filter((p) => p.mode === mode).sort((a, b) => a.title.localeCompare(b.title, "ko"));
  const inputOk = hasInput && sessionMode === mode;
  const value = pick === RANDOM && list.length === 0 && inputOk ? INPUT : pick;
  const canStart = (value === RANDOM && list.length > 0) || (value === INPUT && inputOk) || list.some((p) => p.id === value);
  const limit = recordLimitSec(mode, times);

  function changeMode(m: EvalMode) {
    setMode(m);
    setPick(RANDOM);
    setTimes(initialTimes(m, null, prefs.planMin[m] ?? null));
  }

  function changePick(v: string) {
    setPick(v);
    const p: Problem | undefined = list.find((x) => x.id === v);
    const limits = p ? p.timeLimits : v === INPUT ? limitsForMode(useSessionStore.getState().timeLimits, mode) : null;
    setTimes((t) => ({ ...initialTimes(mode, limits, null), planMin: t.planMin }));
  }

  function start() {
    const choice: ExamChoice = value === RANDOM ? { kind: "random" } : value === INPUT ? { kind: "input" } : { kind: "problem", id: value };
    onStart({ mode, choice, times, autoStop, readAloud });
  }

  return (
    <div className="space-y-5">
      <SelectableCardGroup label="시험 유형" value={mode} onChange={(m: string) => changeMode(m as EvalMode)} controlClassName="flex! flex-wrap gap-2">
        {(["demo", "interview"] as const).map((m) => (
          <SelectableCard key={m} value={m} label={MODE_META[m].label} padding={2}>
            <span className="block px-2 text-sm font-semibold">{MODE_META[m].label}</span>
          </SelectableCard>
        ))}
      </SelectableCardGroup>

      <div className="space-y-1.5">
        <label htmlFor={selectId} className="flex items-center gap-1.5 text-sm font-medium text-slate-700">
          <Archive className="size-4 text-indigo-600" aria-hidden /> 문제
        </label>
        {status !== "ready" && status !== "error" ? (
          <LoadingBlock label="문제 보관함을 불러오는 중…" lines={[44]} />
        ) : list.length === 0 && !inputOk ? (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
            {MODE_META[mode].label} 문제가 보관함에 없어요.{" "}
            <Link href="/" className="font-medium underline">
              새 분석
            </Link>
            에서 문제를 적고 <b>이 문제 보관하기</b>를 눌러 두면 여기서 무작위로 뽑을 수 있어요.
          </p>
        ) : (
          <>
            <select
              id={selectId}
              value={value}
              onChange={(e) => changePick(e.target.value)}
              className="h-11 w-full max-w-md rounded-xl border border-slate-300 bg-white px-3 text-base sm:text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
            >
              {list.length > 0 && <option value={RANDOM}>무작위로 뽑기 (보관함 {list.length}문제 중)</option>}
              {inputOk && <option value={INPUT}>새 분석 화면에 입력한 문제</option>}
              {list.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
            <p className="flex items-center gap-1 text-xs text-slate-500">
              {value === RANDOM ? (
                <>
                  <Shuffle className="size-3.5" aria-hidden /> 시작하면 문제가 공개돼요. 무작위일 때는 아래 시간 조건을 써요.
                </>
              ) : (
                "고른 문제의 시간 조건을 불러왔어요. 바꿔도 돼요."
              )}
            </p>
          </>
        )}
      </div>

      {mode === "demo" && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <ToggleButton
            label="경기 중등형 (구상 20분 · 수업설계역량 5분 · 수업실연 15분)"
            isPressed={isGgTimes(times)}
            onPressedChange={(on) => setTimes((t) => (on ? { ...t, ...GG_DEMO_TIMES } : { ...t, designMin: null }))}
            icon={<School className="size-4" aria-hidden />}
            className="toggle-strong"
          >
            경기 중등형
          </ToggleButton>
          <span className="text-xs text-slate-500">구상 20분 → 앉아서 수업 설계 5분 → 칠판 앞 실연 15분, 한 번에 녹화</span>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <NumberField
          label="구상 시간"
          value={times.planMin}
          onChange={(v) => setTimes((t) => ({ ...t, planMin: v ?? t.planMin }))}
          presets={PLAN_PRESETS[mode]}
          max={180}
          hint={mode === "demo" ? "문제지를 보며 수업을 구상하는 시간" : "구상형 문항을 보고 답을 준비하는 시간"}
        />
        {mode === "demo" ? (
          <div className="grid grid-cols-2 gap-3">
            <NumberField
              label="수업설계역량"
              value={times.designMin}
              onChange={(v) => setTimes((t) => ({ ...t, designMin: v }))}
              max={30}
              hint="앉아서 설계 설명 · 없으면 비움"
            />
            <NumberField
              label="수업실연 시간"
              value={times.lessonMin}
              onChange={(v) => setTimes((t) => ({ ...t, lessonMin: v }))}
              presets={[10, 15]}
              max={60}
            />
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <NumberField label="구상형 답변" value={times.preparedMin} onChange={(v) => setTimes((t) => ({ ...t, preparedMin: v }))} max={60} />
            <NumberField label="즉답형 답변" value={times.instantMin} onChange={(v) => setTimes((t) => ({ ...t, instantMin: v }))} max={30} />
          </div>
        )}
      </div>

      {mode === "interview" && (
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-600">
          문항 글에서 <b>&lsquo;즉답형&rsquo;이 들어간 줄부터</b>는 구상 시간에 보여 주지 않고, 녹화 중 구상형 답변 시간이 끝나면(또는 &lsquo;즉답형
          보기&rsquo;를 누르면) 화면에 띄워요.
        </p>
      )}

      {mode === "interview" && (
        <CheckboxInput
          label="즉답형 문항을 소리로 읽어 주기"
          description="면접관처럼 이 컴퓨터의 한국어 음성으로 읽어 줘요(비용 없음). 읽는 몇 초 동안은 녹화 소리만 잠깐 꺼서, AI가 읽어 준 목소리를 내 답변으로 착각하지 않게 해요."
          value={readAloud}
          onChange={setReadAloud}
        />
      )}

      <CheckboxInput
        label="제한 시간이 되면 녹화 자동 종료"
        description={
          limit.sec
            ? `${koreanDuration(limit.sec)}에 끝나요${limit.capped ? ` (분석할 수 있는 최대 길이 ${MAX_VIDEO_MINUTES}분으로 맞춤)` : ""}. 끄면 시간이 넘어도 계속 녹화하고 초과 시간을 보여 줘요.`
            : `답변 시간을 넣으면 그 시간에 끝나요. 없으면 직접 종료하세요(최대 ${MAX_VIDEO_MINUTES}분).`
        }
        value={autoStop}
        onChange={setAutoStop}
      />

      <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-600">
        시작하면 카메라·마이크 권한을 먼저 확인해요. 구상하는 동안에는 카메라가 꺼져 있고, 구상 시간이 끝나면 5초 뒤 자동으로 녹화가 시작돼요.
        학생이나 다른 사람이 화면에 나오지 않게 해 주세요.
      </div>

      {error && (
        <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {error}
        </p>
      )}

      {/* 휴대폰: 요약 한 줄 위, 시작 버튼은 아래에 꽉 차게(경기형 요약이 잘리지 않게) */}
      <ActionBar label="실전 시작하기" className="flex-wrap gap-y-2">
        <p className="min-w-0 basis-full truncate text-sm text-slate-600 sm:basis-auto sm:flex-1">
          {MODE_META[mode].label} · 구상 {times.planMin}분
          {mode === "demo" && times.designMin ? ` · 설계 ${times.designMin}분 · 실연 ${times.lessonMin ?? "-"}분` : limit.sec ? ` · 답변 ${koreanDuration(limit.sec)}` : ""}
        </p>
        <Button
          className="w-full sm:w-auto"
          label={busy ? "카메라 확인 중…" : "실전 시작"}
          variant="primary"
          size="lg"
          isDisabled={!canStart}
          isLoading={busy}
          icon={<Play className="size-4 fill-current" aria-hidden />}
          onClick={start}
        />
      </ActionBar>
    </div>
  );
}
