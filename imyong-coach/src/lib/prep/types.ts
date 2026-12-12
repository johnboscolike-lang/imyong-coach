/**
 * 실연 준비(경기 중등특수) 자료 형식. 내용은 gyeonggiSped.json.
 * 카드 글의 {중괄호}는 가려 두고 떠올릴 핵심어, 이해 답의 {중괄호}는 강조할 말.
 */
export interface PrepFact {
  label: string;
  value: string;
}

export interface PrepCriterion {
  label: string;
  desc: string;
}

export interface PrepFormat {
  region: string;
  year: number;
  items: PrepFact[];
  criteria: PrepCriterion[];
  notes: string[];
  src: string[];
}

/** 수업설계역량 5분 말하기 틀의 한 단계 */
export interface DesignStep {
  step: string;
  say: string;
  keys: string[];
  src: string;
}

/** 수업실연 15분 흐름의 한 장면 */
export interface FlowStep {
  phase: string;
  label: string;
  say: string;
  checks: string[];
  src: string;
}

export interface PrepCard {
  q: string;
  note?: string;
  src: string;
}

export interface PrepUnderstand {
  q: string;
  a: string;
  src: string;
}

export interface PrepTopic {
  id: string;
  title: string;
  gist: string;
  cards: PrepCard[];
  understand: PrepUnderstand[];
}

export interface PrepProblem {
  id: string;
  title: string;
  subject: string;
  unit: string;
  standard: string;
  students: string[];
  conditions: string[];
  hints: string[];
  /** recalled: 수험생 복기(요약) · made: 직접 만든 연습 문항 */
  origin: "recalled" | "made";
  src: string;
}

export interface PrepContent {
  format: PrepFormat;
  designFrame: DesignStep[];
  flow: FlowStep[];
  topics: PrepTopic[];
  problems: PrepProblem[];
}
