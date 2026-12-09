// 연습 달력: 날짜별 횟수 · 연속 연습일 · 달 칸
import assert from "node:assert/strict";
import { test } from "node:test";
import { importApp } from "../e2e/lib/load-ts.mjs";

const { countByDay, currentStreak, longestStreak, monthGrid, dayKey } = await importApp("src/lib/history/calendar.ts");
const at = (m, d, h = 12) => new Date(2026, m, d, h);

test("날짜별 횟수: 같은 날 두 번이면 2", () => {
  const c = countByDay([at(11, 8, 9), at(11, 8, 21), at(11, 9)]);
  assert.equal(c.get("2026-12-08"), 2);
  assert.equal(c.get("2026-12-09"), 1);
});

test("연속 연습일: 오늘까지 / 오늘 아직이면 어제까지 / 끊기면 0", () => {
  const c = countByDay([at(11, 7), at(11, 8), at(11, 9)]);
  assert.equal(currentStreak(c, at(11, 9)), 3);
  assert.equal(currentStreak(c, at(11, 10)), 3, "오늘 아직 안 했으면 어제까지");
  assert.equal(currentStreak(c, at(11, 11)), 0, "이틀 쉬면 끊김");
  assert.equal(currentStreak(countByDay([at(0, 1)]), at(0, 1)), 1);
});

test("가장 긴 연속: 달이 바뀌어도 이어짐", () => {
  const c = countByDay([at(10, 29), at(10, 30), at(11, 1), at(11, 2), at(11, 5)]);
  assert.equal(longestStreak(c), 4);
  assert.equal(longestStreak(new Map()), 0);
});

test("달 칸: 월요일 시작, 7칸씩, 모든 날 포함", () => {
  const weeks = monthGrid(2026, 11); // 2026-12-01은 화요일
  assert.ok(weeks.every((w) => w.length === 7));
  assert.equal(weeks[0][0], null);
  assert.equal(dayKey(weeks[0][1]), "2026-12-01");
  assert.equal(weeks.flat().filter(Boolean).length, 31);
});
