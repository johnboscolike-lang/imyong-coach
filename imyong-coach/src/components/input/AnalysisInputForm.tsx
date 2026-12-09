"use client";

import Link from "next/link";
import { Button } from "@astryxdesign/core/Button";
import { useState } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { ChevronRight, CircleCheck, Cpu, FileText, History, Sparkles, Timer, Video } from "lucide-react";
import { ActionBar } from "@/components/ui/ActionBar";
import { Sheet } from "@/components/ui/Sheet";
import { useIsPhone } from "@/lib/useIsPhone";
import { Card, CardHeader } from "@/components/ui/Card";
import { CompareWithPrevious } from "@/components/input/CompareWithPrevious";
import { AdvancedSettings } from "@/components/input/AdvancedSettings";
import { ModeToggle } from "@/components/input/ModeToggle";
import { EnginePicker } from "@/components/input/EnginePicker";
import { ModelPicker } from "@/components/input/ModelPicker";
import { PhoneInboxBanner } from "@/components/input/PhoneInboxBanner";
import { QuickStart } from "@/components/input/QuickStart";
import { PlanBanner } from "@/components/input/PlanBanner";
import { ProblemBar } from "@/components/input/ProblemBar";
import { PromptInput } from "@/components/input/PromptInput";
import { TimeLimitInput } from "@/components/input/TimeLimitInput";
import { VideoInput } from "@/components/input/VideoInput";
import { MODE_META } from "@/lib/constants";
import { isSameAsLastAnalysis, startAnalysis } from "@/lib/pipeline";
import { sameFiles } from "@/lib/attachments";
import { hasLimits, limitsForMode, sameLimits } from "@/lib/timeLimits";
import { useSessionStore } from "@/lib/store";

export function AnalysisInputForm() {
  const router = useRouter();
  const mode = useSessionStore((s) => s.mode);
  const hasPrompt = useSessionStore((s) => s.promptText.trim().length > 0 || s.promptFiles.length > 0);
  const hasVideo = useSessionStore((s) => s.video !== null);
  const hasTime = useSessionStore((s) => hasLimits(limitsForMode(s.timeLimits, s.mode)));
  const running = useSessionStore((s) => s.pipeline.status === "running");
  const comparing = useSessionStore((s) => s.compareWith !== null);
  // 웹캠이 켜진 동안 다음 할 일은 '녹화' — 그 버튼이 아래 막대를 쓰므로 분석 시작 막대는 숨김
  const cameraLive = useSessionStore((s) => s.cameraLive);
  // 마지막 분석과 입력(모드·문제·영상)이 같으면 다시 분석하지 않고 리포트로 이동 (불필요한 API 비용 방지)
  const unchanged = useSessionStore(
    (s) =>
      Boolean(s.report && s.analyzedInput && s.processed) &&
      s.analyzedInput?.processedFile === s.processed?.file &&
      s.analyzedInput?.mode === s.mode &&
      s.analyzedInput?.promptText === s.promptText &&
      sameFiles(s.analyzedInput?.files, s.promptFiles.map((f) => f.file)) &&
      sameLimits(s.analyzedInput?.timeLimits, limitsForMode(s.timeLimits, s.mode)) &&
      s.analyzedInput?.model === s.modelChoice &&
      (s.analyzedInput?.engine ?? "gemini") === s.engine &&
      s.analyzedInput?.compareWith === s.compareWith &&
      s.analyzedInput?.requests === s.requests[s.mode].trim() &&
      (s.analyzedInput?.repeat ?? 1) === (s.stabilize ? 2 : 1),
  );

  function handleStart() {
    if (!isSameAsLastAnalysis()) startAnalysis(); // 이미 실행 중이면 무시됨
    router.push("/report");
  }

  return (
    <div className="space-y-6">
      <QuickStart />
      <PhoneInboxBanner />
      <PlanBanner />
      <Card>
        <CardHeader step={1} title="평가 모드" description="연습한 시험 유형을 고르면 분석 기준이 달라집니다." />
        <div className="space-y-5 p-5">
          <ModeToggle />
          {/* 휴대폰: 모델·엔진은 한 줄 요약 + 아래 시트에서 바꾸기 */}
          <AiSummary />
          <div className="hidden border-t border-slate-100 pt-4 sm:block">
            <ModelPicker />
          </div>
          <div className="hidden border-t border-slate-100 pt-4 sm:block">
            <EnginePicker />
          </div>
          <div className="border-t border-slate-100 pt-4">
            <AdvancedSettings />
          </div>
        </div>
      </Card>

      {/* 영상 카드는 늘어나지 않고 스크롤을 따라와서, 긴 문제를 적는 동안에도 옆에 보임 */}
      <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
        <Card>
          <CardHeader
            step={2}
            title={mode === "demo" ? "수업 조건 입력" : "면접 문항 입력"}
            description="기출문제나 연습 문항을 적거나 문제지 사진·PDF를 첨부하고, 시간 조건을 넣으세요."
          />
          <div className="space-y-5 p-5">
            <ProblemBar />
            <PromptInput />
            <div className="border-t border-slate-100 pt-4">
              <TimeLimitInput />
            </div>
            <div className="border-t border-slate-100 pt-4">
              <CompareWithPrevious />
            </div>
          </div>
        </Card>

        <Card outerClassName="lg:sticky lg:top-20 lg:self-start">
          <CardHeader step={3} title="연습 영상" description="파일을 올리거나 웹캠으로 바로 녹화하세요." />
          <div className="space-y-3 p-5">
            <VideoInput />
            <p className="flex items-center gap-1.5 text-xs text-slate-500">
              <Timer className="size-3.5 shrink-0 text-indigo-500" aria-hidden />
              <span>
                시험처럼 연습하려면{" "}
                <Link href="/exam" className="font-medium text-indigo-700 hover:underline">
                  실전 모드
                </Link>
                — 보관함 문제를 뽑아 구상 시간이 끝나면 자동으로 녹화돼요.
              </span>
            </p>
          </div>
        </Card>
      </div>

      {!cameraLive && (
      <ActionBar label="분석 시작하기" className="justify-between">
          {/* 휴대폰: 화면을 덜 가리도록 한 줄 (꼭 필요한 영상 상태만) */}
          <p className={clsx("flex items-center gap-1.5 text-sm sm:hidden", hasVideo ? "text-slate-700" : "text-slate-500")}>
            {hasVideo ? <CircleCheck className="size-4 text-emerald-500" aria-hidden /> : <Video className="size-4 text-amber-500" aria-hidden />}
            {hasVideo ? "영상 준비됨" : "영상 필요"}
          </p>
          <ul className="hidden flex-wrap gap-x-4 gap-y-1 text-sm sm:flex">
            <Check done label={`${MODE_META[mode].label} 모드`} icon={Sparkles} />
            <Check done={hasPrompt} label={hasPrompt ? "문제 입력됨" : "문제 (선택)"} icon={FileText} optional />
            <Check done={hasTime} label={hasTime ? "시간 조건 입력됨" : "시간 조건 (선택)"} icon={Timer} optional />
            {comparing && <Check done label="지난 피드백 확인" icon={History} />}
            <Check done={hasVideo} label={hasVideo ? "영상 준비됨" : "영상 필요"} icon={Video} />
          </ul>
          <div className="flex items-center gap-2">
            <span className="hidden sm:block">
              <Button label="샘플 리포트 보기" variant="ghost" size="lg" href="/report" as={Link} />
            </span>
            <Button
              label={running ? "진행 상황 보기" : unchanged ? "리포트 보기" : "AI 분석 시작"}
              variant="primary"
              size="lg"
              isDisabled={!hasVideo}
              onClick={handleStart}
              icon={<Sparkles className={clsx("size-4", running && "animate-pulse")} aria-hidden />}
            />
          </div>
      </ActionBar>
      )}
    </div>
  );
}

/** 휴대폰: 지금 고른 분석 모델·채점 엔진 한 줄 → 누르면 아래 시트에서 고르기 */
function AiSummary() {
  const [open, setOpen] = useState(false);
  const phone = useIsPhone();
  const config = useSessionStore((s) => s.serverConfig);
  const choice = useSessionStore((s) => s.modelChoice);
  const engineId = useSessionStore((s) => s.engine);
  // 큰 화면은 위에 고르기 칸이 그대로 있으므로 그리지 않음 (같은 고르기가 두 벌 생기지 않게)
  if (!config || !phone) return null;
  const model = config.options.find((o) => o.id === choice);
  const engine = config.engines?.find((e) => e.id === engineId);
  return (
    <div className="border-t border-slate-100 pt-4 sm:hidden">
      <button
        type="button"
        data-sheet-trigger=""
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="press flex min-h-14 w-full items-center gap-3 rounded-2xl bg-slate-50 px-4 py-3 text-left ring-1 ring-slate-200 outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
      >
        <Cpu className="size-5 shrink-0 text-indigo-600" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block text-xs font-medium text-slate-500">AI 분석 설정</span>
          <span className="block truncate font-semibold text-slate-900">
            {model ? `${model.label} ${model.badge}` : "모델"} · {engine?.label ?? "Gemini"}
          </span>
        </span>
        <span className="flex items-center text-sm font-medium text-indigo-700">
          바꾸기 <ChevronRight className="size-4" aria-hidden />
        </span>
      </button>
      <Sheet isOpen={open} onOpenChange={setOpen} title="AI 분석 설정" description="분석 모델과 채점 엔진을 고르면 바로 적용돼요." height="tall">
        <div className="space-y-5">
          <ModelPicker />
          <div className="border-t border-slate-100 pt-4">
            <EnginePicker />
          </div>
        </div>
      </Sheet>
    </div>
  );
}

function Check({
  done,
  label,
  icon: Icon,
  optional,
}: {
  done: boolean;
  label: string;
  icon: typeof Sparkles;
  optional?: boolean;
}) {
  return (
    <li className={clsx("flex items-center gap-1.5", done ? "text-slate-700" : "text-slate-500")}>
      {done ? (
        <CircleCheck className="size-4 text-emerald-500" aria-hidden />
      ) : (
        <Icon className={clsx("size-4", !optional && "text-amber-500")} aria-hidden />
      )}
      {label}
    </li>
  );
}
