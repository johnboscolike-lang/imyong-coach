"use client";

import { useEffect } from "react";
import { IS_WEB } from "@/lib/web/mode";

/** 웹판만: 오프라인 화면용 서비스 워커 등록 (PC 앱은 필요 없음) */
export function ServiceWorker() {
  useEffect(() => {
    if (!IS_WEB || !("serviceWorker" in navigator)) return;
    void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  }, []);
  return null;
}
