/**
 * 연습 달력: 날짜별 연습 횟수 · 연속 연습일 (로컬 날짜 기준, AI 비용 없음)
 * 날짜 키는 "YYYY-MM-DD" (이 컴퓨터의 시간대)
 */

export const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** 날짜 키 → 그날 연습 횟수 */
export function countByDay(dates: Iterable<string | Date>): Map<string, number> {
  const m = new Map<string, number>();
  for (const d of dates) {
    const k = dayKey(typeof d === "string" ? new Date(d) : d);
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return m;
}

const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** 오늘까지 이어진 연속 연습일. 오늘 아직 안 했으면 어제까지 이어진 날 수 (오늘 연습 전에도 끊겨 보이지 않게) */
export function currentStreak(counts: Map<string, number>, today: Date): number {
  let d = counts.has(dayKey(today)) ? today : addDays(today, -1);
  let n = 0;
  while (counts.has(dayKey(d))) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

/** 가장 길게 이어진 연속 연습일 */
export function longestStreak(counts: Map<string, number>): number {
  const days = [...counts.keys()].sort();
  let best = 0;
  let run = 0;
  let prev: Date | null = null;
  for (const k of days) {
    const [y, m, dd] = k.split("-").map(Number);
    const d = new Date(y, m - 1, dd);
    run = prev && dayKey(addDays(prev, 1)) === k ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  return best;
}

/** 달력 한 달: 월요일 시작 주 단위 칸 (앞뒤 빈칸은 null) */
export function monthGrid(year: number, month: number): (Date | null)[][] {
  const first = new Date(year, month, 1);
  const lead = (first.getDay() + 6) % 7; // 월=0 … 일=6
  const days = new Date(year, month + 1, 0).getDate();
  const cells: (Date | null)[] = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => new Date(year, month, i + 1))];
  while (cells.length % 7) cells.push(null);
  const weeks: (Date | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** 칸 진하기 0~3 (0회 · 1회 · 2회 · 3회 이상) */
export const level = (count: number) => Math.min(3, count);
