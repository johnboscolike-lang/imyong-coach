"use client";

import { useState } from "react";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { Source } from "@/components/prep/Keyed";
import { GG_PREP } from "@/lib/prep";

/** 수업설계역량 5분 말하기 틀 + 수업실연 15분 흐름 */
export function PrepFrame() {
  // 말할 거리를 가리고 단계 이름·핵심어만 보며 스스로 말해 보기
  const [hideSay, setHideSay] = useState(false);
  const phases = [...new Set(GG_PREP.flow.map((f) => f.phase))];
  return (
    <div className="space-y-8">
      <CheckboxInput
        label="말할 거리 가리기"
        description="단계 이름과 핵심어만 보고 소리 내어 말해 본 뒤, 끄고 맞춰 봐요."
        value={hideSay}
        onChange={setHideSay}
      />

      <section aria-labelledby="frame-design">
        <h2 id="frame-design" className="text-lg font-semibold">
          수업설계역량 5분 (답변석에 앉아서)
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          문항이 묻는 요소를 먼저, 가장 길게 말해요. 아래 순서는 문항이 특별히 묻지 않을 때 쓰는 기본 틀이에요.
        </p>
        <ol className="mt-4 space-y-3">
          {GG_PREP.designFrame.map((s, i) => (
            <li key={s.step} className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="flex items-baseline gap-2 font-medium">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-semibold tabular-nums text-slate-600">
                  {i + 1}
                </span>
                {s.step}
              </p>
              {!hideSay && <p className="mt-2 text-sm leading-relaxed text-slate-700">{s.say}</p>}
              <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="핵심어">
                {s.keys.map((k) => (
                  <li key={k} className="rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">
                    {k}
                  </li>
                ))}
              </ul>
              {!hideSay && <Source src={s.src} className="mt-2" />}
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="frame-flow">
        <h2 id="frame-flow" className="text-lg font-semibold">
          수업실연 15분 (칠판 앞에서)
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          경기는 수업도구를 쓸 수 없고 판서만 돼요. 그림카드·활동지·기기는 판서와 손짓으로 &lsquo;있는 것처럼&rsquo; 보여 주고, 무엇인지 말로 짚어요.
        </p>
        <div className="mt-4 space-y-5">
          {phases.map((phase) => (
            <div key={phase}>
              <h3 className="text-sm font-semibold text-slate-500">{phase}</h3>
              <ol className="mt-2 space-y-3">
                {GG_PREP.flow
                  .filter((f) => f.phase === phase)
                  .map((f) => (
                    <li key={f.label} className="rounded-xl border border-slate-200 bg-white p-4">
                      <p className="font-medium">{f.label}</p>
                      {!hideSay && <p className="mt-2 text-sm leading-relaxed text-slate-700">{f.say}</p>}
                      <ul className="mt-2 space-y-1 text-sm text-slate-600" aria-label="스스로 점검">
                        {f.checks.map((c) => (
                          <li key={c} className="flex gap-2">
                            <span className="mt-2 size-1.5 shrink-0 rounded-full bg-slate-400" aria-hidden />
                            {c}
                          </li>
                        ))}
                      </ul>
                      {!hideSay && <Source src={f.src} className="mt-2" />}
                    </li>
                  ))}
              </ol>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
