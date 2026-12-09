import type { ChecklistGroup, ChecklistItem, Rubric } from "@/lib/rubrics/types";

export type { ChecklistGroup, ChecklistItem };

/**
 * 심층면접 채점표 (두 교재 기준 융합)
 *  - 뼈대: 『끈기 임용 2차 초등특수 심층면접』 채점 기준표 — 공고문 5개 영역 + 태도·전달력, 문항별 평가, 자기점검표
 *  - 보강: 『2025 유·초등 특수교사 임용시험의 모든 것』
 *      · 심층면접 평가영역 — 인지적(문제해결: 이해력·분석력·판단력 / 의사소통: 간결성·적절성·논리성),
 *        정의적(교직태도·교직관: 사명감·인권 존중·발달 이해 / 인성적 자질: 열의·자신감·안정감, 도덕성·책임감·성실성)
 *      · 심층면접 스터디 피드백 양식 — 목소리(크기·속도·정확성)·논리성·자세 상/중/하 → STUDY_FORM_ROWS
 *      · 평가실에서의 10분 — 이름 말하지 않기, 문항 시작·끝 알리기, 구상형 4분·즉답형 2분 30초씩
 *  - 기존 영역·세부 기준 id는 그대로 두어 이전 기록과 점수 추이가 이어집니다. (새 기준은 이전 기록에서 '미채점')
 */
export const INTERVIEW_RUBRIC: Rubric = {
  mode: "interview",
  title: "심층면접 채점표",
  source:
    "시·도교육청 시행계획 공고의 교직적성 심층면접 평가 요소(교사로서의 적성·교직관·인격 및 소양 — 예: 경기도교육청 2026학년도 유·초·특수 공고) + 끈기 임용 2차 초등특수 심층면접 채점 기준표·자기점검표 + 『2025 유·초등 특수교사 임용시험의 모든 것』 심층면접 평가영역·스터디 피드백 양식·평가실에서의 10분 (요약·재구성)",
  areas: [
    {
      id: "aptitude",
      label: "교직 적성",
      description: "교직에 대한 총체적 적응 능력 (인지적 영역: 문제해결 능력)",
      criteria: [
        {
          id: "problemSolving",
          label: "문제해결 능력",
          description:
            "교직 관련 문제·상황을 정확히 이해하고(이해력) 원인을 분석해(분석력) 타당하게 판단하며(판단력), 교사의 역할·책무성과 예방 노력, 창의적 대안까지 제시하는가",
        },
        {
          id: "adaptability",
          label: "교직 적응 능력",
          description: "잠재력·응용력·책임감 등 교직에 적응하고 성장할 수 있는 역량이 답변 전반에서 드러나는가",
        },
      ],
    },
    {
      id: "philosophy",
      label: "교직관",
      description: "확고한 교직관과 교직에 임하는 의지 (정의적 영역: 교직태도 및 교직관)",
      criteria: [
        {
          id: "conviction",
          label: "확고한 교직관",
          description: "교직에 대한 자신만의 확고한 관점과 교사상이 뚜렷한가",
        },
        {
          id: "aspiration",
          label: "의지와 포부",
          description: "교과지도와 생활지도에 대한 준비 상태를 보여 주며, 어떤 태도로 교직에 임할지 구체적인 의지와 포부를 드러내는가",
        },
        {
          id: "calling",
          label: "열정과 소명 의식",
          description: "교직에 대한 관심·자긍심·사명감과 열정이 진정성 있게 드러나는가",
        },
        {
          id: "learnerRespect",
          label: "학습자 존중 · 발달 이해",
          description: "학습자의 인권을 존중하고 배려하는 태도와, 인지·정서·신체 발달 과정에 대한 이해가 답변에 드러나는가",
        },
      ],
    },
    {
      id: "character",
      label: "인격 및 소양",
      description: "교사로서 적절한 성품과 올바른 지식 (정의적 영역: 인성적 자질)",
      criteria: [
        {
          id: "disposition",
          label: "교사다운 성품 · 정서적 안정",
          description: "열의, 자신감, 정서적 안정감, 적극성 등 교사로서 적절한 성품이 일관되게 드러나는가",
        },
        {
          id: "integrity",
          label: "도덕성 · 책임감 · 성실성",
          description: "합리적·도덕적 사고와 판단, 책임감·성실성·사회성(협조성)이 답변 내용에서 드러나는가",
        },
        {
          id: "knowledge",
          label: "학문 · 지식의 정확성",
          description: "답변에 쓰인 개념·용어·법령 등 지식이 올바른가",
        },
      ],
    },
    {
      id: "communication",
      label: "의사소통 능력",
      description: "간결하고 적절하며 논리적인 표현과 상호작용에 대한 이해 (인지적 영역: 의사소통 능력)",
      criteria: [
        {
          id: "concise",
          label: "간결성 · 요약성",
          description: "질문의 요지를 짚어 핵심부터 간결하게 요약해 답하는가 (두괄식, 불필요한 반복 없음)",
        },
        {
          id: "appropriateness",
          label: "내용 · 표현의 적절성",
          description: "합당한 이유·근거·예를 들고, 현장 용어와 표현을 상황에 맞게 쓰며 현장의 입장에 공감하는가",
        },
        {
          id: "reasoning",
          label: "논리성",
          description: "답변 구성이 논리적이고(주장–근거–실천 방안) 앞뒤가 일관되게 핵심을 전달하는가",
        },
        {
          id: "collaboration",
          label: "상호작용 이해",
          description: "상호작용의 중요성과 긍정적 결과를 이해하는가 (협동성, 포용력, 문제 상황 대처)",
        },
      ],
    },
    {
      id: "instruction",
      label: "학습지도 능력",
      description: "특수교육 학습지도의 적절성과 전문성",
      criteria: [
        {
          id: "expertise",
          label: "특수교육 학습지도 전문성",
          description: "교과 전문성, 개별화·맞춤형 지도, 중도중복장애 학생 지도 방안이 적절하고 전문적인가",
        },
      ],
    },
    {
      id: "delivery",
      label: "태도 · 전달력",
      description: "자기점검표·스터디 피드백 양식의 목소리·자세·답변 항목을 점수화",
      criteria: [
        {
          id: "presence",
          label: "자세 · 시선 · 표정",
          description: "바른 자세로 자신감 있게 응하고, 여러 평가위원에게 시선을 고르게 나누며 가벼운 미소를 유지하는가",
        },
        {
          id: "voice",
          label: "목소리 크기",
          description: "지나치게 크거나 작지 않은 적절한 크기로 자신감 있게 말하는가",
        },
        {
          id: "speed",
          label: "말 속도",
          description: "적절한 속도로 말해 전달력이 좋은가 (지나치게 빠르거나 느리지 않음)",
        },
        {
          id: "articulation",
          label: "발음 정확성",
          description: "목소리가 명료하고 발음이 정확해 의사 표현이 분명한가",
        },
        {
          id: "structure",
          label: "답변 구조화",
          description: "문항 번호와 첫째·둘째·(근거)로 나누어 말하고 핵심 키워드에 강세를 두며 '이상입니다'로 마무리하는가",
        },
        {
          id: "timing",
          label: "시간 관리",
          description:
            "문항별 시간을 알맞게 배분하고(평가원 10분형 기준 구상형 약 4분, 즉답형 각 약 2분 30초, 9분 안팎에 마무리), 즉답형에서도 침착하게 답변하는가",
        },
      ],
    },
  ],
};

/* ───────────── 문항별 평가 ───────────── */

export const QUESTION_FORMAT_IDS = ["prepared", "instant"] as const;
export type QuestionFormatId = (typeof QUESTION_FORMAT_IDS)[number];
export const QUESTION_FORMAT_LABEL: Record<QuestionFormatId, string> = {
  prepared: "구상형",
  instant: "즉답형",
};

/** 문제 개념별 채점 항목 (문항마다 1~5점) */
export const CONCEPT_CRITERION_IDS = ["understanding", "analysis", "solution", "commitment"] as const;
export type ConceptCriterionId = (typeof CONCEPT_CRITERION_IDS)[number];
export const CONCEPT_CRITERIA: Record<ConceptCriterionId, { label: string; description: string }> = {
  understanding: { label: "개념 이해", description: "핵심 개념의 정의·필요성·배경을 바르게 이해하고 있는가" },
  analysis: { label: "문제 분석", description: "제시된 상황의 문제점을 적절히 분석하는가" },
  solution: { label: "해결 방안", description: "해결 방안이 구체적이고 실현 가능한가" },
  commitment: { label: "의지 · 역량", description: "개선 의지와 실천 역량을 드러내는가" },
};

/** 문제 유형별 채점 기준 (type 1~10) */
export const QUESTION_TYPE_IDS = [
  "philosophy",
  "inclusion",
  "behaviorSupport",
  "conflict",
  "counseling",
  "competency",
  "idea",
  "dilemma",
  "issue",
  "policy",
] as const;
export type QuestionTypeId = (typeof QUESTION_TYPE_IDS)[number];

export const QUESTION_TYPES: Record<QuestionTypeId, { no: number; label: string; focus: string[] }> = {
  philosophy: {
    no: 1,
    label: "교직관·교사상",
    focus: ["자신만의 뚜렷한 교직관", "교사상에 다가가기 위한 실천 의지", "강점 활용·약점 보완 의지"],
  },
  inclusion: {
    no: 2,
    label: "통합교육",
    focus: ["현장 문제의 적절한 분석", "통합교육의 가치·필요성 이해", "구체적·협력적 실천 방안"],
  },
  behaviorSupport: {
    no: 3,
    label: "행동지원",
    focus: ["긍정적 행동지원의 개념·필요성 이해", "주체별 협력적·체계적 중재", "중재 근거의 타당성"],
  },
  conflict: {
    no: 4,
    label: "문제·갈등 상황 대처",
    focus: ["문제 상황의 분석적 판단", "구체적·실현 가능한 해결 방안", "방안 제시 이유의 타당성"],
  },
  counseling: {
    no: 5,
    label: "상담",
    focus: ["학부모·동료 교사의 입장 공감", "적절한 상담 기법", "부드러운 어조와 겸손한 자세"],
  },
  competency: {
    no: 6,
    label: "역량·자질",
    focus: ["필요한 역량의 적절한 파악", "맥락에 맞는 근거", "역량을 기르기 위한 구체적 실천"],
  },
  idea: {
    no: 7,
    label: "교육적 아이디어",
    focus: ["개념에 대한 교육적 상상력", "참신하고 실현 가능한 아이디어"],
  },
  dilemma: {
    no: 8,
    label: "딜레마성 문제",
    focus: ["선택한 상황에 대한 이해", "선택 이유의 타당성", "양면적 사고"],
  },
  issue: {
    no: 9,
    label: "사회적·교육적 이슈",
    focus: ["이슈에 대한 지속적이고 깊은 관심", "견해와 소양의 적절성"],
  },
  policy: {
    no: 10,
    label: "장특법·교육정책",
    focus: ["정책의 배경·필요성·사례 이해", "현장 실천 계획과 실행 의지"],
  },
};

/* ───────────── 자기점검표 ───────────── */
export const INTERVIEW_CHECKLIST: ChecklistGroup[] = [
  {
    id: "entry",
    label: "평가실 입실",
    items: [
      { id: "knock", label: "노크 후 입실, 평가위원과 눈이 마주치면 가볍게 목례" },
      { id: "door", label: "등을 보이지 않고 문 닫기" },
      { id: "eyeContact", label: "평가위원과 눈 맞추고 미소 짓기" },
      { id: "bow", label: "공손한 자세로 인사 (속으로 1·2·3 센 뒤 고개 들기)" },
      { id: "number", label: "인사 후 관리번호 말하기" },
      { id: "noName", label: "자신의 이름 등 신분을 말하지 않기 (관리번호만)" },
      { id: "seat", label: "의자 소리가 나지 않게 착석" },
    ],
  },
  {
    id: "attitude",
    label: "태도",
    items: [
      { id: "posture", label: "허리와 어깨 펴기" },
      { id: "smile", label: "가벼운 미소와 자신감 있는 태도" },
      { id: "gaze", label: "여러 평가위원에게 골고루 시선 분배" },
      { id: "volume", label: "자신감 있는 목소리로 크게" },
      { id: "speed", label: "적절한 속도 유지" },
      { id: "pronunciation", label: "정확한 발음" },
    ],
  },
  {
    id: "answering",
    label: "답변 시",
    items: [
      { id: "clock", label: "시간 분배를 위해 시계 확인" },
      { id: "announce", label: "'구상형 문항 답변드리겠습니다'처럼 문항 시작 알리기" },
      { id: "structure", label: "문항 번호와 첫째·둘째·(근거)로 나누어 답변" },
      { id: "emphasis", label: "강조할 문장·키워드에 강세" },
      { id: "colloquial", label: "지나친 구어체 표현 자제" },
      { id: "calm", label: "아는 문제가 나와도 흥분하지 않기" },
      { id: "fidget", label: "초조한 행동 자제 (손톱 물어뜯기, 다리 떨기 등)" },
      { id: "closing", label: "'이상입니다.'로 답변 마무리" },
    ],
  },
  {
    id: "exit",
    label: "퇴실",
    items: [
      { id: "endBow", label: "'면접 답변 마치겠습니다. 이상입니다.' 후 가벼운 목례" },
      { id: "chair", label: "의자를 끌지 않고 조심히 일어나기" },
      { id: "standBow", label: "일어나서 인사 (속으로 1·2·3)" },
      { id: "proctor", label: "구상지를 받는 감독관께도 감사 인사" },
      { id: "doorClose", label: "문을 조심히, 조용히 닫기" },
    ],
  },
];

export const CHECKLIST_ITEM_IDS = INTERVIEW_CHECKLIST.flatMap((g) => g.items.map((i) => i.id));

/* ───────────── 평가영역 관점 (인지적·정의적) ───────────── */

/** [영역 id, 세부 기준 id] */
export type CriterionRef = readonly [string, string];

/** 교재의 심층면접 평가영역으로 세부 기준을 묶어 본 것 (점수 계산 방식은 그대로, 보기만 다름) */
export const INTERVIEW_DOMAINS: {
  id: string;
  label: string;
  parts: { label: string; description: string; refs: CriterionRef[] }[];
}[] = [
  {
    id: "cognitive",
    label: "인지적 영역",
    parts: [
      {
        label: "문제해결 능력",
        description: "이해력 · 분석력 · 판단력",
        refs: [
          ["aptitude", "problemSolving"],
          ["aptitude", "adaptability"],
          ["instruction", "expertise"],
          ["character", "knowledge"],
        ],
      },
      {
        label: "의사소통 능력",
        description: "간결성 · 적절성 · 논리성",
        refs: [
          ["communication", "concise"],
          ["communication", "appropriateness"],
          ["communication", "reasoning"],
          ["communication", "collaboration"],
        ],
      },
    ],
  },
  {
    id: "affective",
    label: "정의적 영역",
    parts: [
      {
        label: "교직태도 및 교직관",
        description: "사명감 · 인권 존중 · 발달 이해",
        refs: [
          ["philosophy", "conviction"],
          ["philosophy", "aspiration"],
          ["philosophy", "calling"],
          ["philosophy", "learnerRespect"],
        ],
      },
      {
        label: "인성적 자질",
        description: "열의 · 자신감 · 도덕성 · 책임감",
        refs: [
          ["character", "disposition"],
          ["character", "integrity"],
        ],
      },
    ],
  },
];

/* ───────────── 스터디 피드백 양식 (상·중·하) ───────────── */

export const STUDY_FORM_ROWS: { group?: string; label: string; ref: CriterionRef; high: string; low: string }[] = [
  { group: "목소리", label: "크기", ref: ["delivery", "voice"], high: "적절한 크기", low: "지나치게 크거나 작음" },
  {
    group: "목소리",
    label: "속도",
    ref: ["delivery", "speed"],
    high: "적절한 속도로 표현하여 전달력이 좋음",
    low: "속도가 지나치게 빠르거나 느림",
  },
  {
    group: "목소리",
    label: "정확성",
    ref: ["delivery", "articulation"],
    high: "목소리가 명료하여 의사표현이 명확함",
    low: "발음이 부정확함",
  },
  {
    label: "논리성",
    ref: ["communication", "reasoning"],
    high: "논리적으로 문장을 구성하여 표현함",
    low: "문장 구성력이 부족하여 논리적이지 못함",
  },
  { label: "자세", ref: ["delivery", "presence"], high: "바른 자세로 면접에 응함", low: "자신감이 부족함" },
];

/** 1~5점 → 상(4~5) · 중(3) · 하(1~2) */
export const toLevel = (score: number) => (score >= 4 ? "상" : score >= 3 ? "중" : "하");
