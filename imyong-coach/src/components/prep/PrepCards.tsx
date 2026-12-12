"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import { Button } from "@astryxdesign/core/Button";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { ToggleButton, ToggleButtonGroup } from "@astryxdesign/core/ToggleButton";
import { ArrowLeft, ArrowRight, Check, Pause, Play, RotateCcw, Shuffle, X } from "lucide-react";
import { ActionBar } from "@/components/ui/ActionBar";
import { Keyed, Source } from "@/components/prep/Keyed";
import { ALL, TopicSelect } from "@/components/prep/TopicSelect";
import { useWakeLock } from "@/lib/camera";
import { useIsPhone } from "@/lib/useIsPhone";
import { loadVoices, pickKoreanVoice } from "@/lib/exam";
import { GG_PREP, deckOf, plainText, type DeckCard } from "@/lib/prep";
import { INTERVAL_CHOICES, clearMarks, setMark, setPrefs, usePrepSaved, type Mark } from "@/lib/prep/progress";

const ALL_CARDS = deckOf(GG_PREP.topics);

/** 섞기: 같은 seed면 같은 순서 (다시 그려도 순서가 흔들리지 않게) */
function shuffled<T>(items: T[], seed: number): T[] {
  const out = [...items];
  let s = seed || 1;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * 카드: 핵심어를 가린 문장을 보고 떠올린 뒤 안다/모른다만 고름.
 * 자동 넘김: 가린 채 N초 → 핵심어 공개(원하면 소리로 읽기) → 다음 카드. 손을 쓰지 않고 듣고 보며 외우는 용도.
 */
export function PrepCards() {
  const { marks, prefs } = usePrepSaved();
  const phone = useIsPhone();
  const [topic, setTopic] = useState(ALL);
  const [seed, setSeed] = useState(0);
  // 이번 한 바퀴에 쓸 기록 — 안다를 눌러도 지금 넘기는 순서가 흔들리지 않게 시작할 때 굳힘
  const [frozen, setFrozen] = useState<Record<string, Mark> | null>(null);
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [auto, setAuto] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const voiceRef = useRef<SpeechSynthesisVoice | null>(null);

  const base = frozen ?? marks;
  const queue = useMemo(() => {
    let cards = topic === ALL ? ALL_CARDS : ALL_CARDS.filter((c) => c.topicId === topic);
    if (prefs.onlyUnsure) cards = cards.filter((c) => base[c.id] !== "know");
    return seed ? shuffled(cards, seed) : cards;
  }, [topic, prefs.onlyUnsure, seed, base]);

  const done = index >= queue.length;
  const card: DeckCard | undefined = queue[Math.min(index, queue.length - 1)];
  const inTopic = topic === ALL ? ALL_CARDS : ALL_CARDS.filter((c) => c.topicId === topic);
  const knownCount = inTopic.filter((c) => marks[c.id] === "know").length;
  const dontCount = inTopic.filter((c) => marks[c.id] === "dont").length;

  const counts = useMemo(() => {
    const out: Record<string, number> = {};
    for (const t of GG_PREP.topics) out[t.id] = t.cards.length;
    return out;
  }, []);

  /** 새로 한 바퀴 (필터를 바꾸거나 처음부터) */
  const restart = (patch?: { topic?: string; seed?: number; onlyUnsure?: boolean }) => {
    if (patch?.topic !== undefined) setTopic(patch.topic);
    if (patch?.seed !== undefined) setSeed(patch.seed);
    if (patch?.onlyUnsure !== undefined) setPrefs({ onlyUnsure: patch.onlyUnsure });
    setFrozen({ ...marks });
    setIndex(0);
    setRevealed(false);
  };

  const go = (delta: number) => {
    setRevealed(false);
    setIndex((i) => Math.max(0, Math.min(queue.length, i + delta)));
  };

  const markAndNext = (m: Mark) => {
    if (!card) return;
    if (!frozen) setFrozen({ ...marks });
    setMark(card.id, m);
    go(1);
  };

  /* ───────── 소리 ───────── */
  const stopSpeech = () => {
    if (typeof window !== "undefined") window.speechSynthesis?.cancel();
  };
  const speak = (text: string, onEnd: () => void) => {
    const synth = window.speechSynthesis;
    if (!synth || !voiceRef.current) return onEnd();
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.voice = voiceRef.current;
    u.lang = voiceRef.current.lang;
    u.rate = 1.05;
    u.onend = onEnd;
    u.onerror = onEnd;
    synth.speak(u);
  };

  const toggleSpeak = async (on: boolean) => {
    setPrefs({ speak: on });
    if (!on) {
      stopSpeech();
      return;
    }
    const v = pickKoreanVoice(await loadVoices());
    voiceRef.current = v;
    setVoiceNote(v ? null : "이 기기에 한국어 음성이 없어 소리 없이 넘겨요.");
  };

  const startAuto = async () => {
    if (prefs.speak && !voiceRef.current) {
      const v = pickKoreanVoice(await loadVoices());
      voiceRef.current = v;
      setVoiceNote(v ? null : "이 기기에 한국어 음성이 없어 소리 없이 넘겨요.");
    }
    if (done) restart();
    if (!frozen) setFrozen({ ...marks });
    setAuto(true);
  };

  const stopAuto = () => {
    setAuto(false);
    stopSpeech();
  };

  // 자동 넘김: 가린 채 기다림 → 공개(+읽기) → 다음
  useEffect(() => {
    if (!auto || !card) return;
    if (done) {
      const t = setTimeout(() => setAuto(false), 0);
      return () => clearTimeout(t);
    }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      if (cancelled) return;
      setRevealed(false);
      setIndex((i) => i + 1);
    };
    if (!revealed) {
      timer = setTimeout(() => setRevealed(true), prefs.intervalSec * 1000);
    } else if (prefs.speak && voiceRef.current) {
      speak(plainText(card.q), () => {
        if (!cancelled) timer = setTimeout(next, 1200);
      });
    } else {
      timer = setTimeout(next, Math.max(2, prefs.intervalSec * 0.6) * 1000);
    }
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // speak은 매번 새로 만들어지지만 동작이 같아서 의존 목록에서 뺌
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, revealed, index, card?.id, done, prefs.intervalSec, prefs.speak]);

  useEffect(() => () => stopSpeech(), []);
  useWakeLock(auto);

  // 큰 화면: 키보드로 (스페이스 공개, ←/→ 이동, 1 모른다, 2 안다)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest("input, select, textarea, [contenteditable=true]") || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === " " && !el.closest("button")) {
        e.preventDefault();
        setRevealed((r) => !r);
      } else if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
      else if (e.key === "1") markAndNext("dont");
      else if (e.key === "2") markAndNext("know");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <TopicSelect topics={GG_PREP.topics} value={topic} counts={counts} onChange={(t) => restart({ topic: t })} />
        <p className="text-sm text-slate-600" aria-live="polite">
          {inTopic.length}장 중 <b className="text-emerald-700">안다 {knownCount}</b> · <b className="text-rose-700">모른다 {dontCount}</b>
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <CheckboxInput label="모르는 것만" value={prefs.onlyUnsure} onChange={(v) => restart({ onlyUnsure: v })} />
        <Button
          label={seed ? "다시 섞기" : "섞기"}
          variant="ghost"
          size="sm"
          icon={<Shuffle className="size-4" aria-hidden />}
          onClick={() => restart({ seed: Math.floor(Math.random() * 1e9) + 1 })}
        />
        {seed !== 0 && <Button label="원래 순서" variant="ghost" size="sm" onClick={() => restart({ seed: 0 })} />}
      </div>

      {queue.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 px-5 py-10 text-center">
          <p className="font-medium">이 주제는 모두 &lsquo;안다&rsquo;로 골랐어요.</p>
          <p className="mt-1 text-sm text-slate-500">다시 보려면 &lsquo;모르는 것만&rsquo;을 끄거나 기록을 지우세요.</p>
          <Button
            label="이 주제 기록 지우기"
            variant="secondary"
            size="sm"
            className="mt-4"
            onClick={() => {
              clearMarks(inTopic.map((c) => c.id));
              restart();
            }}
          />
        </div>
      ) : done ? (
        <div className="rounded-2xl border border-slate-200 bg-white px-5 py-8 text-center shadow-sm">
          <p className="text-lg font-semibold">한 바퀴 다 봤어요</p>
          <p className="mt-1 text-sm text-slate-600">
            안다 {knownCount}장 · 모른다 {dontCount}장 · 아직 안 고름 {inTopic.length - knownCount - dontCount}장
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {!prefs.onlyUnsure && knownCount > 0 && (
              <Button label="모르는 것만 다시" variant="primary" onClick={() => restart({ onlyUnsure: true })} />
            )}
            <Button label="처음부터" icon={<RotateCcw className="size-4" aria-hidden />} onClick={() => restart()} />
          </div>
        </div>
      ) : (
        card && (
          <section aria-label="카드" aria-roledescription="암기 카드">
            <div className="mb-2 flex items-center justify-between gap-3 text-xs text-slate-500">
              <span className="truncate">{card.topicTitle}</span>
              <span className="shrink-0 tabular-nums">
                {index + 1} / {queue.length}
              </span>
            </div>
            <div className="h-1 overflow-hidden rounded-full bg-slate-100" aria-hidden>
              <div className="h-full rounded-full bg-indigo-500 transition-[width]" style={{ width: `${((index + 1) / queue.length) * 100}%` }} />
            </div>
            <button
              type="button"
              onClick={() => setRevealed((r) => !r)}
              aria-pressed={revealed}
              aria-label={revealed ? "핵심어 가리기" : "핵심어 보기"}
              className={clsx(
                "mt-3 block min-h-44 w-full rounded-2xl border bg-white px-5 py-6 text-left shadow-sm outline-none transition-colors focus-visible:ring-4 focus-visible:ring-indigo-500/30 sm:min-h-52 sm:px-7",
                revealed ? "border-indigo-200" : "border-slate-200",
                marks[card.id] === "know" && "ring-1 ring-emerald-300",
              )}
            >
              <span className="block text-lg leading-relaxed sm:text-xl" aria-live="polite">
                <Keyed text={card.q} hide={!revealed} />
              </span>
              {revealed && card.note && <span className="mt-4 block text-sm text-slate-600">{card.note}</span>}
              {!revealed && <span className="mt-4 block text-xs text-slate-400">눌러서 핵심어 보기</span>}
            </button>
            {revealed && <Source src={card.src} className="mt-2 px-1" />}
            {marks[card.id] && (
              <p className="mt-1 px-1 text-xs text-slate-500">
                지난번 기록: {marks[card.id] === "know" ? "안다" : "모른다"}
              </p>
            )}
          </section>
        )
      )}

      {/* 자동 넘김 설정 */}
      <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm font-medium text-slate-700">자동 넘김</p>
          <ToggleButtonGroup
            label="가린 채 보여 줄 시간"
            value={String(prefs.intervalSec)}
            onChange={(v) => v && setPrefs({ intervalSec: Number(v) })}
            className="rounded-lg bg-slate-100 p-0.5"
          >
            {INTERVAL_CHOICES.map((s) => (
              <ToggleButton key={s} value={String(s)} label={`${s}초`} />
            ))}
          </ToggleButtonGroup>
          <CheckboxInput label="소리로 읽기" value={prefs.speak} onChange={(v) => void toggleSpeak(v)} />
        </div>
        <p className="mt-2 text-xs text-slate-500">
          핵심어를 가린 채 {prefs.intervalSec}초 보여 준 뒤 정답을 보여 주고{prefs.speak ? " 소리로 읽은 뒤" : ""} 다음 카드로 넘어가요. 화면이 꺼지지 않아요.
        </p>
        {voiceNote && <p className="mt-1 text-xs text-amber-700">{voiceNote}</p>}
      </div>

      {queue.length > 0 && (
        // 휴대폰: 한 줄에 이전·자동·다음(아이콘) + 모른다·안다 — 카드가 막대에 덜 가리게
        <ActionBar label="카드 넘기기" className="justify-between gap-2 p-2.5 sm:gap-3 sm:p-4">
          {auto ? (
            <Button label="자동 넘김 멈추기" icon={<Pause className="size-4" aria-hidden />} onClick={stopAuto} className="w-full sm:w-auto" />
          ) : done ? (
            <Button label="처음부터" icon={<RotateCcw className="size-4" aria-hidden />} onClick={() => restart()} className="w-full sm:w-auto" />
          ) : (
            <>
              <div className="flex shrink-0 items-center">
                <Button label="이전 카드" isIconOnly variant="ghost" icon={<ArrowLeft className="size-4" aria-hidden />} onClick={() => go(-1)} isDisabled={index === 0} />
                <Button label="자동 넘김" isIconOnly={phone} variant="ghost" icon={<Play className="size-4" aria-hidden />} onClick={() => void startAuto()} />
                <Button label="다음 카드" isIconOnly variant="ghost" icon={<ArrowRight className="size-4" aria-hidden />} onClick={() => go(1)} />
              </div>
              <div className="flex min-w-0 flex-1 gap-2 sm:flex-none">
                {/* 휴대폰은 글자만(좁은 막대에서 '모른다'가 잘리지 않게) */}
                <Button label="모른다" icon={phone ? undefined : <X className="size-4" aria-hidden />} onClick={() => markAndNext("dont")} className="flex-1 sm:flex-none" />
                <Button
                  label="안다"
                  variant="primary"
                  icon={phone ? undefined : <Check className="size-4" aria-hidden />}
                  onClick={() => markAndNext("know")}
                  className="flex-1 sm:flex-none"
                />
              </div>
            </>
          )}
        </ActionBar>
      )}
    </div>
  );
}
