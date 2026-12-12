"use client";

import { audioToVideo, isAudioFile } from "@/lib/ffmpeg/audioToVideo";
import { useRef, useState } from "react";
import clsx from "clsx";
import { Camera, CircleAlert, FileVideo, FolderOpen, Images, LoaderCircle, Trash2, Upload } from "lucide-react";
import { Button } from "@astryxdesign/core/Button";
import { Sheet } from "@/components/ui/Sheet";
import { useIsTouch } from "@/lib/useIsPhone";
import { MAX_VIDEO_MINUTES, MAX_VIDEO_SECONDS } from "@/lib/constants";
import { formatBytes, formatSeconds } from "@/lib/format";
import { useSessionStore } from "@/lib/store";
import { isAcceptedVideo, probeVideo } from "@/lib/video";

export function VideoDropzone() {
  const video = useSessionStore((s) => s.video);
  const setVideo = useSessionStore((s) => s.setVideo);
  const inputRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const touch = useIsTouch();
  const [sourceOpen, setSourceOpen] = useState(false);
  /** 휴대폰: 시트를 닫은 뒤 고르기 창을 엶 (시트가 열린 채로 파일 창을 띄우면 일부 브라우저가 막음) */
  const pickFrom = (ref: React.RefObject<HTMLInputElement | null>) => {
    setSourceOpen(false);
    setTimeout(() => ref.current?.click(), 0);
  };
  const dragDepth = useRef(0);
  const [isDragging, setIsDragging] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);

  async function handleFile(file: File) {
    setError(null);
    setWarning(null);
    if (isAudioFile(file)) {
      // 목소리만 녹음한 면접 답변: 고정 화면 + 소리 영상으로 바꿔 같은 방식으로 분석
      setChecking(true);
      try {
        file = await audioToVideo(file);
      } catch (err) {
        setChecking(false);
        setError(err instanceof Error ? err.message : String(err));
        return;
      }
      setChecking(false);
      setWarning("음성 답변이라 자세·시선 같은 비언어 항목은 평가하지 않아요.");
    } else if (!isAcceptedVideo(file)) {
      setError("mp4, mov, webm 영상이나 m4a·mp3 녹음 파일을 올릴 수 있어요.");
      return;
    }
    setChecking(true);
    const probe = await probeVideo(file);
    setChecking(false);
    if (probe.durationSec !== null && probe.durationSec > MAX_VIDEO_SECONDS + 1) {
      setError(`영상이 ${formatSeconds(probe.durationSec)}로 최대 ${MAX_VIDEO_MINUTES}분을 넘어요. 잘라서 다시 올려 주세요.`);
      return;
    }
    if (!probe.decodable) {
      setWarning(
        "이 브라우저가 재생하지 못하는 코덱이에요(예: 아이폰 HEVC). 호환 모드로 압축하므로 시간이 더 걸리고(15분 영상 약 3~5분), 리포트에서는 분석용 영상으로 재생됩니다.",
      );
    }
    setVideo({ file, source: "upload", ...probe });
  }

  const fileInput = (
    <input
      ref={inputRef}
      type="file"
      accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm,audio/*,.m4a,.mp3,.wav"
      aria-label="연습 영상 파일 고르기"
      className="sr-only"
      tabIndex={-1}
      onChange={(e) => {
        const file = e.target.files?.[0];
        if (file) void handleFile(file);
        e.target.value = "";
      }}
    />
  );

  // 휴대폰: 카메라 앱을 바로 열어 찍으면 그대로 올라옴 (http 주소에서도 동작, 앱 안 녹화보다 화질·흔들림 보정이 좋음)
  const cameraInput = (
    <input
      ref={cameraRef}
      type="file"
      accept="video/*"
      capture
      aria-label="휴대폰 카메라로 영상 찍기"
      className="sr-only"
      tabIndex={-1}
      onChange={(e) => {
        const file = e.target.files?.[0];
        if (file) void handleFile(file);
        e.target.value = "";
      }}
    />
  );

  // 휴대폰 사진 보관함: 카메라 없이 '사진·동영상' 목록이 바로 열림
  const galleryInput = (
    <input
      ref={galleryRef}
      type="file"
      accept="video/*"
      aria-label="사진 보관함에서 영상 고르기"
      className="sr-only"
      tabIndex={-1}
      onChange={(e) => {
        const file = e.target.files?.[0];
        if (file) void handleFile(file);
        e.target.value = "";
      }}
    />
  );

  const sourceSheet = (
    <Sheet isOpen={sourceOpen} onOpenChange={setSourceOpen} title="영상 가져오기" description={`연습 영상이나 녹음(m4a·mp3)을 어디서 가져올까요? 최대 ${MAX_VIDEO_MINUTES}분`}>
      <div className="grid gap-2">
        <SourceButton icon={Camera} title="카메라로 찍기" note="카메라 앱이 열려요 · 흔들림 보정·화질이 가장 좋아요" onClick={() => pickFrom(cameraRef)} />
        <SourceButton icon={Images} title="사진 보관함에서" note="이미 찍어 둔 연습 영상" onClick={() => pickFrom(galleryRef)} />
        <SourceButton icon={FolderOpen} title="파일에서" note="파일 앱·드라이브의 영상이나 녹음 파일" onClick={() => pickFrom(inputRef)} />
      </div>
    </Sheet>
  );

  if (video && video.source === "upload") {
    return (
      <div className="space-y-3">
        {fileInput}
        <video src={video.url} controls playsInline className="aspect-video w-full rounded-xl bg-slate-900" />
        <div className="flex items-center gap-3 rounded-xl border border-slate-200 px-3.5 py-2.5">
          <FileVideo className="size-5 shrink-0 text-indigo-600" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{video.file.name}</p>
            <p className="text-xs text-slate-500">
              {formatBytes(video.file.size)}
              {video.durationSec !== null && ` · ${formatSeconds(video.durationSec)}`}
            </p>
          </div>
          <Button label="교체" size="sm" variant="ghost" onClick={() => (touch ? setSourceOpen(true) : inputRef.current?.click())} />
          <Button label="영상 삭제" size="sm" variant="ghost" isIconOnly icon={<Trash2 className="size-4" aria-hidden />} onClick={() => setVideo(null)} />
        </div>
        {warning && <Notice tone="warn">{warning}</Notice>}
        {cameraInput}
        {galleryInput}
        {sourceSheet}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {fileInput}
      {cameraInput}
      {galleryInput}
      {sourceSheet}
      <button
        type="button"
        data-sheet-trigger={touch ? "" : undefined}
        aria-haspopup={touch ? "dialog" : undefined}
        onClick={() => (touch ? setSourceOpen(true) : inputRef.current?.click())}
        onDragEnter={(e) => {
          e.preventDefault();
          dragDepth.current += 1;
          setIsDragging(true);
        }}
        onDragOver={(e) => e.preventDefault()}
        onDragLeave={() => {
          dragDepth.current -= 1;
          if (dragDepth.current <= 0) setIsDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          dragDepth.current = 0;
          setIsDragging(false);
          const file = e.dataTransfer.files?.[0];
          if (file) void handleFile(file);
        }}
        disabled={checking}
        className={clsx(
          "press flex aspect-video w-full flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-6 text-center transition-colors",
          isDragging
            ? "border-indigo-500 bg-indigo-50 text-indigo-700"
            : "border-slate-300 bg-slate-50/60 text-slate-600 hover:border-indigo-400 hover:bg-indigo-50/40",
        )}
      >
        {checking ? (
          <LoaderCircle className="size-8 animate-spin text-indigo-500" aria-hidden />
        ) : (
          <span className="grid size-12 place-items-center rounded-full bg-white shadow-sm ring-1 ring-slate-200">
            <Upload className="size-5 text-indigo-600" aria-hidden />
          </span>
        )}
        <span>
          <span className="block font-medium text-slate-800">
            {checking ? "영상 정보를 확인하는 중…" : touch ? "영상 가져오기" : "영상을 끌어다 놓거나 클릭해서 선택"}
          </span>
          <span className="mt-1 block text-xs text-slate-500">{touch ? `카메라 · 사진 보관함 · 파일 / 최대 ${MAX_VIDEO_MINUTES}분` : `MP4 · MOV · WebM / 최대 ${MAX_VIDEO_MINUTES}분`}</span>
        </span>
      </button>
      {touch && (
        <Button label="휴대폰 카메라로 찍기" size="lg" isDisabled={checking} icon={<Camera className="size-4" aria-hidden />} onClick={() => cameraRef.current?.click()} className="w-full" />
      )}
      {error && <Notice tone="error">{error}</Notice>}
    </div>
  );
}

function SourceButton({ icon: Icon, title, note, onClick }: { icon: typeof Camera; title: string; note: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="press flex min-h-16 w-full items-center gap-3 rounded-2xl bg-slate-50 px-4 py-3 text-left ring-1 ring-slate-200 outline-none hover:bg-indigo-50 focus-visible:ring-2 focus-visible:ring-indigo-500"
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white text-indigo-600 ring-1 ring-slate-200">
        <Icon className="size-5" aria-hidden />
      </span>
      <span className="min-w-0">
        <span className="block font-semibold text-slate-900">{title}</span>
        <span className="block text-xs text-slate-500">{note}</span>
      </span>
    </button>
  );
}

function Notice({ tone, children }: { tone: "error" | "warn"; children: React.ReactNode }) {
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className={clsx(
        "flex items-start gap-2 rounded-lg px-3 py-2 text-sm",
        tone === "error" ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-800",
      )}
    >
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      {children}
    </p>
  );
}
