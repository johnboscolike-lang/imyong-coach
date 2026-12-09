"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { CircleCheck, RotateCcw, Sparkles } from "lucide-react";
import { Button } from "@astryxdesign/core/Button";
import { Card as AstryxCard } from "@astryxdesign/core/Card";
import { SaveRecordingButton } from "@/components/input/SaveRecordingButton";
import { MODE_META } from "@/lib/constants";
import { clock } from "@/lib/exam";
import { suggestPreviousRecord } from "@/lib/followUp";
import { useHistoryStore } from "@/lib/history/store";
import { isSameAsLastAnalysis, startAnalysis } from "@/lib/pipeline";
import type { EvalMode } from "@/lib/schema/report";
import { useSessionStore } from "@/lib/store";
import { judgeUsage } from "@/lib/timeLimits";
import { fixInfiniteDuration } from "@/lib/video";

export interface ExamResult {
  mode: EvalMode;
  title: string;
  planMin: number;
  planUsedSec: number;
  durationSec: number;
  limitSec: number | null;
  /** 즉답형을 띄운 녹화 시각(초) */
  revealedAtSec: number | null;
  hasInstant: boolean;
}

/** 실전 모드 끝: 요약 · 영상 · 바로 분석 */
export function ExamDone({ result, onAgain }: { result: ExamResult; onAgain: () => void }) {
  const router = useRouter();
  const video = useSessionStore((s) => s.video);
  const usage = result.limitSec ? judgeUsage(result.durationSec, result.limitSec) : null;

  async function analyze() {
    // 같은 문제의 지난 기록이 있으면 '지난 연습과 비교'를 자동으로 (새 분석 화면과 같은 기준)
    await useHistoryStore.getState().load();
    const s = useSessionStore.getState();
    if (!s.compareTouched) {
      const records = useHistoryStore
        .getState()
        .records.filter((r) => r.mode === s.mode)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 30);
      s.setCompareWith(suggestPreviousRecord(records, s.mode, s.promptText, s.activeProblem?.id ?? null)?.id ?? null, false);
    }
    if (!isSameAsLastAnalysis()) startAnalysis();
    router.push("/report");
  }

  const rows: [string, string][] = [
    ["문제", `${MODE_META[result.mode].label} · ${result.title}`],
    ["구상", `${clock(result.planUsedSec, { up: true })} 사용 / ${result.planMin}분`],
    ["녹화", `${clock(result.durationSec, { up: true })}${result.limitSec ? ` / 제한 ${clock(result.limitSec)}` : ""}${usage ? ` · ${usage.label}` : ""}`],
  ];
  if (result.mode === "interview" && result.hasInstant) {
    rows.push(["즉답형", result.revealedAtSec !== null ? `녹화 ${clock(result.revealedAtSec, { up: true })}에 제시` : "제시하기 전에 끝남"]);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
      <div className="space-y-3">
        {video && (
          <video
            src={video.url}
            onLoadedMetadata={fixInfiniteDuration}
            controls
            playsInline
            className="aspect-video w-full rounded-xl bg-slate-900"
          />
        )}
        <SaveRecordingButton />
      </div>
      <section aria-label="실전 결과">
      <AstryxCard elevation="low" padding={5} className="space-y-4">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <CircleCheck className="size-5 text-emerald-600" aria-hidden /> 녹화를 마쳤어요
        </h2>
        <dl className="space-y-2 text-sm">
          {rows.map(([k, v]) => (
            <div key={k} className="flex gap-3">
              <dt className="w-14 shrink-0 font-medium text-slate-500">{k}</dt>
              <dd className="text-slate-800">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-600">
          문제·시간 조건·영상을 새 분석 화면에 넣어 두었어요. 녹화 원본은 새로고침하면 사라지니 보관하려면 저장하세요.
        </p>
        <div className="flex flex-col gap-2">
          <Button label="AI 분석 시작" variant="primary" size="lg" width="100%" icon={<Sparkles className="size-4" aria-hidden />} clickAction={analyze} />
          <Button label="새 분석 화면에서 확인하고 분석" width="100%" href="/" as={Link} />
          <Button label="다른 문제로 다시 하기" variant="ghost" width="100%" icon={<RotateCcw className="size-4" aria-hidden />} onClick={onAgain} />
        </div>
      </AstryxCard>
      </section>
    </div>
  );
}
