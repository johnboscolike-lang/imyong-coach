import { useSessionStore } from "@/lib/store";

/**
 * 처음 쓰는 사람이 바로 연습할 수 있는 샘플 문항 (이 앱에서 만든 연습용 — 기출 아님).
 * 추천: 심층면접 · 평가원 10분형 시간(구상형 4분 · 즉답형 2문항 합계 5분).
 */
export const SAMPLE_INTERVIEW = `구상형 1. 통합학급 담임교사가 학생 A의 반복되는 문제행동을 이유로 통합 수업 참여를 꺼리고 있다. 특수교사로서 담임교사와 협력하여 학생 A의 통합교육을 지원할 방안 2가지를 말하시오.

즉답형 1. 학생 A의 보호자가 "특수학급에 가면 친구들과 멀어질 것 같다"며 특수학급 입급을 거부한다. 보호자와 어떻게 상담하겠는가?

즉답형 2. 교사로서 가장 중요하다고 생각하는 역량 한 가지와, 그 역량을 기르기 위한 첫해 계획을 말하시오.`;

/** 샘플 문항을 입력 화면에 채움 (모드·문항·시간 조건) */
export function loadSampleQuestion() {
  const s = useSessionStore.getState();
  s.setMode("interview");
  s.setPromptText(SAMPLE_INTERVIEW);
  s.setTimeLimits({ preparedMin: 4, instantMin: 5, note: "샘플: 평가원 10분형" });
}

let preferInput = false;
/** 실전 모드가 '입력 화면의 문제'를 먼저 고르게 (꼬리 질문 연습에서 한 번만) */
export function takePreferInput(): boolean {
  const v = preferInput;
  preferInput = false;
  return v;
}

/** 꼬리 질문 하나로 즉답형 연습 문항 만들기 (실전 모드에서 소리로 읽어 줌) */
export function loadTailQuestion(question: string, base?: string) {
  preferInput = true;
  const s = useSessionStore.getState();
  s.setMode("interview");
  s.setPromptText(`${base ? `(앞 문항: ${base})\n\n` : ""}즉답형 1. ${question}`);
  s.setTimeLimits({ preparedMin: null, instantMin: 2, note: "꼬리 질문 즉답 연습: 구상 없이 바로 2분" });
}
