"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plug, Sparkles } from "lucide-react";
import { loadSampleQuestion } from "@/lib/sample";
import { useSessionStore } from "@/lib/store";

/**
 * 첫 화면 바로 시작: AI가 아직 연결되지 않았으면 'AI 연결'로 안내(처음 한 번은 자동 이동),
 * 문제가 비어 있으면 추천 연습(심층면접 샘플 문항 + 평가원 10분형 시간)을 한 번에 채우는 버튼.
 */
export function QuickStart() {
  const router = useRouter();
  const config = useSessionStore((s) => s.serverConfig);
  const empty = useSessionStore((s) => !s.promptText.trim() && s.promptFiles.length === 0);
  const ready = config?.engines?.some((e) => e.available) ?? config?.hasApiKey ?? true;

  useEffect(() => {
    if (config?.needsSetup) router.replace("/setup");
  }, [config?.needsSetup, router]);

  if (!config || (ready && !empty)) return null;
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-indigo-100 bg-indigo-50/60 p-4 sm:flex-row sm:items-center">
      {!ready ? (
        <>
          <p className="flex-1 text-sm text-indigo-950">
            <b>AI가 아직 연결되지 않았어요.</b> ChatGPT 구독·OpenRouter 로그인·API 키·내 PC 모델 중 하나로 1분이면 연결돼요.
          </p>
          <Link href="/setup" className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700">
            <Plug className="size-4" aria-hidden /> AI 연결하기
          </Link>
        </>
      ) : (
        <>
          <p className="flex-1 text-sm text-indigo-950">
            <b>처음이라면 추천 연습부터:</b> 심층면접 샘플 문항(구상형 1 · 즉답형 2)과 평가원 10분형 시간을 채워 드려요. 아래에서 녹화만 하면 돼요.
          </p>
          <button
            type="button"
            onClick={loadSampleQuestion}
            className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            <Sparkles className="size-4" aria-hidden /> 샘플 문항으로 시작
          </button>
        </>
      )}
    </div>
  );
}
