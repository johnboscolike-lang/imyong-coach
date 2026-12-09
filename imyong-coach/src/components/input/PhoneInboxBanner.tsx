"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Smartphone } from "lucide-react";

/** 휴대폰 연결이 켜져 있고 아직 가져가지 않은 파일이 있으면 입력 화면 위에 알림 */
export function PhoneInboxBanner() {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setInterval> | null = null;
    const check = async () => {
      const s = (await fetch("/api/companion", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null)) as {
        enabled?: boolean;
        inbox?: { taken: boolean }[];
      } | null;
      if (!alive) return;
      setCount(s?.inbox?.filter((i) => !i.taken).length ?? 0);
      // 연결이 켜져 있을 때만 몇 초마다 확인
      if (s?.enabled && !timer) timer = setInterval(() => void check(), 4000);
      if (!s?.enabled && timer) {
        clearInterval(timer);
        timer = null;
      }
    };
    void check();
    return () => {
      alive = false;
      if (timer) clearInterval(timer);
    };
  }, []);
  if (!count) return null;
  return (
    <Link href="/phone" className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900 hover:bg-emerald-100">
      <Smartphone className="size-4" aria-hidden /> 휴대폰에서 파일 {count}개가 왔어요 — 눌러서 분석 준비
    </Link>
  );
}
