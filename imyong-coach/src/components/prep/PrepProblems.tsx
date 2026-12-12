"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { Button } from "@astryxdesign/core/Button";
import { ChevronDown, FileText, Play, Shuffle } from "lucide-react";
import { Source } from "@/components/prep/Keyed";
import { GG_PREP, ORIGIN_LABEL, problemText, type PrepProblem } from "@/lib/prep";
import { loadPrepProblem } from "@/lib/sample";

/** 연습 문항: 펼쳐 읽고 → 경기형 실전(구상 20 · 설계 5 · 실연 15)으로 바로 녹화하거나 분석 화면에 넣기 */
export function PrepProblems() {
  const router = useRouter();
  const [open, setOpen] = useState<string | null>(null);
  const [hints, setHints] = useState<Record<string, boolean>>({});

  const toExam = (p: PrepProblem) => {
    loadPrepProblem(problemText(p), { exam: true });
    router.push("/exam");
  };
  const toInput = (p: PrepProblem) => {
    loadPrepProblem(problemText(p));
    router.push("/");
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">
          <b>복기</b>는 수험서에 실린 수험생 기억을 요약한 것이라 빠진 조건이 있어요. <b>연습용</b>은 경기 형식에 맞춰 새로 만든 문항이에요.
        </p>
        <Button
          label="무작위 한 문제"
          variant="ghost"
          size="sm"
          icon={<Shuffle className="size-4" aria-hidden />}
          onClick={() => {
            const list = GG_PREP.problems;
            const p = list[Math.floor(Math.random() * list.length)];
            setOpen(p.id);
            requestAnimationFrame(() => document.getElementById(`prob-${p.id}`)?.scrollIntoView({ block: "start", behavior: "smooth" }));
          }}
        />
      </div>
      <ul className="space-y-3">
        {GG_PREP.problems.map((p) => {
          const isOpen = open === p.id;
          return (
            <li key={p.id} id={`prob-${p.id}`} className="scroll-mt-20 overflow-hidden rounded-xl border border-slate-200 bg-white">
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={`prob-body-${p.id}`}
                onClick={() => setOpen(isOpen ? null : p.id)}
                className="flex w-full items-start justify-between gap-3 px-4 py-3 text-left outline-none focus-visible:bg-indigo-50"
              >
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-2">
                    <span
                      className={clsx(
                        "rounded-md px-1.5 py-0.5 text-xs font-medium",
                        p.origin === "recalled" ? "bg-amber-50 text-amber-800" : "bg-slate-100 text-slate-600",
                      )}
                    >
                      {ORIGIN_LABEL[p.origin]}
                    </span>
                    <span className="font-medium">{p.title}</span>
                  </span>
                  <span className="mt-0.5 block text-sm text-slate-500">{p.subject}</span>
                </span>
                <ChevronDown className={clsx("mt-1 size-4 shrink-0 text-slate-400 transition-transform", isOpen && "rotate-180")} aria-hidden />
              </button>
              {isOpen && (
                <div id={`prob-body-${p.id}`} className="space-y-4 border-t border-slate-100 px-4 py-4 text-sm leading-relaxed">
                  <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[6rem_1fr]">
                    <dt className="font-medium text-slate-500">단원</dt>
                    <dd>{p.unit}</dd>
                    <dt className="font-medium text-slate-500">성취기준</dt>
                    <dd>{p.standard}</dd>
                  </dl>
                  <div>
                    <p className="font-medium text-slate-500">학생 특성</p>
                    <ul className="mt-1 space-y-1">
                      {p.students.map((s) => (
                        <li key={s} className="flex gap-2">
                          <span className="mt-2 size-1.5 shrink-0 rounded-full bg-slate-400" aria-hidden />
                          {s}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <p className="font-medium text-slate-500">조건</p>
                    <ol className="mt-1 list-decimal space-y-1 pl-5">
                      {p.conditions.map((c) => (
                        <li key={c}>{c}</li>
                      ))}
                    </ol>
                  </div>
                  <div>
                    {hints[p.id] ? (
                      <>
                        <p className="font-medium text-slate-500">구상 힌트</p>
                        <ul className="mt-1 flex flex-wrap gap-1.5">
                          {p.hints.map((h) => (
                            <li key={h} className="rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">
                              {h}
                            </li>
                          ))}
                        </ul>
                      </>
                    ) : (
                      <Button label="구상 힌트 보기" variant="ghost" size="sm" onClick={() => setHints((h) => ({ ...h, [p.id]: true }))} />
                    )}
                  </div>
                  <Source src={p.src} />
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Button
                      label="경기형 실전으로 녹화"
                      variant="primary"
                      icon={<Play className="size-4 fill-current" aria-hidden />}
                      onClick={() => toExam(p)}
                      tooltip="구상 20분 → 수업설계역량 5분 → 수업실연 15분을 한 번에 녹화해요"
                    />
                    <Button label="찍어 둔 영상 분석에 쓰기" icon={<FileText className="size-4" aria-hidden />} onClick={() => toInput(p)} />
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
