// 실연 준비(경기 중등특수): 자료 형식 · 핵심어 중괄호 · 카드 id · 문제 글 · 경기형 시간(설계 + 실연) · 지시문
import assert from "node:assert/strict";
import { test } from "node:test";
import { importApp } from "../e2e/lib/load-ts.mjs";

const prep = await importApp("src/lib/prep/index.ts");
const exam = await importApp("src/lib/exam.ts");
const tl = await importApp("src/lib/timeLimits.ts");
const prompt = await importApp("src/lib/gemini/server/prompt.ts");
const { GG_PREP } = prep;

test("자료: 주제마다 카드와 이해가 있고, 근거가 빠진 항목이 없음", () => {
  assert.ok(GG_PREP.topics.length >= 10);
  const ids = new Set();
  for (const t of GG_PREP.topics) {
    assert.ok(!ids.has(t.id), `주제 id 겹침: ${t.id}`);
    ids.add(t.id);
    assert.ok(t.cards.length > 0 && t.understand.length > 0, t.id);
    for (const c of [...t.cards, ...t.understand]) assert.ok(c.src?.trim(), `${t.id}: 근거 없음 ${c.q}`);
  }
  for (const s of [...GG_PREP.designFrame, ...GG_PREP.flow, ...GG_PREP.problems]) assert.ok(s.src?.trim());
  assert.ok(GG_PREP.problems.every((p) => p.origin === "recalled" || p.origin === "made"));
});

test("카드: 중괄호 짝이 맞고, 카드마다 가릴 핵심어가 하나 이상", () => {
  for (const t of GG_PREP.topics) {
    for (const c of t.cards) {
      const opens = (c.q.match(/\{/g) ?? []).length;
      assert.equal(opens, (c.q.match(/\}/g) ?? []).length, c.q);
      assert.ok(prep.splitKeys(c.q).some((p) => p.key), `가릴 말 없음: ${c.q}`);
    }
    for (const u of t.understand) assert.equal((u.a.match(/\{/g) ?? []).length, (u.a.match(/\}/g) ?? []).length, u.a);
  }
});

test("카드: 의미 없는 숫자만 가리는 카드는 없음", () => {
  for (const t of GG_PREP.topics)
    for (const c of t.cards)
      for (const p of prep.splitKeys(c.q).filter((x) => x.key)) assert.ok(!/^[\d.,~\s%분초점]+$/.test(p.text), `숫자만 외우는 칸: ${c.q}`);
});

test("splitKeys · plainText", () => {
  assert.deepEqual(prep.splitKeys("가 {나} 다 {라}"), [
    { text: "가 ", key: false },
    { text: "나", key: true },
    { text: " 다 ", key: false },
    { text: "라", key: true },
  ]);
  assert.deepEqual(prep.splitKeys("짝 없는 { 괄호"), [{ text: "짝 없는 { 괄호", key: false }]);
  assert.equal(prep.plainText("{수업 목표} → {평가}"), "수업 목표 → 평가");
});

test("카드 id: 같은 글이면 같고, 글이 바뀌면 다름 · 전체에서 겹치지 않음", () => {
  assert.equal(prep.cardId("a", "x {y}"), prep.cardId("a", "x {y}"));
  assert.notEqual(prep.cardId("a", "x {y}"), prep.cardId("a", "x {z}"));
  const deck = prep.deckOf(GG_PREP.topics);
  assert.equal(new Set(deck.map((c) => c.id)).size, deck.length);
});

test("연습 문항 → 문제 글: 조건 번호와 경기형 진행 안내", () => {
  const p = GG_PREP.problems[0];
  const text = prep.problemText(p);
  assert.ok(text.includes(p.title) && text.includes("[조건]") && text.includes(`1. ${p.conditions[0]}`));
  assert.ok(text.includes("수업설계역량 5분") && text.includes("수업실연 15분"));
});

test("경기형 시간: 녹화 제한 = 설계 + 실연, 단계 전환", () => {
  assert.ok(exam.isGgTimes(exam.GG_DEMO_TIMES));
  assert.equal(exam.recordLimitSec("demo", exam.GG_DEMO_TIMES).sec, 20 * 60);
  assert.deepEqual(exam.demoStage(10, exam.GG_DEMO_TIMES), { stage: "design", left: 290 });
  assert.deepEqual(exam.demoStage(300, exam.GG_DEMO_TIMES), { stage: "lesson", left: 900 });
  assert.deepEqual(exam.demoStage(30, { designMin: null, lessonMin: 15 }), { stage: "lesson", left: 870 });
  assert.deepEqual(exam.examTimeLimits("demo", exam.GG_DEMO_TIMES), { lessonMin: 15, designMin: 5 });
  assert.equal(tl.demoTotalSec({ ...tl.EMPTY_TIME_LIMITS, lessonMin: 15, designMin: 5 }), 1200);
});

test("지시문: 설계 시간이 있으면 설계 답변과 실연을 나눠 보라고 알림, 없으면 예전 그대로", () => {
  const base = { mode: "demo", promptText: "조건", durationSec: 1180 };
  const gg = prompt.buildUserPrompt({ ...base, timeLimits: { ...tl.EMPTY_TIME_LIMITS, lessonMin: 15, designMin: 5 } });
  assert.match(gg, /수업설계역량/);
  assert.match(gg, /수업실연 제한 시간: 15분/);
  const plain = prompt.buildUserPrompt({ ...base, timeLimits: { ...tl.EMPTY_TIME_LIMITS, lessonMin: 15 } });
  assert.doesNotMatch(plain, /수업설계역량/);
  assert.match(plain, /수업실연 제한 시간: 15분/);
  assert.match(prompt.buildSystemInstruction("demo"), /유·초·중등/);
});
