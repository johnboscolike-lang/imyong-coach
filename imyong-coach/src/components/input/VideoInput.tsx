"use client";

import { useState } from "react";
import { Camera, Upload } from "lucide-react";
import { useSessionStore, type VideoSource } from "@/lib/store";
import { VideoDropzone } from "@/components/input/VideoDropzone";
import { WebcamRecorder } from "@/components/input/WebcamRecorder";
import { Tabs } from "@/components/ui/Tabs";

const TABS: { id: VideoSource; label: string; icon: typeof Upload }[] = [
  { id: "upload", label: "파일 업로드", icon: Upload },
  { id: "webcam", label: "웹캠 녹화", icon: Camera },
];

export function VideoInput() {
  // 영상이 다른 곳(실전 모드 등)에서 들어오면 그 방식의 탭으로 (영상을 지울 때는 탭 그대로)
  const source = useSessionStore((s) => s.video?.source ?? null);
  const [tab, setTab] = useState<VideoSource>(source ?? "upload");
  const [prevSource, setPrevSource] = useState(source);
  if (source !== prevSource) {
    setPrevSource(source);
    if (source) setTab(source);
  }

  return (
    <div className="space-y-4">
      <Tabs
        tabs={TABS.map(({ id, label, icon: Icon }) => ({ id, label, icon: <Icon className="size-4" aria-hidden /> }))}
        value={tab}
        onChange={setTab}
        label="영상 입력 방식"
        idPrefix="video"
      />
      <div role="tabpanel" id="video-panel" aria-labelledby={`video-tab-${tab}`}>
        {tab === "upload" ? <VideoDropzone /> : <WebcamRecorder />}
      </div>
    </div>
  );
}
