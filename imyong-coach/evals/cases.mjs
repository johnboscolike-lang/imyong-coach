// 피드백 평가셋: 샘플 리포트(좋은 예)와 일부러 망친 리포트 → 품질 점검이 내야 할 결과
// 새 실패 유형을 발견하면 여기에 사례를 하나 추가하세요. (npm run eval · npm test에서 함께 실행)

/** report를 바꾸는 함수와 기대 결과 { codes: 반드시 나와야 할 코드, clean: 문제가 하나도 없어야 함 } */
export const CASES = [
  { name: "수업실연 샘플은 깨끗함", mode: "demo", mutate: () => {}, expect: { clean: true } },
  { name: "심층면접 샘플은 깨끗함", mode: "interview", mutate: () => {}, expect: { clean: true } },
  {
    name: "발화 기록에 없는 인용(지어낸 말)",
    mode: "demo",
    mutate: (r) => {
      r.segments[0].quote = "여러분 오늘은 우주 탐험을 떠나 볼 거예요";
    },
    expect: { codes: ["quote_not_in_transcript"] },
  },
  {
    name: "반드시 보완(critical) 장면인데 관련 기준 점수가 높음",
    mode: "demo",
    mutate: (r) => {
      const s = r.segments.find((x) => x.criterion);
      s.sentiment = "critical";
      const [a, c] = s.criterion.split(".");
      r.scores[a][c].score = 4;
    },
    expect: { codes: ["critical_but_high_score"] },
  },
  {
    name: "잘한 점(strength) 장면인데 관련 기준 점수가 낮음",
    mode: "interview",
    mutate: (r) => {
      const s = r.segments.find((x) => x.criterion && x.sentiment === "strength");
      const [a, c] = s.criterion.split(".");
      r.scores[a][c].score = 2;
    },
    expect: { codes: ["strength_but_low_score"] },
  },
  {
    name: "막연한 채점 근거",
    mode: "interview",
    mutate: (r) => {
      r.scores.delivery.voice = { score: 4, at: "", evidence: "전반적으로 좋습니다." };
    },
    expect: { codes: ["vague_evidence"] },
  },
  {
    name: "근거가 '확인되지 않음'이면 막연한 근거가 아님",
    mode: "interview",
    mutate: (r) => {
      r.scores.delivery.voice = { score: 1, at: "", evidence: "영상에서 확인되지 않음 — 목소리가 들리지 않습니다." };
    },
    expect: { clean: true },
  },
  {
    name: "영상 길이를 넘는 타임스탬프",
    mode: "demo",
    durationSec: 300,
    mutate: () => {},
    expect: { codes: ["timestamp_out_of_range"] },
  },
  {
    name: "잘한 점만 있는 구간 피드백",
    mode: "demo",
    mutate: (r) => {
      for (const s of r.segments) s.sentiment = "strength";
      // 일관성 규칙(점수 ≥3)과 섞이지 않게 관련 기준을 비움
      for (const s of r.segments) s.criterion = "";
    },
    expect: { codes: ["unbalanced_segments"] },
  },
  {
    name: "꼬리 질문이 빠진 문항",
    mode: "interview",
    mutate: (r) => {
      r.questions[1].tailQuestions = [];
    },
    expect: { codes: ["missing_tail_questions"] },
  },
  {
    name: "두괄식 판정 첫 문장이 비었거나 발화 기록에 없음",
    mode: "interview",
    mutate: (r) => {
      r.questions[0].opening.quote = "";
      r.questions[2].opening.quote = "저는 행동지원 전문가가 되고 싶습니다";
    },
    expect: { codes: ["missing_opening", "opening_not_in_transcript"] },
  },
  {
    name: "예전 기록(두괄식·꼬리 질문 필드 없음)은 탓하지 않음",
    mode: "interview",
    mutate: (r) => {
      for (const q of r.questions) {
        delete q.opening;
        delete q.tailQuestions;
      }
    },
    expect: { clean: true },
  },
];
