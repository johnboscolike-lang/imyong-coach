"use client";

import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import clsx from "clsx";
import { Bell, FileText, LoaderCircle, NotebookPen, Square, Timer, Volume2, X } from "lucide-react";
import { Button } from "@astryxdesign/core/Button";
import { useBeforeUnload } from "@/components/layout/UnloadGuard";
import { ExamDone, type ExamResult } from "@/components/exam/ExamDone";
import { ExamSetup, type ExamSetupResult } from "@/components/exam/ExamSetup";
import { attachmentKind } from "@/lib/attachments";
import { cameraConstraints, cameraUnavailableReason, describeCameraError, useWakeLock } from "@/lib/camera";
import { MAX_VIDEO_SECONDS, MODE_META } from "@/lib/constants";
import {
  beep,
  clock,
  examTimeLimits,
  loadVoices,
  pickKoreanVoice,
  pickRandom,
  recordLimitSec,
  saveExamPrefs,
  speechText,
  splitInstant,
  type ExamTimes,
} from "@/lib/exam";
import { timeStamp } from "@/lib/format";
import { loadProblemIntoSession } from "@/lib/problems/session";
import { useProblemsStore } from "@/lib/problems/store";
import type { Problem } from "@/lib/problems/types";
import type { EvalMode } from "@/lib/schema/report";
import { useSessionStore } from "@/lib/store";

type Phase = "setup" | "planning" | "countdown" | "recording" | "saving" | "done";

interface Run {
  mode: EvalMode;
  problem: Problem | null;
  title: string;
  /** 구상 시간에 보여 줄 글 (면접은 즉답형을 뺀 부분) */
  shown: string;
  /** 녹화 중에 띄울 즉답형 문항 (없으면 빈 문자열) */
  instant: string;
  attachments: { url: string; name: string; kind: "image" | "pdf" }[];
  times: ExamTimes;
  autoStop: boolean;
  limitSec: number | null;
  /** 즉답형을 소리로 읽어 주기 (면접 + 즉답형 문항이 있을 때만) */
  readAloud: boolean;
}

const COUNTDOWN_SEC = 5;
const MIME_CANDIDATES = ["video/webm;codecs=vp8,opus", "video/webm;codecs=vp9,opus", "video/webm", "video/mp4"];
const subscribeNothing = () => () => {};

/**
 * 실전 모드 진행: 준비 → 구상(카메라 꺼짐) → 5초 뒤 자동 녹화 → 제한 시간에 종료 → 분석
 * 시간은 시작 시각 기준으로 계산해 다른 화면에 다녀와도 어긋나지 않습니다.
 */
export function ExamRunner() {
  const mounted = useSyncExternalStore(subscribeNothing, () => true, () => false);
  const [phase, setPhase] = useState<Phase>("setup");
  const [run, setRun] = useState<Run | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(0);
  const [planEndsAt, setPlanEndsAt] = useState(0);
  const [planStartedAt, setPlanStartedAt] = useState(0);
  const [countEndsAt, setCountEndsAt] = useState(0);
  const [recStartedAt, setRecStartedAt] = useState(0);
  const [revealedAtSec, setRevealedAtSec] = useState<number | null>(null);
  const [memo, setMemo] = useState("");
  const [result, setResult] = useState<ExamResult | null>(null);
  const [reading, setReading] = useState(false);
  const [speechNote, setSpeechNote] = useState<string | null>(null);
  const [lastPickId, setLastPickId] = useState<string | null>(null);

  // 구상·녹화 중에 휴대폰 화면이 꺼지지 않게
  useWakeLock(phase === "planning" || phase === "countdown" || phase === "recording");

  const previewRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioRef = useRef<AudioContext | null>(null);
  const wakeRef = useRef<{ release: () => Promise<void> } | null>(null);
  const urlsRef = useRef<string[]>([]);
  // 녹화가 끝날 때(onstop) 읽는 값 — 그 시점의 최신 값이 필요해 ref로도 둠
  const runRef = useRef<Run | null>(null);
  const planUsedRef = useRef(0);
  const revealedRef = useRef<number | null>(null);
  const speechTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useBeforeUnload(phase === "planning" || phase === "countdown" || phase === "recording" || phase === "saving");

  const stopStream = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };
  const releaseWake = () => {
    void wakeRef.current?.release().catch(() => {});
    wakeRef.current = null;
  };
  /** 읽기를 멈추고 녹화 소리를 다시 켬 */
  const stopSpeech = () => {
    if (speechTimerRef.current) clearTimeout(speechTimerRef.current);
    speechTimerRef.current = null;
    try {
      window.speechSynthesis?.cancel();
    } catch {
      /* 지원 안 함 */
    }
    streamRef.current?.getAudioTracks().forEach((t) => (t.enabled = true));
  };

  // 화면을 떠나면(다른 메뉴로 이동) 카메라를 끄고, 녹화 중이었다면 지금까지 녹화한 것을 저장
  useEffect(
    () => () => {
      stopSpeech();
      const rec = recorderRef.current;
      if (rec && rec.state !== "inactive") rec.stop();
      else stopStream();
      releaseWake();
    },
    [],
  );
  // 문제지 미리보기 주소는 다음 실전을 시작할 때 정리 (다른 메뉴에 다녀와도 화면 상태는 남아 있어 여기서 지우지 않음)

  // 미리보기 연결
  useEffect(() => {
    const el = previewRef.current;
    const stream = streamRef.current;
    if (el && stream && el.srcObject !== stream) {
      el.srcObject = stream;
      void el.play().catch(() => {});
    }
  }, [phase]);

  /* ───────────── 시작 ───────────── */

  async function start(setup: ExamSetupResult) {
    setError(null);
    setBusy(true);
    try {
      const unavailable = cameraUnavailableReason();
      if (unavailable) throw new Error(unavailable);
      // 권한만 먼저 확인 (구상하는 동안은 카메라를 꺼 둠)
      try {
        const test = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        test.getTracks().forEach((t) => t.stop());
      } catch (err) {
        throw new Error(describeCameraError(err));
      }

      const problems = useProblemsStore.getState().problems.filter((p) => p.mode === setup.mode);
      let problem: Problem | null = null;
      let text = "";
      let files: File[] = [];
      let title = "";
      if (setup.choice.kind === "input") {
        const s = useSessionStore.getState();
        text = s.promptText;
        files = s.promptFiles.map((f) => f.file);
        title = "새 분석 화면에 입력한 문제";
      } else {
        const id = setup.choice.kind === "problem" ? setup.choice.id : null;
        problem = id ? (problems.find((p) => p.id === id) ?? null) : pickRandom(problems, lastPickId);
        if (!problem) throw new Error("문제를 찾지 못했어요. 문제 보관함을 확인해 주세요.");
        text = problem.promptText;
        files = (await useProblemsStore.getState().filesOf(problem)).files;
        title = problem.title;
        setLastPickId(problem.id);
      }
      const split = setup.mode === "interview" ? splitInstant(text) : { prepared: text.trim(), instant: "" };
      urlsRef.current.forEach((u) => URL.revokeObjectURL(u));
      const attachments = files.map((f) => ({ url: URL.createObjectURL(f), name: f.name, kind: attachmentKind(f) ?? ("image" as const) }));
      urlsRef.current = attachments.map((a) => a.url);
      saveExamPrefs(setup.mode, setup.times.planMin, setup.autoStop, setup.readAloud);
      const readAloud = setup.mode === "interview" && setup.readAloud && Boolean(split.instant);
      if (readAloud) void loadVoices(); // 음성 목록을 미리 불러 둠

      try {
        audioRef.current ??= new AudioContext();
      } catch {
        audioRef.current = null;
      }
      try {
        const wl = (navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock;
        wakeRef.current = (await wl?.request("screen")) ?? null;
      } catch {
        wakeRef.current = null;
      }

      const next: Run = {
        mode: setup.mode,
        problem,
        title,
        shown: split.prepared,
        instant: split.instant,
        attachments,
        times: setup.times,
        autoStop: setup.autoStop,
        limitSec: recordLimitSec(setup.mode, setup.times).sec,
        readAloud,
      };
      runRef.current = next;
      revealedRef.current = null;
      setRun(next);
      const t = Date.now();
      setNow(t);
      setPlanStartedAt(t);
      setPlanEndsAt(t + setup.times.planMin * 60_000);
      setMemo("");
      setRevealedAtSec(null);
      setResult(null);
      setPhase("planning");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  /* ───────────── 구상 끝 → 카메라 켜고 5초 → 녹화 ───────────── */

  function endPlanning() {
    if (phase !== "planning") return;
    planUsedRef.current = (Date.now() - planStartedAt) / 1000;
    beep(audioRef.current, 880, 160, 2);
    void openCamera();
  }

  async function openCamera() {
    const t = Date.now();
    setNow(t);
    setCountEndsAt(t + COUNTDOWN_SEC * 1000);
    setPhase("countdown");
    stopStream();
    try {
      streamRef.current = await navigator.mediaDevices.getUserMedia(cameraConstraints());
      const el = previewRef.current;
      if (el) {
        el.srcObject = streamRef.current;
        void el.play().catch(() => {});
      }
    } catch {
      setError("카메라를 다시 켜지 못했어요. 다른 프로그램이 카메라를 쓰고 있는지 확인하고 '녹화 다시 시도'를 눌러 주세요.");
    }
  }

  function beginRecording() {
    const stream = streamRef.current;
    if (!stream) return;
    const mimeType = MIME_CANDIDATES.find((m) => MediaRecorder.isTypeSupported(m)) ?? "";
    const options: MediaRecorderOptions & { videoKeyFrameIntervalDuration?: number } = {
      ...(mimeType ? { mimeType } : {}),
      videoBitsPerSecond: 2_000_000,
      audioBitsPerSecond: 96_000,
      videoKeyFrameIntervalDuration: 1000,
    };
    const recorder = new MediaRecorder(stream, options);
    chunksRef.current = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunksRef.current.push(e.data);
    };
    const startedAt = Date.now();
    recorder.onstop = () => void finalize(recorder, startedAt);
    recorder.start(1000);
    recorderRef.current = recorder;
    setRecStartedAt(startedAt);
    setNow(startedAt);
    setPhase("recording");
  }

  function stopRecording() {
    const rec = recorderRef.current;
    if (rec && rec.state !== "inactive") {
      setPhase("saving");
      rec.stop();
    }
  }

  function reveal() {
    if (revealedRef.current !== null) return;
    revealedRef.current = (Date.now() - recStartedAt) / 1000;
    setRevealedAtSec(revealedRef.current);
    beep(audioRef.current, 660, 220, 3);
    // 알림음이 끝난 뒤 읽기 시작
    if (runRef.current?.readAloud) setTimeout(() => void speakInstant(), 900);
  }

  /**
   * 즉답형을 한국어 음성으로 읽기. 읽는 동안 녹화의 마이크만 꺼서(영상은 계속)
   * AI가 읽어 준 목소리를 수험생 답변으로 받아 적지 않게 함. 끝나거나 멈추면 다시 켬.
   */
  async function speakInstant() {
    const r = runRef.current;
    const rec = recorderRef.current;
    if (!r?.instant || !rec || rec.state !== "recording") return;
    const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
    if (!synth || typeof SpeechSynthesisUtterance === "undefined") {
      setSpeechNote("이 브라우저는 소리로 읽기를 지원하지 않아요. 화면의 문항을 보고 답해 주세요.");
      return;
    }
    const voice = pickKoreanVoice(await loadVoices());
    if (!voice) {
      setSpeechNote("이 컴퓨터에 한국어 음성이 없어 소리로 읽지 못했어요. 화면의 문항을 보고 답해 주세요.");
      return;
    }
    stopSpeech();
    const text = speechText(r.instant);
    const u = new SpeechSynthesisUtterance(text);
    u.voice = voice;
    u.lang = voice.lang;
    u.rate = 0.95;
    const tracks = streamRef.current?.getAudioTracks() ?? [];
    const finish = () => {
      if (speechTimerRef.current) clearTimeout(speechTimerRef.current);
      speechTimerRef.current = null;
      tracks.forEach((t) => (t.enabled = true));
      setReading(false);
    };
    u.onend = finish;
    u.onerror = finish;
    tracks.forEach((t) => (t.enabled = false));
    // 끝 알림이 오지 않는 경우에도 마이크가 꺼진 채로 남지 않게 (글자 수로 넉넉히 잡은 시간 뒤 다시 켬)
    speechTimerRef.current = setTimeout(() => {
      synth.cancel();
      finish();
    }, 4000 + text.length * 250);
    setSpeechNote(null);
    setReading(true);
    synth.speak(u);
  }

  async function finalize(recorder: MediaRecorder, startedAt: number) {
    const durationSec = Math.min(MAX_VIDEO_SECONDS, (Date.now() - startedAt) / 1000);
    const settings = streamRef.current?.getVideoTracks()[0]?.getSettings();
    stopSpeech();
    setReading(false);
    recorderRef.current = null;
    stopStream();
    releaseWake();
    const type = recorder.mimeType || "video/webm";
    const blob = new Blob(chunksRef.current, { type });
    chunksRef.current = [];
    const run = runRef.current;
    if (blob.size === 0 || !run) {
      setError("녹화된 데이터가 없어요. 처음부터 다시 해 주세요.");
      setPhase("setup");
      return;
    }
    const file = new File([blob], `exam-${timeStamp()}.${type.includes("mp4") ? "mp4" : "webm"}`, { type });
    // 새 분석 화면에 문제·시간 조건·영상을 채움 (보관함 문제면 기록이 그 문제에 연결됨)
    const s = useSessionStore.getState();
    if (run.problem) await loadProblemIntoSession(run.problem);
    else s.setMode(run.mode);
    s.setTimeLimits(examTimeLimits(run.mode, run.times));
    s.setVideo({ file, durationSec, source: "webcam", decodable: true, width: settings?.width ?? 1280, height: settings?.height ?? 720 });
    setResult({
      mode: run.mode,
      title: run.title,
      planMin: run.times.planMin,
      planUsedSec: planUsedRef.current,
      durationSec,
      limitSec: run.limitSec,
      revealedAtSec: revealedRef.current,
      hasInstant: Boolean(run.instant),
    });
    setPhase("done");
  }

  function quit() {
    stopSpeech();
    setReading(false);
    const rec = recorderRef.current;
    if (rec && rec.state !== "inactive") {
      rec.onstop = null;
      rec.stop();
      recorderRef.current = null;
    }
    stopStream();
    releaseWake();
    setError(null);
    setPhase("setup");
  }

  /* ───────────── 시계 ───────────── */

  const onTick = useEffectEvent(() => {
    const t = Date.now();
    setNow(t);
    if (phase === "planning" && t >= planEndsAt) endPlanning();
    else if (phase === "countdown" && t >= countEndsAt && streamRef.current) beginRecording();
    else if (phase === "countdown" && t >= countEndsAt + 8000 && !streamRef.current && !error) {
      // 다른 메뉴에 다녀오는 사이 카메라가 꺼진 경우 등
      setError("카메라가 켜지지 않았어요. '녹화 다시 시도'를 눌러 주세요.");
    }
    else if (phase === "recording" && run) {
      const sec = (t - recStartedAt) / 1000;
      if (run.mode === "interview" && run.instant && run.times.preparedMin && sec >= run.times.preparedMin * 60) reveal();
      if (sec >= MAX_VIDEO_SECONDS || (run.autoStop && run.limitSec && sec >= run.limitSec)) stopRecording();
    }
  });
  useEffect(() => {
    if (phase !== "planning" && phase !== "countdown" && phase !== "recording") return;
    const id = setInterval(() => onTick(), 250);
    return () => clearInterval(id);
  }, [phase]);

  if (!mounted) return <p className="text-sm text-slate-500">불러오는 중…</p>;

  if (phase === "setup" || !run) {
    return (
      <section className="max-w-3xl rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6" aria-label="실전 준비">
        <ExamSetup onStart={start} busy={busy} error={error} />
      </section>
    );
  }

  if (phase === "done" && result) {
    return (
      <ExamDone
        result={result}
        onAgain={() => {
          setPhase("setup");
          setError(null);
        }}
      />
    );
  }

  /* ───────────── 구상 ───────────── */

  if (phase === "planning") {
    const total = run.times.planMin * 60;
    const left = (planEndsAt - now) / 1000;
    return (
      <div className="space-y-4">
        <div className="sticky top-16 z-10 flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white/95 p-4 shadow-sm backdrop-blur">
          <Timer className="size-6 text-indigo-600" aria-hidden />
          {/* basis: 좁은 화면에서 글이 눌리지 않고 버튼이 다음 줄로 내려가게 */}
          <div className="min-w-0 flex-1 basis-56">
            <p className="text-sm font-medium text-slate-500">
              구상 시간 · {MODE_META[run.mode].label} · {run.title}
            </p>
            <p
              className={clsx("font-mono text-4xl font-bold tabular-nums", left <= 60 ? "text-rose-600" : "text-slate-900")}
              role="timer"
              aria-label="남은 구상 시간"
            >
              {clock(left)}
            </p>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full bg-indigo-500" style={{ width: `${Math.min(100, ((total - left) / total) * 100)}%` }} />
            </div>
          </div>
          <div className="flex gap-2">
            <Button label="구상 끝 — 바로 시작" variant="primary" onClick={endPlanning} />
            <Button label="그만두기" variant="ghost" icon={<X className="size-4" aria-hidden />} onClick={quit} />
          </div>
        </div>
        <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
          <ProblemView run={run} />
          <MemoBox memo={memo} onChange={setMemo} />
        </div>
      </div>
    );
  }

  /* ───────────── 카운트다운 · 녹화 ───────────── */

  const elapsed = phase === "recording" ? (now - recStartedAt) / 1000 : 0;
  const limit = run.limitSec;
  const over = limit !== null && elapsed > limit;
  const preparedSec = run.times.preparedMin ? run.times.preparedMin * 60 : null;
  const revealed = revealedAtSec !== null;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
        <div className="space-y-3">
          <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-slate-900">
            <video ref={previewRef} muted playsInline className="size-full -scale-x-100 object-cover" />
            {phase === "countdown" && (
              <div className="absolute inset-0 grid place-items-center bg-black/50 text-center text-white">
                <div>
                  <p className="text-sm font-medium opacity-90">곧 녹화가 시작돼요 · 자세를 갖추세요</p>
                  <p className="mt-1 text-7xl font-bold tabular-nums drop-shadow" role="timer">
                    {Math.max(1, Math.ceil((countEndsAt - now) / 1000))}
                  </p>
                </div>
              </div>
            )}
            {(phase === "recording" || phase === "saving") && (
              <div className="absolute left-3 top-3 flex items-center gap-2 rounded-full bg-black/60 px-3 py-1 text-sm font-medium text-white">
                <span className={clsx("size-2.5 rounded-full bg-rose-500", phase === "recording" && "animate-pulse")} />
                <span className="font-mono tabular-nums">녹화 {clock(elapsed, { up: true })}</span>
              </div>
            )}
            {phase === "saving" && (
              <div className="absolute inset-0 grid place-items-center bg-black/50 text-sm text-white">
                <span className="flex items-center gap-2">
                  <LoaderCircle className="size-4 animate-spin" aria-hidden /> 녹화 파일 저장 중…
                </span>
              </div>
            )}
          </div>
          {error && (
            <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {error}
              <Button
                label="녹화 다시 시도"
                size="sm"
                onClick={() => {
                  setError(null);
                  void openCamera();
                }}
              />
            </div>
          )}
        </div>

        <div className="space-y-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-sm font-medium text-slate-500">{run.mode === "demo" ? "수업실연" : "답변"} 시간</p>
            <p className={clsx("font-mono text-4xl font-bold tabular-nums", over ? "text-rose-600" : "text-slate-900")} role="timer" aria-label="녹화 시간">
              {clock(elapsed, { up: true })}
              {limit !== null && <span className="text-xl font-medium text-slate-500"> / {clock(limit)}</span>}
            </p>
            {limit !== null && (
              <>
                <p className={clsx("mt-1 text-sm", over ? "font-medium text-rose-600" : limit - elapsed <= 60 ? "font-medium text-amber-700" : "text-slate-500")}>
                  {over ? `제한 시간 ${clock(elapsed - limit, { up: true })} 초과` : `남은 시간 ${clock(limit - elapsed)}`}
                  {run.autoStop && !over && " · 끝나면 자동 종료"}
                </p>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                  <div className={clsx("h-full", over ? "bg-rose-500" : "bg-indigo-500")} style={{ width: `${Math.min(100, (elapsed / limit) * 100)}%` }} />
                </div>
              </>
            )}
            {run.mode === "interview" && phase === "recording" && (
              <p className="mt-2 text-xs text-slate-500">
                {revealed
                  ? `즉답형 ${clock(elapsed - (revealedAtSec ?? 0), { up: true })} 경과${run.times.instantMin ? ` / ${clock(run.times.instantMin * 60)}` : ""}`
                  : preparedSec
                    ? `구상형 답변 남은 시간 ${clock(preparedSec - elapsed)}`
                    : "구상형 답변 중"}
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              {phase === "recording" && (
                <Button label="녹화 종료" variant="primary" icon={<Square className="size-3.5 fill-current" aria-hidden />} onClick={stopRecording} />
              )}
              {phase === "recording" && run.mode === "interview" && run.instant && !revealed && (
                <Button label="구상형 끝 — 즉답형 보기" icon={<Bell className="size-4" aria-hidden />} onClick={reveal} />
              )}
              <Button label="그만두기" variant="ghost" icon={<X className="size-4" aria-hidden />} onClick={quit} />
            </div>
          </div>

          <div aria-live="assertive">
            {revealed && (
              <section className="animate-[pulse_1s_ease-in-out_2] rounded-2xl border-2 border-amber-400 bg-amber-50 p-4" aria-label="즉답형 문항">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="flex items-center gap-1.5 text-sm font-bold text-amber-900">
                    <Bell className="size-4" aria-hidden /> 즉답형 문항
                  </h2>
                  {run.readAloud && phase === "recording" && (
                    <span className="ml-auto flex items-center gap-2">
                      {reading && (
                        <span className="flex items-center gap-1 text-xs font-medium text-amber-800" role="status">
                          <Volume2 className="size-3.5 animate-pulse" aria-hidden /> 읽는 중 · 녹화 소리 잠시 꺼짐
                        </span>
                      )}
                      <Button label="다시 듣기" size="sm" isDisabled={reading} icon={<Volume2 className="size-3.5" aria-hidden />} onClick={() => void speakInstant()} />
                    </span>
                  )}
                </div>
                <p className="mt-2 whitespace-pre-wrap text-base leading-relaxed text-slate-900">{run.instant}</p>
                {speechNote && <p className="mt-2 text-xs text-amber-800">{speechNote}</p>}
              </section>
            )}
          </div>

          <details className="rounded-2xl border border-slate-200 bg-white p-4" open={run.mode === "interview" && !revealed}>
            <summary className="flex cursor-pointer items-center gap-1.5 text-sm font-semibold text-slate-700">
              <FileText className="size-4 text-indigo-600" aria-hidden /> {run.mode === "demo" ? "수업 조건" : "구상형 문항"}
            </summary>
            <p className="mt-2 max-h-72 overflow-y-auto whitespace-pre-wrap text-sm leading-relaxed text-slate-700">{run.shown || "(문제 글 없음)"}</p>
          </details>
          {memo.trim() && (
            <details className="rounded-2xl border border-slate-200 bg-white p-4" open>
              <summary className="flex cursor-pointer items-center gap-1.5 text-sm font-semibold text-slate-700">
                <NotebookPen className="size-4 text-indigo-600" aria-hidden /> 구상 메모
              </summary>
              <p className="mt-2 max-h-60 overflow-y-auto whitespace-pre-wrap text-sm leading-relaxed text-slate-700">{memo}</p>
            </details>
          )}
        </div>
      </div>
    </div>
  );
}

function ProblemView({ run }: { run: Run }) {
  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" aria-label="문제">
      <h2 className="flex items-center gap-1.5 font-semibold">
        <FileText className="size-4 text-indigo-600" aria-hidden /> {run.mode === "demo" ? "수업 조건" : "구상형 문항"}
      </h2>
      {run.shown ? (
        <p className="whitespace-pre-wrap text-[15px] leading-relaxed text-slate-800">{run.shown}</p>
      ) : (
        <p className="text-sm text-slate-500">문제 글이 없어요. 아래 문제지를 보세요.</p>
      )}
      {run.mode === "interview" && run.instant && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">즉답형 문항은 녹화 중에 화면에 나와요.</p>
      )}
      {run.attachments.length > 0 && (
        <div className="space-y-2 border-t border-slate-100 pt-3">
          <p className="text-xs font-medium text-slate-500">문제지 {run.attachments.length}개</p>
          {run.attachments.map((a) =>
            a.kind === "image" ? (
              // eslint-disable-next-line @next/next/no-img-element -- 이 컴퓨터의 파일(blob)이라 next/image를 쓰지 않음
              <img key={a.url} src={a.url} alt={a.name} className="w-full rounded-lg border border-slate-200" />
            ) : (
              <a
                key={a.url}
                href={a.url}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-indigo-700 ring-1 ring-slate-200 hover:bg-indigo-50"
              >
                <FileText className="size-4" aria-hidden /> {a.name} (PDF 새 창으로 열기)
              </a>
            ),
          )}
        </div>
      )}
    </section>
  );
}

function MemoBox({ memo, onChange }: { memo: string; onChange: (v: string) => void }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <label htmlFor="exam-memo" className="flex items-center gap-1.5 font-semibold">
        <NotebookPen className="size-4 text-indigo-600" aria-hidden /> 구상 메모
      </label>
      <p className="mt-1 text-xs text-slate-500">녹화하는 동안에도 옆에 보여요. 저장되지는 않아요.</p>
      <textarea
        id="exam-memo"
        value={memo}
        onChange={(e) => onChange(e.target.value)}
        rows={14}
        className="mt-2 w-full resize-y rounded-lg border border-slate-300 px-3 py-2 text-sm leading-relaxed focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
        placeholder={"도입: 인사 · 전시 학습 상기 · 동기 유발…\n전개: 활동 1 …\n정리: …"}
      />
    </section>
  );
}
