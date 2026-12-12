"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Keyed, Source } from "@/components/prep/Keyed";
import { ALL, TopicSelect } from "@/components/prep/TopicSelect";
import { GG_PREP } from "@/lib/prep";

/** 이해: 외울 것이 아니라 이유를 알아 두면 실연에서 응용할 수 있는 것들 */
export function PrepUnderstand() {
  const [topic, setTopic] = useState(ALL);
  const topics = topic === ALL ? GG_PREP.topics : GG_PREP.topics.filter((t) => t.id === topic);
  const counts = Object.fromEntries(GG_PREP.topics.map((t) => [t.id, t.understand.length]));
  return (
    <div className="space-y-6">
      <TopicSelect topics={GG_PREP.topics} value={topic} counts={counts} onChange={setTopic} />
      {topics.map((t) => (
        <section key={t.id} aria-labelledby={`u-${t.id}`}>
          <h2 id={`u-${t.id}`} className="text-base font-semibold">
            {t.title}
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-slate-600">{t.gist}</p>
          <div className="mt-3 divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
            {t.understand.map((u) => (
              <details key={u.q} className="group">
                <summary className="flex cursor-pointer list-none items-start justify-between gap-3 px-4 py-3 font-medium outline-none focus-visible:bg-indigo-50 [&::-webkit-details-marker]:hidden">
                  <span>{u.q}</span>
                  <ChevronDown className="mt-0.5 size-4 shrink-0 text-slate-400 transition-transform group-open:rotate-180" aria-hidden />
                </summary>
                <div className="px-4 pb-4">
                  <p className="text-sm leading-relaxed text-slate-700">
                    <Keyed text={u.a} />
                  </p>
                  <Source src={u.src} className="mt-2" />
                </div>
              </details>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
