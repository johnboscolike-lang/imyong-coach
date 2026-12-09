import clsx from "clsx";

export type TimeTone = "calm" | "warn" | "urgent" | "over";

/** 남은 시간에 따른 색: 넉넉하면 남색 → 1분(또는 25%) 남으면 주황 → 30초(또는 10%) 남으면 빨강 */
export function timeTone(leftSec: number, totalSec: number): TimeTone {
  if (leftSec <= 0) return "over";
  if (leftSec <= Math.max(30, totalSec * 0.1)) return "urgent";
  if (leftSec <= Math.max(60, totalSec * 0.25)) return "warn";
  return "calm";
}

const STROKE: Record<TimeTone, string> = {
  calm: "stroke-indigo-500",
  warn: "stroke-amber-500",
  urgent: "stroke-rose-500",
  over: "stroke-rose-600",
};
export const TONE_TEXT: Record<TimeTone, string> = {
  calm: "text-slate-900",
  warn: "text-amber-700",
  urgent: "text-rose-600",
  over: "text-rose-600",
};

/**
 * 크고 차분한 시간 고리: 남은 몫(remaining 0~1)만큼 고리가 남고, 끝이 가까워지면 색이 바뀜(색 변화는 천천히).
 * 가운데 children(시간 글자)이 role=timer를 가짐. 고리 자체는 장식.
 */
export function TimerRing({
  remaining,
  tone,
  size = 220,
  stroke = 12,
  track = "stroke-slate-100",
  children,
  className,
}: {
  remaining: number;
  tone: TimeTone;
  size?: number;
  stroke?: number;
  track?: string;
  children?: React.ReactNode;
  className?: string;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const f = Math.min(1, Math.max(0, remaining));
  return (
    <div className={clsx("relative grid shrink-0 place-items-center", className)} style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className={track} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - f)}
          className={clsx(STROKE[tone], "transition-[stroke-dashoffset,stroke] duration-500 ease-linear")}
        />
      </svg>
      <div className="relative text-center">{children}</div>
    </div>
  );
}
