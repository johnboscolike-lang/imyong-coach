"use client";

import { useEffect, useRef, useState } from "react";
import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { BottomSheet } from "@astryxdesign/core/BottomSheet";
import { Button } from "@astryxdesign/core/Button";
import { useIsPhone } from "@/lib/useIsPhone";

const MARK = "imyongSheet";

/**
 * 휴대폰 '뒤로'(안드로이드 뒤로 버튼·스와이프)로 시트 닫기: 열 때 같은 주소의 기록을 하나 쌓고,
 * 뒤로 가서 그 기록을 벗어나면 닫음. 다른 방법(Esc·바깥 누르기·버튼)으로 닫으면 쌓았던 기록을 되돌림.
 * 기록마다 번호를 달아, 시트 위에 시트(목록 → 삭제 확인)가 열려도 위 시트를 닫을 때 아래 시트는 그대로.
 */
let sheetSeq = 0;
function useBackToClose(isOpen: boolean, close: () => void) {
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  });
  useEffect(() => {
    if (!isOpen) return;
    const id = ++sheetSeq;
    const prev = window.history.state;
    window.history.pushState({ ...prev, [MARK]: id }, "");
    let popped = false;
    const onPop = (e: PopStateEvent) => {
      // 위에 열린 시트가 자기 기록을 되돌린 것(내 기록으로 돌아옴)이면 그대로
      if (e.state?.[MARK] === id) return;
      popped = true;
      closeRef.current();
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      if (!popped && window.history.state?.[MARK] === id) window.history.back();
    };
  }, [isOpen]);
}

/**
 * 아래에서 올라오는 시트 (Astryx BottomSheet: 초점 가둠·Esc로 닫기·끌어 내려 닫기) + 보이는 제목 + 뒤로 가기로 닫기.
 * 휴대폰에서 모달·긴 펼침 대신 씁니다.
 */
export function Sheet({
  isOpen,
  onOpenChange,
  title,
  description,
  children,
  height = "hug",
  purpose = "info",
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  height?: "hug" | "capped" | "tall";
  purpose?: "info" | "form" | "required";
}) {
  useBackToClose(isOpen, () => onOpenChange(false));
  // 닫혀 있을 때는 안쪽을 그리지 않음(숨은 같은 고르기·글자가 두 벌 생기지 않게), 닫히는 움직임 동안만 남김
  const [keep, setKeep] = useState(false);
  if (isOpen && !keep) setKeep(true);
  useEffect(() => {
    if (isOpen || !keep) return;
    const t = setTimeout(() => setKeep(false), 400);
    return () => clearTimeout(t);
  }, [isOpen, keep]);
  return (
    <BottomSheet isOpen={isOpen} onOpenChange={onOpenChange} label={title} height={height} purpose={purpose} padding={4}>
      <div className="space-y-4 pb-[env(safe-area-inset-bottom)]">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-slate-900">{title}</h2>
          {description && <p className="mt-1 text-sm text-slate-600">{description}</p>}
        </div>
        {(isOpen || keep) && children}
      </div>
    </BottomSheet>
  );
}

export interface ConfirmOptions {
  title: string;
  description: string;
  actionLabel: string;
  /** 되돌릴 수 없는 일(삭제)이면 true — 빨간 버튼 */
  destructive?: boolean;
}

/**
 * window.confirm 대신: 휴대폰은 아래 시트, 큰 화면은 Astryx AlertDialog.
 * `const [confirm, confirmUi] = useConfirm(); if (!(await confirm({...}))) return;` + `{confirmUi}`를 화면에 둠
 */
export function useConfirm() {
  const phone = useIsPhone();
  const [pending, setPending] = useState<(ConfirmOptions & { resolve: (ok: boolean) => void }) | null>(null);
  const confirm = (o: ConfirmOptions) => new Promise<boolean>((resolve) => setPending({ ...o, resolve }));
  const finish = (ok: boolean) => {
    pending?.resolve(ok);
    setPending(null);
  };
  const ui = phone ? (
    <Sheet isOpen={pending !== null} onOpenChange={(o) => !o && finish(false)} title={pending?.title ?? ""} description={pending?.description}>
      <div className="grid gap-2">
        <Button label={pending?.actionLabel ?? "확인"} variant={pending?.destructive ? "destructive" : "primary"} size="lg" onClick={() => finish(true)} />
        <Button label="취소" variant="secondary" size="lg" onClick={() => finish(false)} />
      </div>
    </Sheet>
  ) : (
    <AlertDialog
      isOpen={pending !== null}
      onOpenChange={(o) => !o && finish(false)}
      title={pending?.title ?? ""}
      description={pending?.description ?? ""}
      actionLabel={pending?.actionLabel ?? "확인"}
      actionVariant={pending?.destructive ? "destructive" : "primary"}
      cancelLabel="취소"
      onAction={() => finish(true)}
    />
  );
  return [confirm, ui] as const;
}
