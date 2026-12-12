"use client";

import { useRouter } from "next/navigation";
import { Button } from "@astryxdesign/core/Button";
import { Play } from "lucide-react";
import { Source } from "@/components/prep/Keyed";
import { GG_PREP } from "@/lib/prep";
import { preferGgPreset } from "@/lib/sample";

/** 한눈에: 시험 형식 · 평가 · 꼭 알아 둘 것 · 근거 */
export function PrepOverview({ onProblems }: { onProblems: () => void }) {
  const router = useRouter();
  const f = GG_PREP.format;
  return (
    <div className="space-y-8">
      <section aria-labelledby="ov-format">
        <h2 id="ov-format" className="text-lg font-semibold">
          {f.year}학년도 {f.region} 중등특수 수업 평가
        </h2>
        <dl className="mt-3 divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {f.items.map((it) => (
            <div key={it.label} className="grid gap-1 px-4 py-3 sm:grid-cols-[7rem_1fr] sm:gap-4">
              <dt className="text-sm font-medium text-slate-500">{it.label}</dt>
              <dd className="text-sm leading-relaxed">{it.value}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <Button
            label="경기형으로 실전 연습"
            variant="primary"
            icon={<Play className="size-4 fill-current" aria-hidden />}
            onClick={() => {
              preferGgPreset();
              router.push("/exam");
            }}
          />
          <Button label="연습 문항 고르기" onClick={onProblems} />
        </div>
      </section>

      <section aria-labelledby="ov-criteria">
        <h2 id="ov-criteria" className="text-lg font-semibold">
          무엇을 보나
        </h2>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
          {f.criteria.map((c) => (
            <li key={c.label} className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="font-medium">{c.label}</p>
              <p className="mt-1 text-sm leading-relaxed text-slate-600">{c.desc}</p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="ov-notes">
        <h2 id="ov-notes" className="text-lg font-semibold">
          알아 둘 것
        </h2>
        <ul className="mt-3 space-y-2 text-sm leading-relaxed">
          {f.notes.map((n) => (
            <li key={n} className="flex gap-2">
              <span className="mt-2 size-1.5 shrink-0 rounded-full bg-slate-400" aria-hidden />
              {n}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="ov-src">
        <h2 id="ov-src" className="text-base font-semibold">
          근거 자료
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          공고는 경기도교육청 원문이고, 강의자료·수험서는 핵심어와 요약만 옮겼어요. 정확한 시간·장소는 1차 합격자 발표 때 나오는 2차 세부 공고로 다시 확인하세요.
        </p>
        <div className="mt-2 space-y-1.5">
          {f.src.map((s) => (
            <Source key={s} src={s} />
          ))}
        </div>
      </section>
    </div>
  );
}
