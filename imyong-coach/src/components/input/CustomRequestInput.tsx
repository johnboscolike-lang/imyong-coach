"use client";

import { Button } from "@astryxdesign/core/Button";
import { useEffect, useId } from "react";
import { MessageSquarePlus, Plus } from "lucide-react";
import { MODE_META } from "@/lib/constants";
import { REQUEST_CHIPS, REQUEST_MAX, loadRequests, saveRequest } from "@/lib/requests";
import { touchSetting } from "@/lib/settingsMeta";
import { useSessionStore } from "@/lib/store";

/** AI에게 추가로 요청할 점 (모드별로 이 컴퓨터에 기억, 분석마다 지시문에 덧붙음) */
export function CustomRequestInput() {
  const id = useId();
  const mode = useSessionStore((s) => s.mode);
  const text = useSessionStore((s) => s.requests[s.mode]);
  const loaded = useSessionStore((s) => s.requestsLoaded);
  const setRequest = useSessionStore((s) => s.setRequest);
  const loadAll = useSessionStore((s) => s.loadRequests);

  useEffect(() => {
    if (!loaded) loadAll(loadRequests());
  }, [loaded, loadAll]);

  const update = (value: string) => {
    const next = value.slice(0, REQUEST_MAX);
    setRequest(mode, next);
    saveRequest(mode, next);
    touchSetting(`requests.${mode}`);
  };
  const add = (chip: string) => {
    if (text.includes(chip)) return;
    update(text.trim() ? `${text.trim()}\n${chip}` : chip);
  };

  return (
    <details className="group" open={Boolean(text.trim())}>
      <summary className="flex cursor-pointer list-none items-center gap-1.5 text-sm font-medium text-slate-700">
        <MessageSquarePlus className="size-4 text-indigo-600" aria-hidden />
        AI에게 추가로 요청할 점
        <span className="font-normal text-slate-500">
          (선택 · {MODE_META[mode].label}용{text.trim() ? " · 입력됨" : ""})
        </span>
        <span className="ml-auto text-slate-500 transition-transform group-open:rotate-90" aria-hidden>
          ›
        </span>
      </summary>
      <div className="mt-2.5 space-y-2">
        <textarea
          id={id}
          value={text}
          onChange={(e) => update(e.target.value)}
          rows={3}
          placeholder="예) 예시 대사는 짧게 써 줘. / 학생 이름은 학생 A·B로 써 줘. / 판서 활용을 특히 자세히 봐 줘."
          className="w-full resize-y rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          aria-label="AI에게 추가로 요청할 점"
          aria-describedby={`${id}-help`}
        />
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="예시 요청 넣기">
          {REQUEST_CHIPS[mode].map((chip) => (
            <Button key={chip} label={chip} size="sm" variant="ghost" isDisabled={text.includes(chip)} onClick={() => add(chip)} icon={<Plus className="size-3.5" aria-hidden />} />
          ))}
        </div>
        <p id={`${id}-help`} className="text-xs text-slate-500">
          분석할 때마다 AI 지시문 끝에 붙어요. 채점표와 근거 원칙은 그대로 지키면서 피드백의 초점·말투·분량·엄격함에
          반영돼요. 이 컴퓨터에 {MODE_META[mode].label}용으로 기억돼요. ({text.length}/{REQUEST_MAX}자)
        </p>
      </div>
    </details>
  );
}
