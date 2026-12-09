"use client";

import { useEffect, useState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";

/** 화면 밝기: 시스템 설정 따르기 → 밝게 → 어둡게 (이 컴퓨터에 기억) */
const KEY = "imyong-coach:theme";
type Theme = "system" | "light" | "dark";
const NEXT: Record<Theme, Theme> = { system: "light", light: "dark", dark: "system" };
/** 주소창·상태 표시줄 색 (layout.tsx의 viewport.themeColor와 같은 값) */
const BAR = { light: "#ffffff", dark: "#17181a" };
/** 직접 밝게/어둡게를 고르면 두 theme-color(밝게·어둡게용) 모두 그 색으로, 시스템이면 원래대로 */
function syncBar(t: Theme) {
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => {
    const own = m.media.includes("dark") ? BAR.dark : BAR.light;
    m.content = t === "system" ? own : BAR[t];
  });
}
const LABEL: Record<Theme, string> = { system: "화면 밝기: 시스템 설정", light: "화면 밝기: 밝게", dark: "화면 밝기: 어둡게" };

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>("system");
  useEffect(() => {
    let saved: Theme = "system";
    try {
      const v = localStorage.getItem(KEY);
      if (v === "light" || v === "dark") saved = v;
    } catch {
      /* 사생활 보호 모드 */
    }
    syncBar(saved);
    queueMicrotask(() => setTheme(saved));
  }, []);
  const Icon = theme === "dark" ? Moon : theme === "light" ? Sun : Monitor;
  return (
    <button
      type="button"
      onClick={() => {
        const next = NEXT[theme];
        setTheme(next);
        if (next === "system") delete document.documentElement.dataset.theme;
        else document.documentElement.dataset.theme = next;
        syncBar(next);
        try {
          if (next === "system") localStorage.removeItem(KEY);
          else localStorage.setItem(KEY, next);
        } catch {
          /* 무시 */
        }
      }}
      title={LABEL[theme]}
      aria-label={LABEL[theme]}
      className="press grid size-10 place-items-center rounded-lg text-slate-600 hover:bg-slate-100"
    >
      <Icon className="size-4" aria-hidden />
    </button>
  );
}

/** 첫 그림 전에 저장된 밝기를 적용 (깜빡임 방지) — layout의 <head>에 넣는 짧은 스크립트 */
export const THEME_BOOT = `try{var t=localStorage.getItem("${KEY}");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;
