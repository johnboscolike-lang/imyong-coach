"use client";

import { useRouter } from "next/navigation";
import { Mic } from "lucide-react";
import { loadTailQuestion } from "@/lib/sample";

/**
 * 꼬리 질문 실전 연습: 그 질문을 즉답형 문항(구상 없이 2분)으로 실전 모드에 넘김.
 * 실전 모드가 면접관처럼 소리로 읽어 주고 바로 녹화 → 분석.
 */
export function TailPracticeButton({ question, base }: { question: string; base: string }) {
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={() => {
        loadTailQuestion(question, base);
        router.push("/exam");
      }}
      className="mt-2 ml-5.5 inline-flex min-h-9 items-center gap-1 rounded-lg bg-white px-2.5 text-xs font-semibold text-indigo-800 ring-1 ring-indigo-200 hover:bg-indigo-50 print:hidden"
    >
      <Mic className="size-3.5" aria-hidden /> 이 질문으로 즉답 연습 (2분)
    </button>
  );
}
