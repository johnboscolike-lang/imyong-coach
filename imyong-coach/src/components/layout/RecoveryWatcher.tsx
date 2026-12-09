"use client";

import { IS_WEB } from "@/lib/web/mode";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { CircleAlert, CircleCheck, FolderOpen, LoaderCircle, X } from "lucide-react";
import { newRecord } from "@/lib/history/files";
import { useHistoryStore } from "@/lib/history/store";
import { openRecord } from "@/lib/history/viewer";
import { isAnalysisRunning } from "@/lib/pipeline";
import { STALE_MS, clearPending, fetchJob, jobAction, loadPending, type PendingAnalysis } from "@/lib/recovery";

type Notice = { tone: "info" | "ok" | "error"; text: string; recordId?: string };

const DAY_MS = 24 * 60 * 60 * 1000;

/** 서버가 끝낸 결과를 기록에 저장 (이미 저장돼 있으면 그대로) */
async function saveRecovered(p: PendingAnalysis, result: Extract<Awaited<ReturnType<typeof fetchJob>>, { status: "done" }>["result"]) {
  const history = useHistoryStore.getState();
  await history.load();
  if (useHistoryStore.getState().records.some((r) => r.id === p.jobId)) return;
  await history.add(newRecord({ ...p.record, id: p.jobId, report: result.report, meta: result.meta }), null);
}

/**
 * 창이 닫히거나 새로고침되어 받지 못한 분석 결과 복구.
 * 앱을 열 때(그리고 진행 중이면 몇 초마다) 남아 있는 작업 번호로 서버에 결과를 물어 기록에 저장하고 알려 줍니다.
 */
export function RecoveryWatcher() {
  const router = useRouter();
  const [notice, setNotice] = useState<Notice | null>(null);

  useEffect(() => {
    if (IS_WEB) return; // 웹판에는 서버 작업이 없음
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const later = (ms: number) => {
      if (!stopped) timer = setTimeout(() => void check(), ms);
    };

    async function check() {
      const p = loadPending();
      if (!p || stopped) return;
      // 이 창이 분석 중이거나, 다른 창이 아직 그 분석을 진행 중이면 기다림
      if (isAnalysisRunning() || Date.now() - p.heartbeat < STALE_MS) return later(STALE_MS);
      let job;
      try {
        job = await fetchJob(p.jobId);
      } catch {
        return later(10000);
      }
      if (stopped) return;
      if (job.status === "running") {
        setNotice({ tone: "info", text: "창이 닫히기 전에 시작한 AI 분석이 아직 진행 중이에요. 끝나면 자동으로 기록에 저장할게요." });
        return later(5000);
      }
      if (job.status === "done") {
        try {
          await saveRecovered(p, job.result);
          setNotice({ tone: "ok", text: `창이 닫힌 동안 끝난 AI 분석 결과를 기록에 저장했어요 (${p.record.title}).`, recordId: p.jobId });
        } catch (err) {
          setNotice({ tone: "error", text: `되찾은 분석 결과를 저장하지 못했어요: ${err instanceof Error ? err.message : String(err)}` });
          return later(10000);
        }
      } else if (job.status === "error") {
        setNotice({ tone: "error", text: `창이 닫힌 동안 진행하던 AI 분석은 오류로 끝났어요: ${job.error.message}` });
      } else if (Date.now() - Date.parse(p.startedAt) < DAY_MS) {
        setNotice({ tone: "error", text: "지난번 AI 분석은 끝나지 않았어요 (도중에 프로그램이 꺼졌을 수 있어요). 영상을 다시 올려 분석해 주세요." });
      }
      clearPending(p.jobId);
      void jobAction(p.jobId, "forget");
    }

    void check();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, []);

  if (!notice) return null;
  const Icon = notice.tone === "ok" ? CircleCheck : notice.tone === "info" ? LoaderCircle : CircleAlert;
  return (
    <div
      role={notice.tone === "error" ? "alert" : "status"}
      className={clsx(
        "fixed right-4 top-20 z-50 w-[min(24rem,calc(100vw-2rem))] rounded-2xl border bg-white px-4 py-3 text-sm shadow-lg print:hidden",
        notice.tone === "ok" ? "border-emerald-200" : notice.tone === "info" ? "border-indigo-200" : "border-rose-200",
      )}
    >
      <div className="flex items-start gap-2.5">
        <Icon
          className={clsx(
            "mt-0.5 size-4 shrink-0",
            notice.tone === "ok" ? "text-emerald-600" : notice.tone === "info" ? "animate-spin text-indigo-500" : "text-rose-600",
          )}
          aria-hidden
        />
        <p className="flex-1 text-slate-700">{notice.text}</p>
        <button type="button" onClick={() => setNotice(null)} aria-label="알림 닫기" className="rounded p-0.5 text-slate-500 hover:text-slate-600">
          <X className="size-4" />
        </button>
      </div>
      {notice.recordId && (
        <button
          type="button"
          onClick={async () => {
            const id = notice.recordId!;
            setNotice(null);
            if (await openRecord(id)) router.push("/report");
          }}
          className="ml-6 mt-2 flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
        >
          <FolderOpen className="size-3.5" aria-hidden /> 기록 열기
        </button>
      )}
    </div>
  );
}
