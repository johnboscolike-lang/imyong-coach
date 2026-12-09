"use client";

import { Button } from "@astryxdesign/core/Button";
import { useMemo } from "react";
import { useRouter } from "next/navigation";
import { Repeat2 } from "lucide-react";
import { useHistoryStore } from "@/lib/history/store";
import { currentPracticeSource } from "@/lib/practice/session";
import { VERDICT_META, type PracticeTarget } from "@/lib/practice/types";
import { useSessionStore } from "@/lib/store";

/** 리포트의 장면 옆 '다시 연습' 버튼 + 지난 연습 결과 요약 (샘플 리포트에서는 숨김) */
export function PracticeButton({ target }: { target: PracticeTarget }) {
  const router = useRouter();
  const available = useSessionStore((s) => Boolean(s.viewing || s.report));
  const recordId = useSessionStore((s) => s.viewing?.record.id ?? (s.historySave?.status === "saved" ? s.historySave.id : null));
  const record = useHistoryStore((s) => (recordId ? s.records.find((r) => r.id === recordId) : undefined));
  const attempts = useMemo(() => (record?.practice ?? []).filter((a) => a.targetKey === target.key), [record, target.key]);
  if (!available) return null;
  const last = attempts.at(-1);

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Button
        label="이 장면 다시 연습"
        size="sm"
        icon={<Repeat2 className="size-3.5" aria-hidden />}
        onClick={() => {
          const source = currentPracticeSource();
          if (!source) return;
          useSessionStore.getState().setPractice({ ...source, target });
          router.push("/practice");
        }}
      />
      {last && (
        <span className="text-xs text-slate-500">
          다시 연습 {attempts.length}회 · 최근{" "}
          <span className={`rounded-full px-1.5 py-0.5 text-xs font-medium ring-1 ${VERDICT_META[last.verdict].className}`}>
            {VERDICT_META[last.verdict].label}
          </span>
        </span>
      )}
    </span>
  );
}
