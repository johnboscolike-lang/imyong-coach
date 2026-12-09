"use client";

import { useEffect, useRef } from "react";

/**
 * 녹화 중 마이크 소리 물결 (wavesurfer.js 녹음 플러그인의 실시간 그림). 소리가 안 들어오면 납작해져 바로 알 수 있음.
 * 녹화 자체는 ExamRunner의 MediaRecorder가 하고, 여기서는 같은 스트림을 그리기만 함(트랙을 끄지 않음).
 */
export function LiveWaveform({ stream, color, className }: { stream: MediaStream | null; color: string; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!stream || !el || stream.getAudioTracks().length === 0) return;
    let cancelled = false;
    let cleanup = () => {};
    void (async () => {
      const [{ default: WaveSurfer }, { default: RecordPlugin }] = await Promise.all([
        import("wavesurfer.js"),
        import("wavesurfer.js/dist/plugins/record.esm.js"),
      ]);
      if (cancelled) return;
      const ws = WaveSurfer.create({ container: el, waveColor: color, height: "auto", barWidth: 3, barGap: 2, barRadius: 3, cursorWidth: 0, interact: false });
      const rec = ws.registerPlugin(RecordPlugin.create({ scrollingWaveform: true, scrollingWaveformWindow: 4, renderRecordedAudio: false }));
      const mic = rec.renderMicStream(stream);
      cleanup = () => {
        mic.onDestroy();
        ws.destroy();
      };
    })().catch(() => {
      /* 그리기 실패해도 녹화는 계속 */
    });
    return () => {
      cancelled = true;
      cleanup();
    };
  }, [stream, color]);
  return <div ref={box} aria-hidden className={className} />;
}
