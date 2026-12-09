"use client";

import { useEffect, useState } from "react";
import { Download, X } from "lucide-react";

interface VersionInfo {
  install: "git" | "zip" | "desktop";
  latest: { date: string; sha: string } | null;
  updateAvailable: boolean;
}

const DISMISS_KEY = "imyong-coach:update-dismissed";
let checked: Promise<VersionInfo | null> | null = null;

/** 새 버전 알림 (ZIP으로 받아 쓰는 경우). 한 번 닫으면 그 버전에 대해서는 다시 띄우지 않음 */
export function UpdateNotice() {
  const [info, setInfo] = useState<VersionInfo | null>(null);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    let alive = true;
    // 화면을 옮겨도 한 번만 확인
    checked ??= fetch("/api/version", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<VersionInfo>) : null))
      .catch(() => null);
    void checked.then((v) => {
      if (!alive || !v?.updateAvailable || !v.latest) return;
      let dismissed = "";
      try {
        dismissed = localStorage.getItem(DISMISS_KEY) ?? "";
      } catch {
        /* 무시 */
      }
      if (dismissed !== v.latest.sha) setInfo(v);
    });
    return () => {
      alive = false;
    };
  }, []);

  if (!info?.latest || hidden) return null;
  const when = new Date(info.latest.date).toLocaleDateString("ko-KR", { month: "long", day: "numeric" });
  return (
    <div role="status" className="border-b border-emerald-200 bg-emerald-50 print:hidden">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm text-emerald-900 sm:px-6">
        <Download className="size-4 shrink-0 text-emerald-600" aria-hidden />
        <span className="min-w-0 flex-1">
          {info.install === "desktop" ? (
            <>
              <b>새 버전 {info.latest.sha}이 나왔어요</b> ({when}).{" "}
              <a className="font-semibold underline" href="https://github.com/johnboscolike-lang/imyong-coach/releases/latest" target="_blank" rel="noreferrer">
                설치 파일 받기
              </a>{" "}
              — 새로 설치해도 기록·연결은 그대로예요.
            </>
          ) : (
            <>
              <b>새 버전이 있어요</b> ({when} 업데이트). 프로그램 검은 창을 닫고 <b>업데이트.bat</b>을 실행하면 받아져요. 기록·API 키·보관함은 그대로예요.
            </>
          )}
        </span>
        <button
          type="button"
          onClick={() => {
            try {
              localStorage.setItem(DISMISS_KEY, info.latest!.sha);
            } catch {
              /* 무시 */
            }
            setHidden(true);
          }}
          className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-emerald-800 hover:bg-emerald-100"
        >
          <X className="size-3.5" aria-hidden /> 나중에
        </button>
      </div>
    </div>
  );
}
