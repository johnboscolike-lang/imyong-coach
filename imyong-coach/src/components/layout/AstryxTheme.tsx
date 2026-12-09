"use client";

import { useEffect, useState, type ReactNode } from "react";
import { MotionConfig } from "motion/react";
import { Theme } from "@astryxdesign/core/theme";
import { defaultThemeSlug, themes } from "@/astryx-themes";

/**
 * Astryx(Meta 디자인 시스템) 테마 — 머리글의 화면 밝기 버튼(html[data-theme])과 맞춰 밝게·어둡게·시스템 설정.
 */
export function AstryxTheme({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<"system" | "light" | "dark">("system");
  useEffect(() => {
    const read = () => {
      const t = document.documentElement.dataset.theme;
      setMode(t === "light" || t === "dark" ? t : "system");
    };
    read();
    const obs = new MutationObserver(read);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => obs.disconnect();
  }, []);
  return (
    <Theme theme={themes[defaultThemeSlug]} mode={mode}>
      {/* Motion 움직임 전체: 운영체제 '동작 줄이기'를 켜면 위치·크기 움직임 없이 바로 */}
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </Theme>
  );
}
