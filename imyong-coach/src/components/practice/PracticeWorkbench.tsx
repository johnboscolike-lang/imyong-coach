"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { Button } from "@astryxdesign/core/Button";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { RadioList, RadioListItem } from "@astryxdesign/core/RadioList";
import {
  ArrowLeft,
  Check,
  CircleCheck,
  CircleDot,
  CircleHelp,
  CircleX,
  Lightbulb,
  LoaderCircle,
  MessageSquareQuote,
  Repeat2,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { ActionBar } from "@/components/ui/ActionBar";
import { Card, CardHeader } from "@/components/ui/Card";
import { Tabs } from "@/components/ui/Tabs";
import { ClipRecorder } from "@/components/practice/ClipRecorder";
import { MODE_META } from "@/lib/constants";
import { formatBytes, formatSeconds } from "@/lib/format";
import { GeminiClientError } from "@/lib/gemini/api";
import { useHistoryStore } from "@/lib/history/store";
import { COST_NOTE, MODEL_OPTIONS, formatUsd, modelLabel } from "@/lib/models";
import { appendAttempt, runPractice, type PracticeStep } from "@/lib/practice/session";
import { VERDICT_META, type PracticeAttempt, type PracticeMeta, type PracticeResult, type PracticeVerdict } from "@/lib/practice/types";
import { useSessionStore, type PracticeSession } from "@/lib/store";
import { isAcceptedVideo, probeVideo } from "@/lib/video";

const toSec = (mmss: string | undefined) => {
  const m = mmss?.match(/^(\d{1,2}):(\d{2})$/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : 0;
};
const fmtWhen = (iso: string) => new Date(iso).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });

const VERDICT_ICON: Record<PracticeVerdict, typeof CircleCheck> = {
  improved: CircleCheck,
  partly: CircleDot,
  not_yet: CircleX,
  unclear: CircleHelp,
};

const STEPS: { id: PracticeStep; label: string }[] = [
  { id: "preprocess", label: "영상 압축" },
  { id: "upload", label: "업로드" },
  { id: "check", label: "AI 확인" },
];

interface Clip {
  file: File;
  url: string;
  durationSec: number | null;
  decodable: boolean;
}

/** 구간 다시 연습: 고른 장면만 다시 찍어 그 피드백이 고쳐졌는지 확인 */
export function PracticeWorkbench() {
  const practice = useSessionStore((s) => s.practice);
  if (!practice) {
    return (
      <Card className="px-6 py-14 text-center">
        <Repeat2 className="mx-auto size-10 text-slate-300" aria-hidden />
        <p className="mt-3 font-semibold">다시 연습할 장면을 먼저 골라 주세요</p>
        <p className="mt-1 text-sm text-slate-500">
          리포트의 &lsquo;구간 피드백&rsquo;이나 &lsquo;대체 발문·답변&rsquo;에서 &lsquo;이 장면 다시 연습&rsquo;을 누르면 여기서 그 장면만 다시 찍어 확인할 수 있어요.
        </p>
        <div className="mt-5">
          <Button label="리포트로 가기" variant="primary" size="lg" href="/report" as={Link} />
        </div>
      </Card>
    );
  }
  return <Workbench key={`${practice.recordId}-${practice.target.key}`} practice={practice} />;
}

function Workbench({ practice }: { practice: PracticeSession }) {
  const { target } = practice;
  return (
    <div className="space-y-6">
      <div>
        <Link href="/report" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
          <ArrowLeft className="size-4" aria-hidden /> 리포트로 돌아가기
        </Link>
        <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">구간 다시 연습</h1>
        <p className="mt-2 text-slate-600">
          지적받은 장면만 다시 찍어, 그 피드백이 고쳐졌는지 AI가 짧게 확인해요. 전체 분석보다 빠르고 비용이 훨씬 적어요.
        </p>
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <TargetCard practice={practice} />
        <TakeCard practice={practice} />
      </div>
      <AttemptList practice={practice} targetKey={target.key} />
    </div>
  );
}

function TargetCard({ practice }: { practice: PracticeSession }) {
  const { target } = practice;
  const [videoOk, setVideoOk] = useState(true);
  const range = target.end && target.end !== target.at ? `${target.at}–${target.end}` : target.at;
  const src = practice.videoUrl ? `${practice.videoUrl}#t=${toSec(target.at)}${target.end ? `,${toSec(target.end)}` : ""}` : null;
  return (
    <Card>
      <CardHeader title={target.label} description={`지난 영상 ${range} · ${MODE_META[practice.mode].label}`} />
      <div className="space-y-3 p-5 text-sm">
        <div className="flex flex-wrap gap-1.5">
          {target.stage && <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs text-indigo-700">{target.stage}</span>}
          {target.criterionLabel && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{target.criterionLabel}</span>}
        </div>
        {src && videoOk && (
          <video
            src={src}
            controls
            preload="metadata"
            onLoadedMetadata={(e) => {
              // 그 장면 시작으로 (주소의 #t= 를 무시하는 브라우저 대비)
              const start = toSec(target.at);
              if (start > 0 && Math.abs(e.currentTarget.currentTime - start) > 1) e.currentTarget.currentTime = start;
            }}
            onError={() => setVideoOk(false)}
            className="aspect-video w-full rounded-lg bg-slate-900"
            aria-label="지난 영상의 그 장면"
          />
        )}
        {target.original && (
          <blockquote className="border-l-2 border-slate-300 pl-3 italic leading-relaxed text-slate-600">
            <span className="mb-0.5 block text-xs font-semibold not-italic text-slate-500">그때 한 말·행동</span>“{target.original}”
          </blockquote>
        )}
        <p className="leading-relaxed text-slate-700">
          <span className="font-medium text-slate-800">지난 피드백 </span>
          {target.feedback}
        </p>
        <p className="flex gap-2 rounded-lg bg-amber-50/70 px-3 py-2 leading-relaxed text-slate-800">
          <Lightbulb className="mt-0.5 size-4 shrink-0 text-amber-500" aria-hidden />
          <span>
            <span className="font-medium">이렇게 바꿔 보세요 </span>
            {target.suggestion}
          </span>
        </p>
        {target.example && (
          <div className="rounded-lg bg-indigo-50/70 px-4 py-3">
            <p className="mb-1 flex items-center gap-1 text-xs font-semibold text-indigo-700">
              <MessageSquareQuote className="size-3.5" aria-hidden /> 소리 내어 해 보기
            </p>
            <p className="text-base leading-relaxed text-indigo-950">{target.example}</p>
          </div>
        )}
        {practice.promptText.trim() && (
          <details className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
            <summary className="cursor-pointer select-none font-medium text-slate-700">문제 다시 보기</summary>
            <p className="mt-1.5 whitespace-pre-wrap">{practice.promptText}</p>
          </details>
        )}
      </div>
    </Card>
  );
}

function TakeCard({ practice }: { practice: PracticeSession }) {
  const [source, setSource] = useState<"camera" | "file">("camera");
  const [clip, setClip] = useState<Clip | null>(null);
  const [model, setModel] = useState<string>(MODEL_OPTIONS[0].id);
  const [running, setRunning] = useState(false);
  const [step, setStep] = useState<{ id: PracticeStep; progress: number; detail: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<{ result: PracticeResult; meta: PracticeMeta; costUsd: number | null; saved: boolean } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const clipVideoRef = useRef<HTMLVideoElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const requests = useSessionStore((s) => s.requests[practice.mode]);

  useEffect(() => () => abortRef.current?.abort(), []);
  useEffect(() => () => (clip ? URL.revokeObjectURL(clip.url) : undefined), [clip]);

  function takeClip(file: File, durationSec: number | null, decodable: boolean) {
    setOutcome(null);
    setError(null);
    setClip({ file, url: URL.createObjectURL(file), durationSec, decodable });
  }

  async function pickFile(file: File | undefined) {
    if (!file) return;
    if (!isAcceptedVideo(file)) {
      setError("영상 파일(mp4·mov·webm 등)만 올릴 수 있어요.");
      return;
    }
    const probe = await probeVideo(file).catch(() => ({ durationSec: null, decodable: false }));
    if (probe.durationSec && probe.durationSec > 6 * 60) {
      setError("연습 영상이 너무 길어요(6분 이하). 그 장면만 잘라서 올려 주세요.");
      return;
    }
    takeClip(file, probe.durationSec, probe.decodable);
  }

  async function check() {
    if (!clip) return;
    const ac = new AbortController();
    abortRef.current = ac;
    setRunning(true);
    setError(null);
    setOutcome(null);
    try {
      const { result, meta, costUsd } = await runPractice(
        { clip: clip.file, durationSec: clip.durationSec, decodable: clip.decodable, session: practice, model, requests: requests.trim() },
        { signal: ac.signal, onStep: (id, progress, detail) => setStep({ id, progress, detail }) },
      );
      let saved = false;
      if (practice.recordId && !meta.mock) {
        const attempt: PracticeAttempt = {
          id: crypto.randomUUID(),
          targetKey: practice.target.key,
          targetLabel: practice.target.label,
          createdAt: new Date().toISOString(),
          verdict: result.verdict,
          score: result.score,
          summary: result.summary,
          nextTry: result.nextTry,
          model: meta.model,
        };
        saved = await appendAttempt(practice.recordId, attempt).catch(() => false);
      }
      setOutcome({ result, meta, costUsd, saved });
    } catch (err) {
      if (ac.signal.aborted) setError("확인을 취소했어요.");
      else setError(err instanceof GeminiClientError || err instanceof Error ? err.message : String(err));
    } finally {
      setRunning(false);
      setStep(null);
      abortRef.current = null;
    }
  }

  const activeIndex = step ? STEPS.findIndex((s) => s.id === step.id) : -1;

  return (
    <Card>
      <CardHeader title="다시 찍기" description="카메라로 바로 찍거나, 따로 찍은 영상을 올리세요." />
      <div className="space-y-4 p-5">
        {!clip ? (
          <>
            <Tabs
              tabs={[
                { id: "camera", label: "카메라로 찍기" },
                { id: "file", label: "파일로 올리기" },
              ]}
              value={source}
              onChange={setSource}
              label="연습 영상 넣는 방법"
              idPrefix="practice-source"
            />
            <div role="tabpanel" id="practice-source-panel" aria-labelledby={`practice-source-tab-${source}`}>
              {source === "camera" ? (
                <ClipRecorder onClip={(file, sec) => takeClip(file, sec, true)} />
              ) : (
                <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center">
                  <Button label="연습 영상 고르기" size="lg" icon={<Upload className="size-4" aria-hidden />} onClick={() => fileRef.current?.click()} />
                  <span className="text-xs text-slate-500">그 장면만 찍은 짧은 영상 (6분 이하)</span>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="video/*,.mp4,.mov,.webm,.m4v"
                    className="sr-only"
                    tabIndex={-1}
                    aria-hidden
                    onChange={(e) => {
                      void pickFile(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="space-y-2">
            <video ref={clipVideoRef} src={clip.url} controls playsInline className="aspect-video w-full rounded-lg bg-slate-900" aria-label="이번 연습 영상" />
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span>
                {clip.file.name} · {clip.durationSec ? formatSeconds(clip.durationSec) : "길이 확인 중"} · {formatBytes(clip.file.size)}
              </span>
              <Button
                label="다시 찍기"
                size="sm"
                isDisabled={running}
                icon={<Repeat2 className="size-3.5" aria-hidden />}
                onClick={() => {
                  setClip(null);
                  setOutcome(null);
                }}
              />
            </div>
          </div>
        )}

        <RadioList label="확인할 모델" orientation="horizontal" value={model} onChange={setModel} htmlName="practice-model">
          {MODEL_OPTIONS.map((m, i) => (
            <RadioListItem key={m.id} value={m.id} label={i === 0 ? `${m.label} (권장 · 빠르고 저렴)` : m.label} />
          ))}
        </RadioList>

        {running && step ? (
          <div className="rounded-xl border border-indigo-200 px-4 py-3" role="status" aria-live="polite">
            <div className="flex items-center gap-2">
              <LoaderCircle className="size-4 animate-spin text-indigo-500" aria-hidden />
              <p className="flex-1 text-sm font-medium">{STEPS[activeIndex]?.label} 중</p>
              <Button label="취소" size="sm" variant="ghost" icon={<X className="size-3.5" aria-hidden />} onClick={() => abortRef.current?.abort()} />
            </div>
            <ol className="mt-2 flex gap-3 text-xs">
              {STEPS.map((s, i) => (
                <li key={s.id} className={clsx("flex items-center gap-1", i < activeIndex ? "text-slate-500" : i === activeIndex ? "font-medium text-slate-800" : "text-slate-300")}>
                  {i < activeIndex && <Check className="size-3 text-emerald-500" aria-hidden />}
                  {s.label}
                </li>
              ))}
            </ol>
            <div className="mt-2">
              <ProgressBar label="확인 진행률" isLabelHidden value={Math.round(((activeIndex + Math.min(1, step.progress)) / STEPS.length) * 100)} />
            </div>
            <p className="mt-1 text-xs text-slate-500">{step.detail}</p>
          </div>
        ) : outcome || !clip ? null : (
          // 영상을 넣었으면 다음 할 일은 확인 — 엄지가 닿는 아래 막대에
          <ActionBar label="연습 확인하기">
            <Button label="AI로 확인하기" variant="primary" size="lg" width="100%" icon={<Sparkles className="size-4" aria-hidden />} onClick={() => void check()} />
          </ActionBar>
        )}
        {error && (
          <p role="alert" className="text-sm text-rose-600">
            {error}
          </p>
        )}

        {outcome && (
          <ResultView
            outcome={outcome}
            criterionLabel={practice.target.criterionLabel}
            hasRecord={practice.recordId !== null}
            onSeek={(sec) => {
              const v = clipVideoRef.current;
              if (!v) return;
              v.currentTime = sec;
              void v.play().catch(() => {});
            }}
            onRetry={() => {
              setClip(null);
              setOutcome(null);
            }}
          />
        )}
      </div>
    </Card>
  );
}

function ResultView({
  outcome,
  criterionLabel,
  hasRecord,
  onSeek,
  onRetry,
}: {
  outcome: { result: PracticeResult; meta: PracticeMeta; costUsd: number | null; saved: boolean };
  criterionLabel?: string;
  hasRecord: boolean;
  onSeek: (sec: number) => void;
  onRetry: () => void;
}) {
  const { result, meta, costUsd, saved } = outcome;
  const v = VERDICT_META[result.verdict];
  const Icon = VERDICT_ICON[result.verdict];
  return (
    <section aria-label="확인 결과" className="space-y-3 rounded-xl border border-slate-200 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-sm font-semibold ring-1 ${v.className}`}>
          <Icon className="size-4" aria-hidden /> {v.label}
        </span>
        {result.score !== null && criterionLabel && (
          <span className="text-sm text-slate-600">
            {criterionLabel} <b className="text-slate-900">{result.score}점</b>
          </span>
        )}
        <span className="ml-auto text-xs text-slate-500" title={COST_NOTE}>
          {meta.mock ? "모의 결과" : modelLabel(meta.model)}
          {costUsd !== null && ` · 약 ${formatUsd(costUsd)}`}
        </span>
      </div>
      <p className="text-sm leading-relaxed text-slate-800">{result.summary}</p>
      {result.good.length > 0 && (
        <div>
          <p className="text-xs font-semibold text-emerald-700">좋아진 점</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-slate-700">
            {result.good.map((g, i) => (
              <li key={i}>{g}</li>
            ))}
          </ul>
        </div>
      )}
      {result.remaining.length > 0 && (
        <div>
          <p className="text-xs font-semibold text-rose-700">더 고칠 점</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-slate-700">
            {result.remaining.map((g, i) => (
              <li key={i}>{g}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="rounded-lg bg-indigo-50/70 px-3 py-2 text-sm">
        <p className="text-xs font-semibold text-indigo-700">다음 시도에서 할 한 가지</p>
        <p className="mt-0.5 text-indigo-950">{result.nextTry}</p>
      </div>
      {result.transcript.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer select-none text-xs font-medium text-slate-600">이번에 한 말 ({result.transcript.length}줄)</summary>
          <ul className="mt-1.5 space-y-1">
            {result.transcript.map((c, i) => (
              <li key={i} className="flex items-baseline gap-2">
                <Button label={c.at} size="sm" variant="ghost" aria-label={`${c.at} 장면 보기`} onClick={() => onSeek(toSec(c.at))} />
                <span className="text-slate-700">{c.text}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
        <Button label="한 번 더 찍기" variant="primary" size="sm" icon={<Repeat2 className="size-3.5" aria-hidden />} onClick={onRetry} />
        <span className="text-xs text-slate-500">
          {saved ? "이 결과를 분석 기록에 남겼어요." : meta.mock ? "모의 결과는 기록에 남기지 않아요." : hasRecord ? "기록에 남기지 못했어요." : "이 리포트는 기록에 저장되지 않아 결과를 남기지 않았어요."}
        </span>
      </div>
    </section>
  );
}

function AttemptList({ practice, targetKey }: { practice: PracticeSession; targetKey: string }) {
  const record = useHistoryStore((s) => (practice.recordId ? s.records.find((r) => r.id === practice.recordId) : undefined));
  const attempts = useMemo(() => (record?.practice ?? []).filter((a) => a.targetKey === targetKey), [record, targetKey]);
  useEffect(() => {
    void useHistoryStore.getState().load();
  }, []);
  if (!practice.recordId || attempts.length === 0) return null;
  return (
    <Card>
      <CardHeader title="이 장면 연습 기록" description="다시 연습할 때마다 결과가 쌓여요 (영상은 남기지 않음)" />
      <ol className="divide-y divide-slate-100">
        {attempts.map((a, i) => (
          <li key={a.id} className="flex flex-wrap items-start gap-x-3 gap-y-1 px-5 py-3 text-sm">
            <span className="w-12 shrink-0 font-semibold text-slate-500">{i + 1}회</span>
            <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ${VERDICT_META[a.verdict].className}`}>
              {VERDICT_META[a.verdict].label}
            </span>
            {a.score !== null && <span className="shrink-0 text-xs text-slate-500">{a.score}점</span>}
            <span className="min-w-0 flex-1 text-slate-700">{a.summary}</span>
            <span className="shrink-0 text-xs text-slate-500">{fmtWhen(a.createdAt)}</span>
          </li>
        ))}
      </ol>
    </Card>
  );
}
