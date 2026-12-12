"use client";

import { createContext, useCallback, useContext, useMemo, useRef, type RefObject } from "react";
import { scrollBehavior } from "@/lib/motion";

interface VideoSeekValue {
  videoRef: RefObject<HTMLVideoElement | null>;
  hasVideo: boolean;
  seekTo: (seconds: number) => void;
  /** 좁은 화면에서 영상이 화면 밖이면 작게 띄워 재생할 수 있는지 (VideoPanel이 알려 줌) */
  setFloatable: (on: boolean) => void;
}

const VideoSeekContext = createContext<VideoSeekValue | null>(null);

/** 왼쪽 영상 플레이어와 오른쪽 리포트(타임스탬프)를 연결합니다. */
export function VideoSeekProvider({ hasVideo, children }: { hasVideo: boolean; children: React.ReactNode }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const floatableRef = useRef(false);

  const seekTo = useCallback((seconds: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = seconds;
    void video.play().catch(() => {});
    // 1단(휴대폰·태블릿) 화면: 영상이 화면 밖이면 작은 영상이 아래에 떠서 읽던 자리를 그대로 두고 재생.
    // 작게 띄울 수 없을 때만 영상 위치로 스크롤
    if (!window.matchMedia("(min-width: 1024px)").matches && !floatableRef.current) {
      video.scrollIntoView({ behavior: scrollBehavior(), block: "center" });
    }
  }, []);

  const setFloatable = useCallback((on: boolean) => {
    floatableRef.current = on;
  }, []);

  const value = useMemo(() => ({ videoRef, hasVideo, seekTo, setFloatable }), [hasVideo, seekTo, setFloatable]);
  return <VideoSeekContext.Provider value={value}>{children}</VideoSeekContext.Provider>;
}

export function useVideoSeek() {
  const ctx = useContext(VideoSeekContext);
  if (!ctx) throw new Error("useVideoSeek must be used within VideoSeekProvider");
  return ctx;
}
