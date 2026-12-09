"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@astryxdesign/core/Button";
import { MoreMenu } from "@astryxdesign/core/MoreMenu";
import { ArrowLeft, ClipboardPen, FileJson, FolderOpen, History, Info, LoaderCircle, Video, X } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { motion, useDragControls, useReducedMotion } from "motion/react";
import { useIsTouch } from "@/lib/useIsPhone";
import { Tabs, type TabItem } from "@/components/ui/Tabs";
import { AlternativeList } from "@/components/report/AlternativeList";
import { ConditionChecks } from "@/components/report/ConditionChecks";
import { ConsistencyNote } from "@/components/report/ConsistencyNote";
import { QualityNote } from "@/components/report/QualityNote";
import { DomainSummary } from "@/components/report/DomainSummary";
import { FlowChecklistCard } from "@/components/report/FlowChecklistCard";
import { FollowUpBanner, FollowUpCard } from "@/components/report/FollowUpCard";
import { NextPracticeCard } from "@/components/report/NextPracticeCard";
import { PipelineStatus } from "@/components/report/PipelineStatus";
import { PrintButton, PrintableReport, usePrintMode, type PdfName, type PrintInfo } from "@/components/report/PrintReport";
import { PromptSummary } from "@/components/report/PromptSummary";
import { QuestionEvalList } from "@/components/report/QuestionEvalList";
import { RubricTable } from "@/components/report/RubricTable";
import { ScoreOverview } from "@/components/report/ScoreOverview";
import { SegmentFeedbackList } from "@/components/report/SegmentFeedbackList";
import { SelfChecklist } from "@/components/report/SelfChecklist";
import { SelfScorePanel } from "@/components/report/SelfScorePanel";
import { SpeechMetricsCard, TranscriptCard } from "@/components/report/SpeechMetricsCard";
import { StudyFeedbackForm } from "@/components/report/StudyFeedbackForm";
import { TimeUsageCard } from "@/components/report/TimeUsageCard";
import { VideoPanel, type PlaybackMedia } from "@/components/report/VideoPanel";
import { VideoSeekProvider } from "@/components/report/VideoSeekContext";
import { MODE_META } from "@/lib/constants";
import { downloadHistoryFile } from "@/lib/history/files";
import { useHistoryStore } from "@/lib/history/store";
import { attachOriginalVideo, closeRecord } from "@/lib/history/viewer";
import { SAMPLE_REPORTS } from "@/lib/mock/sampleReport";
import { getRubric, overallScore } from "@/lib/rubrics";
import { modelLabel } from "@/lib/models";
import type { AnalysisReport } from "@/lib/schema/report";
import { useSessionStore, type ViewingRecord } from "@/lib/store";
import type { SelfScore } from "@/lib/selfScore";
import { limitsForMode, type TimeLimits } from "@/lib/timeLimits";

/** 자기 채점 탭에 필요한 정보 */
interface SelfScoreContext {
  score: SelfScore | null;
  canScore: boolean;
  /** 실제 AI 결과가 있는지 (샘플이면 false) */
  aiAvailable: boolean;
}

/** 진행 카드 등 다른 곳에서 리포트 탭을 바꿀 때 쓰는 이벤트 */
export const OPEN_REPORT_TAB_EVENT = "report:open-tab";

interface Timing {
  durationSec: number | null;
  timeLimits: TimeLimits | null | undefined;
}

const fmtDateTime = (v: string | number) =>
  new Date(v).toLocaleString("ko-KR", { dateStyle: "medium", timeStyle: "short" });

export function ReportDashboard() {
  const viewing = useSessionStore((s) => s.viewing);
  return viewing ? <SavedRecordDashboard viewing={viewing} /> : <SessionDashboard />;
}

/** 지금 작업 중인 분석 (진행 상황 + 결과, 결과가 없으면 샘플) */
function SessionDashboard() {
  const video = useSessionStore((s) => s.video);
  const sessionMode = useSessionStore((s) => s.mode);
  const promptText = useSessionStore((s) => s.promptText);
  const promptFiles = useSessionStore((s) => s.promptFiles);
  const realReport = useSessionStore((s) => s.report);
  const processed = useSessionStore((s) => s.processed);
  const analyzedInput = useSessionStore((s) => s.analyzedInput);
  const currentLimits = useSessionStore((s) => s.timeLimits);
  const currentRequests = useSessionStore((s) => s.requests[s.mode]);
  const historyCount = useHistoryStore((s) => s.records.length);
  const selfScore = useSessionStore((s) => s.selfScore);
  const finishedAt = useSessionStore((s) => s.pipeline.finishedAt);
  const running = useSessionStore((s) => s.pipeline.status === "running");
  const meta = useSessionStore((s) => s.analysisMeta);

  useEffect(() => {
    void useHistoryStore.getState().load();
  }, []);

  // 실제 분석 결과가 없으면, 입력 화면에서 고른 모드의 샘플 리포트를 보여 줍니다.
  const isSample = realReport === null;
  const report = realReport ?? SAMPLE_REPORTS[sessionMode];
  // 첫 분석이 진행 중이면 샘플 대신 '준비 중' 화면 (샘플 점수를 내 결과로 착각하지 않도록)
  const waiting = isSample && running;
  // 실제 결과는 분석에 쓴 시간 조건으로, 샘플은 지금 입력한 조건으로 비교
  const timing: Timing = {
    durationSec: video?.durationSec ?? processed?.durationSec ?? null,
    timeLimits: realReport ? analyzedInput?.timeLimits : limitsForMode(currentLimits, report.mode),
  };

  // 브라우저가 원본을 재생하지 못하면(HEVC 등) 압축된 분석용 영상으로 재생
  const media: PlaybackMedia | null = video
    ? {
        url: video.decodable ? video.url : (processed?.url ?? null),
        name: video.file.name,
        size: video.file.size,
        durationSec: video.durationSec,
        note: video.decodable ? undefined : "(분석용 영상으로 재생 중)",
        unavailable: {
          title: "이 브라우저에서 원본을 재생할 수 없어요.",
          detail: "호환 모드 압축이 끝나면 분석용 영상으로 재생됩니다.",
        },
      }
    : null;

  const banner = isSample && !waiting ? (
    <p className="mb-4 flex flex-wrap items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
      <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span className="min-w-[12rem] flex-1">
        지금 보이는 리포트는 <b>{MODE_META[report.mode].label} 채점표 미리보기용 샘플 데이터</b>입니다.
        {video
          ? " 입력 화면에서 'AI 분석 시작'을 누르면 내 영상의 실제 분석 결과로 바뀝니다."
          : " 입력 화면에서 영상을 올리고 분석을 시작하세요."}
      </span>
      {historyCount > 0 && (
        <Link href="/history" className="inline-flex shrink-0 items-center gap-1 font-medium text-amber-900 underline-offset-2 hover:underline">
          <History className="size-4" aria-hidden /> 저장된 기록 {historyCount}개 보기
        </Link>
      )}
    </p>
  ) : null;

  return (
    <DashboardShell
      report={report}
      tabsKey={report.mode}
      media={media}
      banner={banner}
      prompt={
        <PromptSummary
          mode={sessionMode}
          text={promptText}
          attachments={promptFiles}
          timeLimits={timing.timeLimits}
          requests={realReport ? analyzedInput?.requests : currentRequests}
        />
      }
      status={<PipelineStatus />}
      waiting={waiting}
      timing={timing}
      self={{ score: selfScore, canScore: video !== null, aiAvailable: !isSample }}
      printInfo={{
        title: video?.file.name ?? "샘플 영상",
        dateLabel: !isSample && finishedAt ? fmtDateTime(finishedAt) : isSample ? "샘플 데이터" : "-",
        promptText: analyzedInput?.promptText ?? promptText,
        model: meta && !meta.mock ? meta.model : null,
        isSample,
      }}
      pdfName={{ base: `임용코치_${MODE_META[report.mode].label}`, date: !isSample && finishedAt ? finishedAt : null }}
    />
  );
}

/** 기록 화면에서 연 저장된 분석 */
function SavedRecordDashboard({ viewing }: { viewing: ViewingRecord }) {
  const { record } = viewing;
  const fileInput = useRef<HTMLInputElement>(null);
  const url = viewing.originalUrl ?? viewing.videoUrl;
  const media: PlaybackMedia = {
    url,
    name: viewing.originalName ?? record.title,
    size: null,
    durationSec: record.durationSec,
    note: viewing.originalUrl ? "(연결한 원본 영상)" : viewing.videoUrl ? "(저장된 분석용 영상 · 초당 1장)" : undefined,
    unavailable: {
      title: "이 기록에는 저장된 영상이 없어요.",
      detail: "아래 '원본 영상 연결'로 그때 영상을 고르면 타임스탬프로 장면을 찾아갈 수 있어요.",
    },
  };
  const when = new Date(record.createdAt).toLocaleString("ko-KR", { dateStyle: "medium", timeStyle: "short" });

  const banner = (
    <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-indigo-200 bg-indigo-50/60 px-4 py-3 text-sm">
      <FolderOpen className="size-4 shrink-0 text-indigo-600" aria-hidden />
      <span className="min-w-0 flex-1 text-slate-700">
        <b>저장된 기록</b> · {when} · {record.title}
        {record.meta?.model && record.meta.model !== "mock" && <> · {modelLabel(record.meta.model)}</>}
        {record.source === "imported" && <span className="ml-1.5 text-xs text-slate-500">(가져온 기록)</span>}
      </span>
      <input
        ref={fileInput}
        type="file"
        accept="video/*,.mov,.mp4,.webm"
        aria-label="연습 영상 파일 고르기"
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) attachOriginalVideo(f);
          e.target.value = "";
        }}
      />
      {/* 큰 화면: 버튼 네 개 · 휴대폰: ⋯ 메뉴(아래 시트) + 닫기 */}
      <div className="hidden flex-wrap gap-1.5 sm:flex">
        <Button label="원본 영상 연결" size="sm" tooltip="그때 분석한 원본 영상을 고르면 부드럽게 재생됩니다" icon={<Video className="size-3.5" aria-hidden />} onClick={() => fileInput.current?.click()} />
        <Button label="JSON 내보내기" size="sm" icon={<FileJson className="size-3.5" aria-hidden />} onClick={() => downloadHistoryFile([record], `imyong-report-${record.mode}`)} />
        <Button label="기록 목록" size="sm" href="/history" as={Link} icon={<History className="size-3.5" aria-hidden />} />
        <Button label="닫기" size="sm" variant="ghost" icon={<X className="size-3.5" aria-hidden />} onClick={closeRecord} />
      </div>
      <div className="flex items-center gap-1 sm:hidden">
        <MoreMenu
          label="이 기록 더 보기"
          presentation="adaptive"
          alignment="end"
          items={[
            { label: "원본 영상 연결", icon: <Video className="size-4" aria-hidden />, onClick: () => fileInput.current?.click() },
            { label: "JSON 내보내기", icon: <FileJson className="size-4" aria-hidden />, onClick: () => downloadHistoryFile([record], `imyong-report-${record.mode}`) },
            { label: "기록 목록", icon: <History className="size-4" aria-hidden />, href: "/history" },
          ]}
        />
        <Button label="기록 닫기" isIconOnly variant="ghost" icon={<X className="size-4" aria-hidden />} onClick={closeRecord} />
      </div>
    </div>
  );

  return (
    <DashboardShell
      report={record.report}
      tabsKey={`${record.mode}-${record.id}`}
      media={media}
      banner={banner}
      prompt={
        <PromptSummary
          mode={record.mode}
          text={record.promptText}
          attachments={[]}
          timeLimits={record.timeLimits}
          requests={record.customInstructions}
        />
      }
      status={null}
      timing={{ durationSec: record.durationSec, timeLimits: record.timeLimits }}
      self={{ score: record.selfScore ?? null, canScore: true, aiAvailable: true }}
      printInfo={{
        title: record.title,
        dateLabel: fmtDateTime(record.createdAt),
        promptText: record.promptText,
        model: record.meta?.mock ? null : (record.meta?.model ?? null),
        isSample: false,
      }}
      pdfName={{ base: `임용코치_${MODE_META[record.mode].label}`, date: record.createdAt }}
    />
  );
}

function DashboardShell({
  report,
  tabsKey,
  media,
  banner,
  prompt,
  status,
  waiting = false,
  timing,
  self,
  printInfo,
  pdfName,
}: {
  report: AnalysisReport;
  tabsKey: string;
  media: PlaybackMedia | null;
  banner: React.ReactNode;
  prompt: React.ReactNode;
  status: React.ReactNode;
  /** 첫 분석 진행 중 (리포트 대신 준비 중 화면) */
  waiting?: boolean;
  timing: Timing;
  self: SelfScoreContext;
  printInfo: PrintInfo;
  pdfName: PdfName;
}) {
  const printing = usePrintMode(pdfName);
  const [printTranscript, setPrintTranscript] = useState(false);
  // 기다리는 동안 자기 채점을 열었다면, 결과가 나오면 바로 'AI와 비교' 화면(자기 채점 탭)으로
  const [selfFirst, setSelfFirst] = useState(false);
  return (
    <VideoSeekProvider hasVideo={Boolean(media?.url)}>
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 print:hidden">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm text-slate-600 hover:bg-slate-100"
          >
            <ArrowLeft className="size-4" aria-hidden /> 입력으로
          </Link>
          <h1 className="text-xl font-bold tracking-tight">분석 리포트</h1>
          <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
            {MODE_META[report.mode].label}
          </span>
          {!waiting && (
            <div className="ml-auto">
              <PrintButton
                includeTranscript={printTranscript}
                onIncludeTranscriptChange={setPrintTranscript}
                hasTranscript={Boolean(report.transcript?.length)}
              />
            </div>
          )}
        </div>

        {banner}

        {/* 2단 레이아웃: 왼쪽 영상(고정) · 오른쪽 리포트. 휴대폰은 리포트(점수·다음 할 일)가 먼저, 영상·문항은 아래 */}
        <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
          <aside className="order-2 space-y-4 lg:order-none lg:sticky lg:top-20 lg:self-start">
            <VideoPanel media={media} />
            {prompt}
          </aside>

          <div className="order-1 flex min-w-0 flex-col gap-4 lg:order-none">
            {/* 분석이 끝난 뒤의 진행 카드는 휴대폰에서 리포트 아래로 (첫 화면은 점수) */}
            {status && <div className={waiting ? undefined : "order-last lg:order-none"}>{status}</div>}
            {waiting ? (
              <WaitingPanel mode={report.mode} self={self} onOpenSelf={() => setSelfFirst(true)} />
            ) : (
              /* 모드나 기록이 바뀌면 탭 상태를 초기화 */
              <ReportTabs
                key={tabsKey}
                report={report}
                timing={timing}
                self={self}
                initialTab={selfFirst ? "self" : "overview"}
              />
            )}
          </div>
        </div>
      </div>

      {printing && !waiting && (
        <PrintableReport
          report={report}
          info={printInfo}
          durationSec={timing.durationSec}
          timeLimits={timing.timeLimits}
          selfScore={self.score}
          aiAvailable={self.aiAvailable}
          includeTranscript={printTranscript}
        />
      )}
    </VideoSeekProvider>
  );
}

/** 첫 분석이 끝나기 전: 리포트 자리 안내 + 기다리는 동안 자기 채점 */
function WaitingPanel({
  mode,
  self,
  onOpenSelf,
}: {
  mode: AnalysisReport["mode"];
  self: SelfScoreContext;
  onOpenSelf: () => void;
}) {
  const [showSelf, setShowSelf] = useState(false);
  const open = () => {
    setShowSelf(true);
    onOpenSelf();
  };
  // 진행 카드의 '자기 채점하기' 버튼
  useEffect(() => {
    const onOpen = (e: Event) => {
      if ((e as CustomEvent<string>).detail !== "self") return;
      setShowSelf(true);
      onOpenSelf();
    };
    window.addEventListener(OPEN_REPORT_TAB_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_REPORT_TAB_EVENT, onOpen);
  }, [onOpenSelf]);
  const selfDone = self.score?.mode === mode;

  return (
    <div className="space-y-4">
      <Card className="px-5 py-6">
        <p className="flex items-center gap-2 font-semibold text-slate-800">
          <LoaderCircle className="size-4 animate-spin text-indigo-600" aria-hidden />
          분석이 끝나면 여기에 리포트가 나타나요
        </p>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
          보통 1~5분 걸려요. 다른 화면으로 옮겨도 분석은 계속되고, 끝나면 기록에 자동으로 저장돼요. (브라우저 창을 닫으면
          멈춰요)
        </p>
        {!showSelf && (
          <span className="mt-3 inline-flex">
            <Button label={selfDone ? "자기 채점 다시 보기" : "기다리는 동안 자기 채점하기"} icon={<ClipboardPen className="size-4" aria-hidden />} onClick={open} />
          </span>
        )}
      </Card>
      {showSelf && <SelfScorePanel rubric={getRubric(mode)} selfScore={self.score} canScore={self.canScore} aiScores={null} />}
    </div>
  );
}

type TabId =
  | "overview"
  | "followUp"
  | "flow"
  | "studyForm"
  | "questions"
  | "rubric"
  | "segments"
  | "alternatives"
  | "speech"
  | "checklist"
  | "self";

function ReportTabs({
  report,
  timing,
  self,
  initialTab = "overview",
}: {
  report: AnalysisReport;
  timing: Timing;
  self: SelfScoreContext;
  initialTab?: TabId;
}) {
  const [tab, setTab] = useState<TabId>(initialTab);
  /** 옮겨 간 방향(-1 왼쪽 탭, 1 오른쪽 탭) — 새 패널이 그쪽에서 밀려 들어옴 */
  const [dir, setDir] = useState(0);
  const reduce = useReducedMotion();
  const touch = useIsTouch();
  const drag = useDragControls();

  // 진행 카드의 "기다리는 동안 자기 채점하기" 등에서 탭 전환
  useEffect(() => {
    const onOpen = (e: Event) => {
      const id = (e as CustomEvent<TabId>).detail;
      if (id) setTab(id);
    };
    window.addEventListener(OPEN_REPORT_TAB_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_REPORT_TAB_EVENT, onOpen);
  }, []);
  const selfDone = self.score?.mode === report.mode;
  const rubric = getRubric(report.mode);
  const altLabel = MODE_META[report.mode].alternativeLabel;

  const followUpTab: TabItem<TabId>[] = report.followUp
    ? [{ id: "followUp", label: "지난 피드백", count: report.followUp.items.length }]
    : [];
  // 자주 보는 탭을 앞에, 자세한 점검 탭은 '자세히' 뒤에 작게 (모두 같은 탭 목록)
  const modeTabs: TabItem<TabId>[] =
    report.mode === "demo"
      ? [
          { id: "overview", label: "종합" },
          { id: "segments", label: "구간 피드백", count: report.segments.length },
          { id: "alternatives", label: altLabel, count: report.alternatives.length },
          { id: "rubric", label: "채점표" },
          { id: "self", label: selfDone ? "자기 채점 ✓" : "자기 채점" },
          ...(report.flowChecklist ? [{ id: "flow" as const, label: "수업 흐름", group: "more" as const }] : []),
          { id: "speech", label: "말하기", group: "more" },
        ]
      : [
          { id: "overview", label: "종합" },
          { id: "questions", label: "문항별", count: report.questions.length },
          { id: "segments", label: "구간 피드백", count: report.segments.length },
          { id: "alternatives", label: altLabel, count: report.alternatives.length },
          { id: "rubric", label: "채점표" },
          { id: "self", label: selfDone ? "자기 채점 ✓" : "자기 채점" },
          { id: "studyForm", label: "스터디 양식", group: "more" },
          { id: "checklist", label: "자기점검표", group: "more" },
          { id: "speech", label: "말하기", group: "more" },
        ];
  // '지난 피드백' 탭은 종합 바로 다음
  const tabs = [modeTabs[0], ...followUpTab, ...modeTabs.slice(1)];
  const current = tabs.some((t) => t.id === tab) ? tab : "overview";
  const index = tabs.findIndex((t) => t.id === current);
  const select = (id: TabId) => {
    setDir(Math.sign(tabs.findIndex((t) => t.id === id) - index));
    setTab(id);
  };
  const step = (d: number) => {
    const next = tabs[index + d];
    if (next) select(next.id);
  };

  return (
    <div className="min-w-0 space-y-4">
      <Tabs tabs={tabs} value={current} onChange={select} label="리포트 항목" idPrefix="report" />
      {touch && (
        <p className="-mt-2 text-center text-xs text-slate-500" aria-hidden>
          ← 옆으로 밀어 이전·다음 항목 ({index + 1}/{tabs.length}) →
        </p>
      )}
      {/* 휴대폰: 패널을 옆으로 밀어 이전·다음 탭 (세로 스크롤·표 가로 스크롤·입력칸은 그대로) */}
      <motion.div
        key={current}
        role="tabpanel"
        id="report-panel"
        aria-labelledby={`report-tab-${current}`}
        className="space-y-6"
        initial={reduce ? false : { opacity: 0, x: dir * 48, y: dir ? 0 : 8 }}
        animate={{ opacity: 1, x: 0, y: 0 }}
        transition={{ duration: 0.22, ease: "easeOut" }}
        drag={touch ? "x" : false}
        dragListener={false}
        dragControls={drag}
        dragDirectionLock
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={0.2}
        dragSnapToOrigin
        style={touch ? { touchAction: "pan-y" } : undefined}
        onPointerDown={(e) => {
          if (!touch) return;
          const t = e.target as HTMLElement;
          if (t.closest(".overflow-x-auto, input, textarea, select, video, [role=slider], [data-no-swipe]")) return;
          drag.start(e);
        }}
        onDragEnd={(_, info) => {
          if (info.offset.x < -72 || info.velocity.x < -520) step(1);
          else if (info.offset.x > 72 || info.velocity.x > 520) step(-1);
        }}
      >
        {current === "overview" && (
          <>
            {report.followUp && <FollowUpBanner followUp={report.followUp} onOpen={() => setTab("followUp")} />}
            <ScoreOverview report={report} rubric={rubric} />
            <ConsistencyNote report={report} rubric={rubric} />
            <QualityNote report={report} durationSec={timing.durationSec} />
            <NextPracticeCard report={report} />
            {report.mode === "interview" && <DomainSummary scores={report.scores} />}
            {report.mode === "demo" && <ConditionChecks checks={report.conditionChecks} />}
            <TimeUsageCard report={report} durationSec={timing.durationSec} timeLimits={timing.timeLimits} />
          </>
        )}
        {current === "flow" && report.mode === "demo" && report.flowChecklist && (
          <FlowChecklistCard checklist={report.flowChecklist} />
        )}
        {current === "studyForm" && report.mode === "interview" && <StudyFeedbackForm report={report} />}
        {current === "followUp" && report.followUp && (
          <FollowUpCard followUp={report.followUp} currentOverall={overallScore(rubric, report.scores)} />
        )}
        {current === "questions" && report.mode === "interview" && <QuestionEvalList questions={report.questions} />}
        {current === "rubric" && <RubricTable rubric={rubric} scores={report.scores} />}
        {current === "segments" && <SegmentFeedbackList segments={report.segments} rubric={rubric} />}
        {current === "alternatives" && <AlternativeList alternatives={report.alternatives} mode={report.mode} />}
        {current === "speech" && (
          <>
            <SpeechMetricsCard transcript={report.transcript} mode={report.mode} durationSec={timing.durationSec} />
            <TranscriptCard transcript={report.transcript} />
          </>
        )}
        {current === "checklist" && report.mode === "interview" && <SelfChecklist checklist={report.checklist} />}
        {current === "self" && (
          <SelfScorePanel
            rubric={rubric}
            selfScore={self.score}
            canScore={self.canScore}
            aiScores={self.aiAvailable ? report.scores : null}
          />
        )}
      </motion.div>
    </div>
  );
}
