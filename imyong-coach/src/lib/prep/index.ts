import raw from "./gyeonggiSped.json";
import type { PrepCard, PrepContent, PrepProblem, PrepTopic } from "./types";

export type * from "./types";

/** 경기 중등특수 수업실연 준비 자료 (공고·강의자료·수험서 요약 + 직접 만든 연습 문항) */
export const GG_PREP: PrepContent = raw as PrepContent;

export interface Part {
  text: string;
  /** 카드: 가려 두는 핵심어 · 이해: 강조 */
  key: boolean;
}

/** "{가린 말}이 있는 글" → 조각들. 짝이 맞지 않는 중괄호는 글자 그대로 둠 */
export function splitKeys(text: string): Part[] {
  const parts: Part[] = [];
  const re = /\{([^{}]+)\}/g;
  let last = 0;
  for (const m of text.matchAll(re)) {
    const at = m.index ?? 0;
    if (at > last) parts.push({ text: text.slice(last, at), key: false });
    parts.push({ text: m[1], key: true });
    last = at + m[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last), key: false });
  return parts;
}

/** 중괄호를 뺀 읽기용 글 (소리 내어 읽기·검색) */
export const plainText = (text: string) => text.replace(/[{}]/g, "");

/** 카드 글이 바뀌면 새 카드로 보도록 글에서 만든 짧은 id (기록은 이 id로 저장) */
export function cardId(topicId: string, q: string): string {
  let h = 2166136261;
  for (const ch of `${topicId}\u0000${q}`) {
    h ^= ch.codePointAt(0) ?? 0;
    h = Math.imul(h, 16777619);
  }
  return `${topicId}:${(h >>> 0).toString(36)}`;
}

export interface DeckCard extends PrepCard {
  id: string;
  topicId: string;
  topicTitle: string;
}

export function deckOf(topics: PrepTopic[]): DeckCard[] {
  return topics.flatMap((t) => t.cards.map((c) => ({ ...c, id: cardId(t.id, c.q), topicId: t.id, topicTitle: t.title })));
}

export const ORIGIN_LABEL: Record<PrepProblem["origin"], string> = {
  recalled: "복기",
  made: "연습용",
};

/** 연습 문항 → 분석·실전 모드에 넣을 문제 글 */
export function problemText(p: PrepProblem): string {
  const lines = [
    `[경기 중등특수 수업실연 연습] ${p.title}`,
    `교과: ${p.subject}`,
    `단원: ${p.unit}`,
    `성취기준: ${p.standard}`,
    "",
    "[학생 특성]",
    ...p.students.map((s) => `- ${s}`),
    "",
    "[조건]",
    ...p.conditions.map((c, i) => `${i + 1}. ${c}`),
    "",
    "[진행] 구상 20분 → 수업설계역량 5분(답변석에 앉아서 설계 설명) → 수업실연 15분(칠판 앞, 수업도구 없이 판서만)",
  ];
  return lines.join("\n");
}
