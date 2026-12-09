"use client";

import { useState } from "react";
import { DatabaseBackup } from "lucide-react";
import { Button } from "@astryxdesign/core/Button";
import { downloadFullBackup } from "@/lib/backup";
import { backupReminder, snoozeBackupReminder, useBackupInfo } from "@/lib/backupReminder";
import type { HistoryRecord } from "@/lib/history/types";
import { useFolderSync } from "@/lib/history/folderSync";
import { useNow } from "@/lib/useNow";

/**
 * 기록 화면의 백업 알림 — 분석 기록은 이 컴퓨터의 브라우저에만 저장되는데 백업도 동기화도 안 하고 있을 때만,
 * 그리고 자주는 아니게 (조건은 lib/backupReminder.ts). 폴더 동기화를 연결해 두었으면 나오지 않습니다.
 */
export function BackupReminder({ records }: { records: HistoryRecord[] }) {
  const status = useFolderSync((s) => s.status);
  const { lastBackup, snoozeUntil } = useBackupInfo();
  const [busy, setBusy] = useState(false);
  const now = useNow(); // 화면을 연 시각 (미리 렌더링할 때는 null)
  // 폴더가 연결되어 있거나(허용 대기·오류 포함) 아직 확인 중이면 알리지 않음 — 그쪽 안내가 따로 있음
  const folderConnected = status !== "disconnected" && status !== "unsupported";
  const reminder = now === null ? null : backupReminder({ records, folderConnected, lastBackup, snoozeUntil, now });
  if (!reminder) return null;

  const since = reminder.kind === "never" ? "아직 백업한 적이 없어요" : `마지막 백업이 ${reminder.days}일 전이에요`;
  return (
    <section aria-label="백업 안내" className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <DatabaseBackup className="size-4 shrink-0" aria-hidden />
      <p className="min-w-[min(100%,16rem)] flex-1">
        <b className="font-semibold">{since}.</b> 분석 기록은 이 컴퓨터의 브라우저에만 저장돼요. 브라우저 데이터를 지우거나 컴퓨터를 바꾸면 사라지니, 전체 백업을 한 번 해 두세요.
      </p>
      <span className="flex shrink-0 gap-2">
        <Button
          label="지금 백업"
          variant="primary"
          isLoading={busy}
          onClick={() => {
            setBusy(true);
            void downloadFullBackup(records).finally(() => setBusy(false));
          }}
        />
        <Button label="나중에" variant="ghost" onClick={snoozeBackupReminder} />
      </span>
    </section>
  );
}
