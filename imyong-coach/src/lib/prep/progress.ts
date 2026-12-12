"use client";

import { useSyncExternalStore } from "react";

/**
 * 실연 준비 카드 기록(안다/모른다)과 자동 넘김 설정 — 이 기기에만 저장(로그인·AI 없이 동작).
 * 다른 탭에서 바꿔도 바로 맞춰짐.
 */
const KEY = "imyong-coach:prep:v1";

export type Mark = "know" | "dont";

export interface PrepPrefs {
  /** 자동 넘김: 핵심어를 가린 채 보여 주는 시간(초) */
  intervalSec: number;
  /** 자동 넘김 때 이 기기의 한국어 음성으로 읽기 */
  speak: boolean;
  /** 모르는 카드(아직 '안다'가 아닌 카드)만 */
  onlyUnsure: boolean;
}

interface PrepSaved {
  marks: Record<string, Mark>;
  prefs: PrepPrefs;
}

export const DEFAULT_PREFS: PrepPrefs = { intervalSec: 5, speak: false, onlyUnsure: false };
export const INTERVAL_CHOICES = [3, 5, 8] as const;

const EMPTY: PrepSaved = { marks: {}, prefs: DEFAULT_PREFS };
let cache: PrepSaved | null = null;
const listeners = new Set<() => void>();

function parse(text: string | null): PrepSaved {
  if (!text) return EMPTY;
  try {
    const v = JSON.parse(text) as Partial<PrepSaved>;
    const marks: Record<string, Mark> = {};
    for (const [k, m] of Object.entries(v.marks ?? {})) if (m === "know" || m === "dont") marks[k] = m;
    const p: Partial<PrepPrefs> = v.prefs ?? {};
    return {
      marks,
      prefs: {
        intervalSec: INTERVAL_CHOICES.includes(p.intervalSec as 3) ? (p.intervalSec as number) : DEFAULT_PREFS.intervalSec,
        speak: p.speak === true,
        onlyUnsure: p.onlyUnsure === true,
      },
    };
  } catch {
    return EMPTY;
  }
}

function read(): PrepSaved {
  if (cache) return cache;
  try {
    cache = parse(localStorage.getItem(KEY));
  } catch {
    cache = EMPTY;
  }
  return cache;
}

function write(next: PrepSaved) {
  cache = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* 저장 공간이 꽉 찼거나 막힘 — 이번 화면에서는 그대로 씀 */
  }
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY) return;
    cache = parse(e.newValue);
    cb();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

/** 서버 렌더에서는 빈 기록 */
export const usePrepSaved = () => useSyncExternalStore(subscribe, read, () => EMPTY);

export function setMark(id: string, mark: Mark | null) {
  const cur = read();
  const marks = { ...cur.marks };
  if (mark) marks[id] = mark;
  else delete marks[id];
  write({ ...cur, marks });
}

/** 고른 카드들의 기록을 지움 (ids 없으면 전부) */
export function clearMarks(ids?: string[]) {
  const cur = read();
  if (!ids) return write({ ...cur, marks: {} });
  const marks = { ...cur.marks };
  for (const id of ids) delete marks[id];
  write({ ...cur, marks });
}

export function setPrefs(patch: Partial<PrepPrefs>) {
  const cur = read();
  write({ ...cur, prefs: { ...cur.prefs, ...patch } });
}
