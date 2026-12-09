import { z } from "zod";
import { FLOW_ITEM_IDS, FLOW_STATUS_IDS } from "@/lib/rubrics/demo";
import type { Rubric } from "@/lib/rubrics/types";
import {
  CHECKLIST_ITEM_IDS,
  CONCEPT_CRITERION_IDS,
  QUESTION_FORMAT_IDS,
  QUESTION_TYPE_IDS,
} from "@/lib/rubrics/interview";

/**
 * AI 분석 리포트 스키마
 *
 * - 화면용 TypeScript 타입 : 아래 정적 스키마(demoReportSchema / interviewReportSchema)에서 추론
 * - Gemini Structured Output : buildResponseSchema(rubric) → z.toJSONSchema() → responseJsonSchema (3단계)
 *   채점표(rubrics/*.ts)의 영역·세부 기준을 고정 키로 펼쳐서, 모든 기준이 빠짐없이 채점되도록 강제합니다.
 * - 응답 검증 : buildResponseSchema(rubric).parse(json) 후 mode를 붙여 AnalysisReport로 사용
 */

export const EVAL_MODES = ["interview", "demo"] as const;
export const evalModeSchema = z.enum(EVAL_MODES);
export type EvalMode = z.infer<typeof evalModeSchema>;

/* ───────────── 공통 조각 ───────────── */

const timestamp = z
  .string()
  .regex(/^\d{1,2}:\d{2}$/)
  .describe("영상 타임스탬프 (MM:SS, 예: 03:25)");

const optionalTimestamp = z
  .string()
  .regex(/^(\d{1,2}:\d{2})?$/)
  .describe("근거 장면의 타임스탬프 (MM:SS). 특정 장면이 없으면 빈 문자열");

const score5 = z.number().int().min(1).max(5).describe("1~5점 정수 (5 매우 우수 · 3 보통 · 1 매우 미흡)");

export const criterionScoreSchema = z.object({
  score: score5,
  evidence: z.string().describe("점수 근거. 영상에서 관찰한 구체적 발화·행동"),
  at: optionalTimestamp,
});
export type CriterionScore = z.infer<typeof criterionScoreSchema>;

const sentiment = z
  .enum(["strength", "improve", "critical"])
  .describe("strength=잘한 점, improve=개선 권장, critical=반드시 보완");

/* 구간 피드백: 기본 항목 + 자세한 항목(예전 기록에는 없을 수 있어 화면용 스키마에서는 선택) */
const segmentDetailShape = {
  stage: z.string().describe("수업실연은 도입·전개·정리 중 하나, 심층면접은 '구상형 1'처럼 문항"),
  criterion: z.string().describe("관련 세부 기준 '영역id.세부기준id' (예: operation.questioning)"),
  quote: z.string().describe("그 장면에서 실제로 한 말 그대로 인용 (말이 없는 장면이면 빈 문자열)"),
  why: z.string().describe("왜 중요한지 — 채점 기준·특수교육 원리 관점 (잘한 점이면 잘한 이유)"),
  example: z.string().describe("교실(면접장)에서 그대로 따라 할 수 있는 대사·행동 예시"),
};

const makeSegmentSchema = (area: z.ZodType<string>, detail: "required" | "optional") => {
  const base = {
    start: timestamp,
    end: timestamp,
    area: area.describe("관련 채점 영역 id"),
    sentiment,
    title: z.string().describe("한 줄 요약 (20자 내외)"),
    observation: z.string().describe("영상에서 관찰된 사실 (무엇을 어떻게 했는지/하지 않았는지)"),
    suggestion: z.string().describe("다음 연습에서 바로 할 수 있는 구체적인 개선 방법"),
  };
  return detail === "required"
    ? z.object({ ...base, ...segmentDetailShape })
    : z.object({
        ...base,
        stage: segmentDetailShape.stage.optional(),
        criterion: segmentDetailShape.criterion.optional(),
        quote: segmentDetailShape.quote.optional(),
        why: segmentDetailShape.why.optional(),
        example: segmentDetailShape.example.optional(),
      });
};

/* 대체 발문·답변: 기본 항목 + 자세한 항목 */
const alternativeVariantSchema = z.object({
  label: z.string().describe("수업실연: 학생 수준·특성 (예: 구어 가능 학생, AAC 사용 학생) / 심층면접: 답변 부분 (핵심 한 문장, 근거·사례, 실천 방안)"),
  text: z.string().describe("그대로 말할 수 있는 문장"),
});
const alternativeBase = {
  at: timestamp,
  original: z.string().describe("실제 발화한 만능틀·상투적 표현 인용"),
  problem: z.string().describe("만능틀로 판단한 이유"),
  alternative: z.string().describe("가장 추천하는 대체 발문(수업실연) 또는 대체 답변(면접)"),
};
const alternativeDetailShape = {
  context: z.string().describe("그 장면의 상황 (어떤 활동 중 누구에게 무엇을 하려던 참인지 / 어떤 문항의 어느 부분인지)"),
  variants: z
    .array(alternativeVariantSchema)
    .describe("수업실연: 학생 수준별 대체 발문 2~3개 / 심층면접: 핵심 한 문장·근거·실천 방안으로 나눈 답변"),
  ifStuck: z.string().describe("수업실연: 학생이 반응하지 못할 때 이어 갈 촉진 단계 / 심층면접: 꼬리 질문이 오면 이어 말할 문장"),
  why: z.string().describe("대체 표현이 더 나은 이유 (확산적·구체적·학생 특성 반영 등 원리)"),
};
export const alternativeSchema = z.object({
  ...alternativeBase,
  context: alternativeDetailShape.context.optional(),
  variants: alternativeDetailShape.variants.optional(),
  ifStuck: alternativeDetailShape.ifStuck.optional(),
  why: alternativeDetailShape.why.optional(),
});
const alternativeResponseSchema = z.object({ ...alternativeBase, ...alternativeDetailShape });
export type Alternative = z.infer<typeof alternativeSchema>;
export type AlternativeVariant = z.infer<typeof alternativeVariantSchema>;

const summary = z.string().describe("총평 3~4문장: 가장 큰 강점 → 가장 시급한 보완 2가지 → 다음 연습 목표");

/** 발화 기록: 수험생이 말한 내용을 시간순으로 그대로 받아 적은 것 (말하기 지표 계산의 바탕) */
export const transcriptChunkSchema = z.object({
  start: timestamp,
  end: timestamp,
  text: z.string().describe("들리는 그대로 받아 적은 발화 (군말·반복 포함, 요약 금지)"),
});
export type TranscriptChunk = z.infer<typeof transcriptChunkSchema>;
const transcript = z
  .array(transcriptChunkSchema)
  .describe("수험생 발화 전체를 시간순으로 빠짐없이 (한 항목은 한두 문장, 3초 이상 끊기면 새 항목)");

/* 수업실연 전용 */
export const conditionCheckSchema = z.object({
  condition: z.string().describe("문제지에 제시된 수업 조건 원문(요약)"),
  status: z.enum(["met", "partial", "missed"]).describe("met=충족, partial=부분 충족, missed=미충족"),
  at: optionalTimestamp,
  evidence: z.string().describe("판단 근거"),
});
export type ConditionCheck = z.infer<typeof conditionCheckSchema>;

/** 수업 흐름 점검 (초등특수 수업실연 평가 체크리스트 ○△×) */
export const flowCheckResultSchema = z.object({
  status: z
    .enum(FLOW_STATUS_IDS)
    .describe("done=했음(○), partial=부분적으로(△), missing=해야 했는데 빠짐(×), na=해당 없음·영상에서 확인 불가"),
  at: optionalTimestamp,
  note: z.string().describe("관찰 메모 (어느 활동에서 어떻게 했는지/무엇이 빠졌는지). na이면 빈 문자열"),
});
export type FlowCheckResult = z.infer<typeof flowCheckResultSchema>;

/* 심층면접 전용 */
const questionEvalShape = {
  number: z.number().int().min(1).describe("문항 번호"),
  format: z.enum(QUESTION_FORMAT_IDS).describe("prepared=구상형, instant=즉답형"),
  type: z.enum(QUESTION_TYPE_IDS).describe("문제 유형 (type 1~10)"),
  start: timestamp,
  end: timestamp,
  question: z.string().describe("문항 요지"),
  scores: z.object({
    understanding: score5.describe("개념 이해: 정의·필요성·배경"),
    analysis: score5.describe("문제 분석"),
    solution: score5.describe("해결 방안의 구체성·실현 가능성"),
    commitment: score5.describe("개선 의지·역량"),
  }),
  keywordsCovered: z.array(z.string()).describe("답변에서 언급한 핵심 키워드"),
  keywordsMissed: z.array(z.string()).describe("언급했으면 좋았을 핵심 키워드"),
  feedback: z.string().describe("문항 총평과 보완 방법"),
};
/** 두괄식 판정 + 꼬리 질문 (2026-12 추가 — 예전 기록에는 없음) */
const questionDetailShape = {
  opening: z
    .object({
      quote: z.string().describe("이 문항 답변의 첫 문장 (발화 기록 그대로)"),
      conclusionFirst: z.boolean().describe("첫 문장에 핵심 주장(결론)이 있으면 true — 두괄식"),
      note: z.string().describe("두괄식이 아니면 첫 문장을 어떻게 바꿀지 한 문장. 두괄식이면 빈 문자열"),
    })
    .describe("답변 시작의 두괄식 여부"),
  tailQuestions: z
    .array(
      z.object({
        question: z.string().describe("평가위원이 이 답변에 이어서 물을 만한 꼬리 질문"),
        intent: z.string().describe("이 질문으로 확인하려는 평가 요소와 답변의 약한 고리"),
        answerGuide: z.string().describe("두괄식 답변 방향: 핵심 한 문장 → 근거 → 실천"),
      }),
    )
    .describe("꼬리 질문 1~2개"),
};
export type TailQuestion = z.infer<typeof questionDetailShape.tailQuestions>[number];
const questionEvalResponseSchema = z.object({ ...questionEvalShape, ...questionDetailShape });
export const questionEvalSchema = z.object({
  ...questionEvalShape,
  opening: questionDetailShape.opening.optional(),
  tailQuestions: questionDetailShape.tailQuestions.optional(),
});
export type QuestionEval = z.infer<typeof questionEvalSchema>;

export const checklistResultSchema = z.object({
  status: z.enum(["pass", "fail", "na"]).describe("pass=지킴, fail=보완 필요, na=영상에서 확인 불가"),
  at: optionalTimestamp,
  note: z.string().describe("관찰 메모. na이면 빈 문자열"),
});
export type ChecklistResult = z.infer<typeof checklistResultSchema>;

/* 지난 피드백 반영 확인 (같은 문제를 다시 연습했을 때) */
export const FOLLOW_UP_STATUSES = ["improved", "partly", "not_yet", "not_observed"] as const;
const followUpStatus = z
  .enum(FOLLOW_UP_STATUSES)
  .describe("improved=분명히 개선됨, partly=일부 개선, not_yet=여전히 같은 문제, not_observed=이번 영상에 해당 장면이 없어 판단 불가");

export const followUpItemSchema = z.object({
  id: z.string(),
  /** 지난 피드백이 나온 곳 (예: "구간 피드백 02:15") */
  source: z.string(),
  /** 지난 피드백 내용 */
  point: z.string(),
  status: followUpStatus,
  evidence: z.string(),
  at: optionalTimestamp,
});
export type FollowUpItem = z.infer<typeof followUpItemSchema>;

export const followUpSchema = z.object({
  /** 비교한 지난 기록 */
  base: z.object({ recordId: z.string(), createdAt: z.string(), overall: z.number() }),
  summary: z.string(),
  items: z.array(followUpItemSchema),
});
export type FollowUp = z.infer<typeof followUpSchema>;

/** 모델에게 받는 부분 (지난 피드백 문구·기준 기록 정보는 코드에서 붙임) */
function followUpResponseSchema(ids: [string, ...string[]]) {
  return z
    .object({
      items: z
        .array(
          z.object({
            id: z.enum(ids).describe("지난 피드백 항목 id"),
            status: followUpStatus,
            evidence: z.string().describe("이번 영상에서 그렇게 판단한 근거 (관찰한 발화·행동)"),
            at: optionalTimestamp,
          }),
        )
        .describe("지난 피드백 항목마다 하나씩, 주어진 순서대로"),
      summary: z.string().describe("지난 피드백 반영에 대한 총평 1~2문장"),
    })
    .describe("지난 연습 피드백 반영 여부");
}

// 타입 정합성 확인용 (스키마의 키 목록과 rubrics/interview.ts의 id 목록이 어긋나면 컴파일 에러)
const _conceptKeysCheck: Record<(typeof CONCEPT_CRITERION_IDS)[number], unknown> = questionEvalShape.scores.shape;
void _conceptKeysCheck;

/* ───────────── 화면용 정적 스키마 · 타입 ───────────── */

/**
 * 저장·화면용 점수: AI 응답은 1~5 정수지만, '점수 안정화'(두 번 채점 평균)를 켜면 2.5처럼 0.5 단위가 될 수 있음.
 * runs에는 각 채점의 점수를 남김.
 */
const storedCriterionScoreSchema = criterionScoreSchema.extend({
  score: z.number().min(1).max(5),
  runs: z.array(z.number().min(1).max(5)).max(5).optional(),
});
const rubricScoresSchema = z.record(z.string(), z.record(z.string(), storedCriterionScoreSchema));
/** scores[영역 id][세부 기준 id] */
export type RubricScores = z.infer<typeof rubricScoresSchema>;

const segmentSchema = makeSegmentSchema(z.string(), "optional");
export type SegmentFeedback = z.infer<typeof segmentSchema>;

const reportBase = {
  summary,
  /** 예전 기록·샘플에는 없을 수 있음 */
  transcript: transcript.optional(),
  scores: rubricScoresSchema,
  segments: z.array(segmentSchema),
  alternatives: z.array(alternativeSchema),
  /** 지난 연습과 비교해 분석한 경우에만 */
  followUp: followUpSchema.optional(),
  /** 점수 안정화로 여러 번 채점한 경우: 채점 횟수와 판단이 크게(2점 이상) 갈린 기준 */
  consistency: z
    .object({
      runs: z.number().int().min(1).max(5),
      spread: z.array(z.object({ key: z.string(), scores: z.array(z.number()) })).max(60),
    })
    .optional(),
};

export const demoReportSchema = z.object({
  mode: z.literal("demo"),
  ...reportBase,
  conditionChecks: z.array(conditionCheckSchema),
  /** 수업 흐름 점검 (예전 기록에는 없음) */
  flowChecklist: z.record(z.string(), flowCheckResultSchema).optional(),
});

export const interviewReportSchema = z.object({
  mode: z.literal("interview"),
  ...reportBase,
  questions: z.array(questionEvalSchema),
  checklist: z.record(z.string(), checklistResultSchema),
});

export type DemoReport = z.infer<typeof demoReportSchema>;
export type InterviewReport = z.infer<typeof interviewReportSchema>;
export type AnalysisReport = DemoReport | InterviewReport;

/* ───────────── Gemini 응답 스키마 (모드별, 고정 키) ───────────── */

function fixedKeys<T extends z.ZodType>(ids: readonly string[], make: (id: string) => T) {
  return z.object(Object.fromEntries(ids.map((id) => [id, make(id)])) as Record<string, T>);
}

/**
 * 채점표로부터 Gemini에 강제할 응답 스키마를 만듭니다. (mode 필드는 코드에서 붙임)
 * 속성 순서 = 생성 순서이므로, 관찰(구간·문항) → 채점 → 제안 → 총평 순으로 배치해
 * 모델이 근거를 먼저 정리한 뒤 점수를 매기도록 유도합니다.
 */
export function buildResponseSchema(rubric: Rubric, followUpIds: string[] = []) {
  const followUp = followUpIds.length ? { followUp: followUpResponseSchema(followUpIds as [string, ...string[]]) } : {};
  const areaIds = rubric.areas.map((a) => a.id) as [string, ...string[]];

  const scores = z.object(
    Object.fromEntries(
      rubric.areas.map((area) => [
        area.id,
        z
          .object(
            Object.fromEntries(
              area.criteria.map((c) => [c.id, criterionScoreSchema.describe(`${c.label}: ${c.description}`)]),
            ),
          )
          .describe(area.label),
      ]),
    ),
  );

  const segments = z.array(makeSegmentSchema(z.enum(areaIds), "required")).describe("시간순 구간별 피드백");
  const alternatives = z.array(alternativeResponseSchema).describe("만능틀 탈피 대체 제안");

  if (rubric.mode === "demo") {
    return z.object({
      transcript,
      segments,
      conditionChecks: z.array(conditionCheckSchema).describe("수업 조건별 반영 여부"),
      flowChecklist: fixedKeys(FLOW_ITEM_IDS, () => flowCheckResultSchema).describe("수업 흐름 점검 (도입–전개–정리)"),
      scores,
      alternatives,
      ...followUp,
      summary,
    });
  }

  return z.object({
    transcript,
    segments,
    questions: z.array(questionEvalResponseSchema).describe("영상에 나온 문항별 평가 (시간순)"),
    scores,
    checklist: fixedKeys(CHECKLIST_ITEM_IDS, () => checklistResultSchema).describe("자기점검표"),
    alternatives,
    ...followUp,
    summary,
  });
}
