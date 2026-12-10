"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Camera, Circle, Square, X } from "lucide-react";
import { cameraConstraints, cameraUnavailableReason, describeCameraError, useWakeLock } from "@/lib/camera";
import { formatSeconds, timeStamp } from "@/lib/format";

const MAX_SECONDS = 180;
const MIME_CANDIDATES = ["video/webm;codecs=vp8,opus", "video/webm;codecs=vp9,opus", "video/webm", "video/mp4"];

type Phase = "idle" | "requesting" | "preview" | "recording" | "saving";

/**
 * 짧은 연습 영상 녹화 (최대 3분). 녹화가 끝나면 onClip으로 파일과 길이를 넘기고 카메라를 끕니다.
 * 본 분석의 웹캠 녹화와 따로 동작해 지금 리포트·영상에는 영향을 주지 않습니다.
 */
export function ClipRecorder({ onClip }: { onClip: (file: File, durationSec: number) => void }) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useWakeLock(phase === "preview" || phase === "recording");

  const stopDevices = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };
  useEffect(
    () => () => {
      if (timerRef.current) clearInterval(timerRef.current);
      stopDevices();
    },
    [],
  );
  useEffect(() => {
    if (videoRef.current && streamRef.current && (phase === "preview" || phase === "recording")) {
      videoRef.current.srcObject = streamRef.current;
    }
  }, [phase]);

  async function open() {
    setError(null);
    const unavailable = cameraUnavailableReason();
    if (unavailable) {
      setError(unavailable);
      return;
    }
    setPhase("requesting");
    try {
      streamRef.current = await navigator.mediaDevices.getUserMedia(cameraConstraints());
      setPhase("preview");
    } catch (err) {
      setError(describeCameraError(err));
      setPhase("idle");
    }
  }

  function close() {
    if (timerRef.current) clearInterval(timerRef.current);
    stopDevices();
    setPhase("idle");
  }

  function start() {
    const stream = streamRef.current;
    if (!stream) return;
    const mimeType = MIME_CANDIDATES.find((t) => MediaRecorder.isTypeSupported(t)) ?? "";
    const recorder = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), videoBitsPerSecond: 1_500_000, audioBitsPerSecond: 96_000 });
    chunksRef.current = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunksRef.current.push(e.data);
    };
    recorder.onstop = () => {
      const durationSec = Math.min(MAX_SECONDS, (performance.now() - startedRef.current) / 1000);
      const type = recorder.mimeType || "video/webm";
      const blob = new Blob(chunksRef.current, { type });
      chunksRef.current = [];
      stopDevices();
      setPhase("idle");
      if (blob.size === 0) {
        setError("녹화된 내용이 없어요. 다시 시도해 주세요.");
        return;
      }
      onClip(new File([blob], `practice-${timeStamp()}.${type.includes("mp4") ? "mp4" : "webm"}`, { type }), durationSec);
    };
    recorder.start(1000);
    recorderRef.current = recorder;
    startedRef.current = performance.now();
    setElapsed(0);
    setPhase("recording");
    timerRef.current = setInterval(() => {
      const sec = (performance.now() - startedRef.current) / 1000;
      setElapsed(sec);
      if (sec >= MAX_SECONDS) stop();
    }, 250);
  }

  function stop() {
    if (timerRef.current) clearInterval(timerRef.current);
    const rec = recorderRef.current;
    if (rec && rec.state !== "inactive") {
      setPhase("saving");
      rec.stop();
    }
  }

  return (
    <div className="space-y-2">
      {phase === "idle" || phase === "requesting" ? (
        <div className="grid place-items-center rounded-xl border border-dashed border-slate-300 px-4 py-6">
          <Button label="카메라 켜기" size="lg" isLoading={phase === "requesting"} icon={<Camera className="size-4" aria-hidden />} onClick={() => void open()} />
        </div>
      ) : (
        <div className="relative overflow-hidden rounded-xl bg-slate-900">
          <video ref={videoRef} autoPlay muted playsInline className="aspect-video w-full -scale-x-100 object-cover" />
          {phase === "recording" && (
            <span className="absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white">
              <Circle className="size-2.5 animate-pulse fill-current" aria-hidden /> 녹화 중 {formatSeconds(elapsed)} / {formatSeconds(MAX_SECONDS)}
            </span>
          )}
          <div className="absolute inset-x-0 bottom-0 flex justify-center gap-2 bg-gradient-to-t from-black/60 p-3">
            {phase === "preview" && (
              <>
                <Button label="녹화 시작" variant="primary" size="lg" icon={<Circle className="size-3 fill-rose-500 text-rose-500" aria-hidden />} onClick={start} />
                <Button label="끄기" size="lg" icon={<X className="size-4" aria-hidden />} onClick={close} />
              </>
            )}
            {phase === "recording" && (
              <Button label="녹화 종료" size="lg" icon={<Square className="size-3 fill-current" aria-hidden />} onClick={stop} />
            )}
            {phase === "saving" && <span className="text-sm text-white">저장하는 중…</span>}
          </div>
        </div>
      )}
      <p className="text-xs text-slate-500">그 장면만 1~3분 안으로 찍으세요. 짧을수록 빠르고 비용도 적어요.</p>
      {error && (
        <p role="alert" className="text-xs text-rose-600">
          {error}
        </p>
      )}
    </div>
  );
}
