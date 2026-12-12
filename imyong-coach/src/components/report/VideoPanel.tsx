"use client";

import { Button } from "@astryxdesign/core/Button";
import { Card as AstryxCard } from "@astryxdesign/core/Card";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import clsx from "clsx";
import { Film, Maximize2, X } from "lucide-react";
import { scrollBehavior } from "@/lib/motion";
import { formatBytes, formatSeconds } from "@/lib/format";
import { fixInfiniteDuration } from "@/lib/video";
import { useVideoSeek } from "@/components/report/VideoSeekContext";

/** 왼쪽 플레이어에 띄울 영상 (현재 세션의 영상 또는 저장된 기록의 영상) */
export interface PlaybackMedia {
  /** 재생할 주소. null이면 unavailable 안내를 보여 줌 */
  url: string | null;
  name: string;
  size: number | null;
  durationSec: number | null;
  /** 파일 이름 옆 보조 설명 (예: 분석용 영상으로 재생 중) */
  note?: string;
  unavailable?: { title: string; detail: string };
}

/** 리포트가 한 단(영상이 리포트 아래)으로 놓이는 너비 */
const NARROW = "(max-width: 1023px)";
const subscribeNarrow = (cb: () => void) => {
  const mq = window.matchMedia(NARROW);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};
const useNarrow = () => useSyncExternalStore(subscribeNarrow, () => window.matchMedia(NARROW).matches, () => false);

export function VideoPanel({ media }: { media: PlaybackMedia | null }) {
  const { videoRef, setFloatable } = useVideoSeek();
  const url = media?.url ?? null;
  const slotRef = useRef<HTMLDivElement>(null);
  const narrow = useNarrow();
  const [inView, setInView] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  // 한 단 화면에서 재생 중인데 영상 자리가 화면 밖이면 오른쪽 아래에 작게 띄움 (같은 영상 요소라 재생이 끊기지 않음)
  const floating = narrow && playing && !inView && !dismissed;

  useEffect(() => {
    setFloatable(narrow && !!url);
    return () => setFloatable(false);
  }, [narrow, url, setFloatable]);

  useEffect(() => {
    const el = slotRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { threshold: 0.3 });
    io.observe(el);
    return () => io.disconnect();
  }, [url]);

  // cacheComponents 환경에서는 다른 페이지로 이동해도 이 화면이 <Activity>로 숨겨진 채 남습니다.
  // 숨겨질 때 영상이 뒤에서 계속 재생되지 않도록 정지합니다.
  useLayoutEffect(() => {
    const el = videoRef.current;
    return () => el?.pause();
  }, [videoRef, url]);

  if (!media) {
    return (
      // 영상이 없을 때(샘플 둘러보기 등)는 큰 검은 상자 대신 작은 안내 카드 — 리포트가 먼저 보이도록
      <AstryxCard elevation="low" padding={0} className="flex items-center gap-3 px-4 py-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-600">
          <Film className="size-5" aria-hidden />
        </span>
        <p className="min-w-0 flex-1 text-sm text-slate-600">
          영상이 없어서 구성만 보여 드려요.<span className="hidden sm:inline"> 내 영상으로 분석하면 장면별로 바로 재생할 수 있어요.</span>
        </p>
        <span className="shrink-0">
          <Button label="영상 올리기" variant="primary" href="/" as={Link} />
        </span>
      </AstryxCard>
    );
  }

  if (!url) {
    return (
      <div className="flex aspect-video w-full flex-col items-center justify-center gap-2 rounded-2xl bg-slate-900 px-6 text-center text-slate-300">
        <Film className="size-8 text-slate-400" aria-hidden />
        <p className="text-sm">{media.unavailable?.title ?? "재생할 영상이 없어요."}</p>
        {media.unavailable?.detail && <p className="text-xs text-slate-400">{media.unavailable.detail}</p>}
      </div>
    );
  }

  return (
    <AstryxCard elevation="low" padding={0} className="overflow-hidden">
      <div ref={slotRef} className="relative aspect-video w-full bg-black">
        <div
          role={floating ? "region" : undefined}
          aria-label={floating ? "작게 띄운 영상" : undefined}
          className={clsx(
            floating
              ? "fixed right-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-40 w-[min(17rem,56vw)] overflow-hidden rounded-xl bg-black shadow-xl ring-1 ring-black/20 sm:bottom-4 print:hidden"
              : "absolute inset-0",
          )}
        >
          <video
            key={url}
            ref={videoRef}
            src={url}
            onLoadedMetadata={fixInfiniteDuration}
            onPlay={() => {
              setPlaying(true);
              setDismissed(false);
            }}
            onPause={() => setPlaying(false)}
            onEnded={() => setPlaying(false)}
            controls
            playsInline
            preload="metadata"
            className="aspect-video size-full bg-black"
          />
          {floating && (
            <div className="absolute top-1 right-1 flex gap-1">
              <button
                type="button"
                aria-label="영상 자리로 가기"
                onClick={() => slotRef.current?.scrollIntoView({ behavior: scrollBehavior(), block: "center" })}
                className="grid size-8 place-items-center rounded-full bg-black/60 text-white outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <Maximize2 className="size-4" aria-hidden />
              </button>
              <button
                type="button"
                aria-label="작은 영상 닫기"
                onClick={() => {
                  videoRef.current?.pause();
                  setDismissed(true);
                }}
                className="grid size-8 place-items-center rounded-full bg-black/60 text-white outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>
          )}
        </div>
      </div>
      <div className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs text-slate-500">
        <span className="truncate font-medium text-slate-700">
          {media.name}
          {media.note && <span className="ml-1.5 font-normal text-amber-600">{media.note}</span>}
        </span>
        <span className="shrink-0">
          {media.size !== null && formatBytes(media.size)}
          {media.size !== null && media.durationSec !== null && " · "}
          {media.durationSec !== null && formatSeconds(media.durationSec)}
        </span>
      </div>
    </AstryxCard>
  );
}
