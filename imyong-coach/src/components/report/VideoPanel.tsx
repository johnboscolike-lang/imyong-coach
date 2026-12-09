"use client";

import { Button } from "@astryxdesign/core/Button";
import { Card as AstryxCard } from "@astryxdesign/core/Card";
import { useLayoutEffect } from "react";
import Link from "next/link";
import { Film } from "lucide-react";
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

export function VideoPanel({ media }: { media: PlaybackMedia | null }) {
  const { videoRef } = useVideoSeek();
  const url = media?.url ?? null;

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
      <video
        key={url}
        ref={videoRef}
        src={url}
        onLoadedMetadata={fixInfiniteDuration}
        controls
        playsInline
        preload="metadata"
        className="aspect-video w-full bg-black"
      />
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
