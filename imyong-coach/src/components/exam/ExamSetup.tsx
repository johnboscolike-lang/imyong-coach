"use client";

import { useEffect, useId, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { Archive, Play, Shuffle } from "lucide-react";
import { MODE_META } from "@/lib/constants";
import { PLAN_PRESETS, initialTimes, loadExamPrefs, recordLimitSec, type ExamTimes } from "@/lib/exam";
import { useProblemsStore } from "@/lib/problems/store";
import type { Problem } from "@/lib/problems/types";
import type { EvalMode } from "@/lib/schema/report";
import { takePreferInput } from "@/lib/sample";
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
          className="w-20 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm tabular-nums focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
        />
        <span className="text-sm text-slate-500">분</span>
        {presets?.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => onChange(p)}
            aria-pressed={value === p}
            className={clsx(
              "rounded-md px-2 py-2 text-xs font-medium sm:py-1",
              value === p ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200",
            )}
          >
            {p}분
          </button>
        ))}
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
  const [times, setTimes] = useState<ExamTimes>(() => initialTimes(sessionMode, null, prefs.planMin[sessionMode] ?? null));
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
      <fieldset className="flex flex-wrap gap-2">
        <legend className="mb-2 text-sm font-medium text-slate-700">시험 유형</legend>
        {(["demo", "interview"] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => changeMode(m)}
            aria-pressed={mode === m}
            className={clsx(
              "rounded-xl border px-4 py-2 text-sm font-semibold",
              mode === m ? "border-indigo-600 bg-indigo-50 text-indigo-800" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300",
            )}
          >
            {MODE_META[m].label}
          </button>
        ))}
      </fieldset>

      <div className="space-y-1.5">
        <label htmlFor={selectId} className="flex items-center gap-1.5 text-sm font-medium text-slate-700">
          <Archive className="size-4 text-indigo-600" aria-hidden /> 문제
        </label>
        {status !== "ready" && status !== "error" ? (
          <p className="text-sm text-slate-500">문제 보관함을 불러오는 중…</p>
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
              className="w-full max-w-md rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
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
          <NumberField
            label="수업실연 시간"
            value={times.lessonMin}
            onChange={(v) => setTimes((t) => ({ ...t, lessonMin: v }))}
            presets={[10, 15]}
            max={60}
          />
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
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={readAloud} onChange={(e) => setReadAloud(e.target.checked)} className="mt-0.5 size-4 accent-indigo-600" />
          <span>
            <span className="font-medium text-slate-700">즉답형 문항을 소리로 읽어 주기</span>
            <span className="block text-xs text-slate-500">
              면접관처럼 이 컴퓨터의 한국어 음성으로 읽어 줘요(비용 없음). 읽는 몇 초 동안은 녹화 소리만 잠깐 꺼서, AI가 읽어 준 목소리를 내
              답변으로 착각하지 않게 해요.
            </span>
          </span>
        </label>
      )}

      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" checked={autoStop} onChange={(e) => setAutoStop(e.target.checked)} className="mt-0.5 size-4 accent-indigo-600" />
        <span>
          <span className="font-medium text-slate-700">제한 시간이 되면 녹화 자동 종료</span>
          <span className="block text-xs text-slate-500">
            {limit.sec
              ? `${koreanDuration(limit.sec)}에 끝나요${limit.capped ? " (분석할 수 있는 최대 길이 15분으로 맞춤)" : ""}. 끄면 시간이 넘어도 계속 녹화하고 초과 시간을 보여 줘요.`
              : "답변 시간을 넣으면 그 시간에 끝나요. 없으면 직접 종료하세요(최대 15분)."}
          </span>
        </span>
      </label>

      <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-600">
        시작하면 카메라·마이크 권한을 먼저 확인해요. 구상하는 동안에는 카메라가 꺼져 있고, 구상 시간이 끝나면 5초 뒤 자동으로 녹화가 시작돼요.
        학생이나 다른 사람이 화면에 나오지 않게 해 주세요.
      </div>

      {error && (
        <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {error}
        </p>
      )}

      <button
        type="button"
        onClick={start}
        disabled={!canStart || busy}
        className="flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300"
      >
        <Play className="size-4" aria-hidden /> {busy ? "카메라 확인 중…" : "실전 시작"}
      </button>
    </div>
  );
}
