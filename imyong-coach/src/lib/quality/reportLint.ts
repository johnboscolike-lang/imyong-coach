import { getRubric } from "@/lib/rubrics";
import type { AnalysisReport } from "@/lib/schema/report";

/**
 * 피드백 품질 자동 점검 (AI 비용 없음, 결정적).
 * 지시문의 [평가 원칙]·[일관성 점검]을 코드로 다시 확인합니다. 리포트를 버리지는 않고 문제 목록만 돌려줍니다.
 *  - 서버: 분석이 끝나면 meta.quality에 남기고 로그로 셈 (지시문 버전별 품질 추적)
 *  - 평가셋(evals/): 샘플 리포트 → 기대 문제 코드 (npm run eval)
 */

export type LintCode =
  | "quote_not_in_transcript"
  | "timestamp_out_of_range"
  | "critical_but_high_score"
  | "strength_but_low_score"
  | "vague_evidence"
  | "unbalanced_segments"
  | "missing_opening"
  | "opening_not_in_transcript"
  | "missing_tail_questions";

export interface LintIssue {
  code: LintCode;
  /** 문제 위치 (예: segments[3], scores.operation.questioning) */
  path: string;
  message: string;
}

/** 비교용으로 띄어쓰기·문장부호·말줄임 제거 */
const squash = (s: string) => s.replace(/[\s.,!?…·~"'“”‘’()[\]「」<>:;-]/g, "");

const toSec = (t: string | undefined) => {
  const m = t?.match(/^(\d{1,2}):(\d{2})$/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

/** 막연한 근거 — 인용·장면 없이 이런 말만 있으면 문제 */
const VAGUE = /^(전반적으로|대체로|무난|좋습니다|잘했습니다|적절합니다|부족합니다|보통입니다)/;

/** 인용이 발화 기록에 있는지: 앞쪽 12글자(띄어쓰기·부호 제외)가 이어 붙인 발화 기록 안에 있으면 통과 */
function quoted(quote: string, transcriptText: string): boolean {
  const q = squash(quote);
  if (q.length < 4) return true; // 너무 짧은 인용은 판단하지 않음
  return transcriptText.includes(q.slice(0, 12));
}

export function lintReport(report: AnalysisReport, opts: { durationSec?: number | null } = {}): LintIssue[] {
  const issues: LintIssue[] = [];
  const add = (code: LintCode, path: string, message: string) => issues.push({ code, path, message });
  const transcript = report.transcript ?? [];
  const transcriptText = squash(transcript.map((c) => c.text).join(" "));
  const hasTranscript = transcriptText.length > 0;
  const limit = opts.durationSec ? opts.durationSec + 2 : null;

  const checkTime = (path: string, ...times: (string | undefined)[]) => {
    if (!limit) return;
    for (const t of times) {
      const s = toSec(t);
      if (s !== null && s > limit) return add("timestamp_out_of_range", path, `타임스탬프 ${t}가 영상 길이를 넘습니다.`);
    }
  };

  const scoreOf = (key: string | undefined) => {
    if (!key) return null;
    const [area, crit] = key.split(".");
    return report.scores[area]?.[crit]?.score ?? null;
  };

  // 구간 피드백
  report.segments.forEach((s, i) => {
    const path = `segments[${i}]`;
    checkTime(path, s.start, s.end);
    if (hasTranscript && s.quote && !quoted(s.quote, transcriptText)) {
      add("quote_not_in_transcript", path, `인용 "${s.quote.slice(0, 30)}"이(가) 발화 기록에 없습니다.`);
    }
    const score = scoreOf(s.criterion);
    if (score !== null && s.sentiment === "critical" && score > 2) {
      add("critical_but_high_score", path, `반드시 보완 장면인데 관련 기준(${s.criterion}) 점수가 ${score}점입니다.`);
    }
    if (score !== null && s.sentiment === "strength" && score < 3) {
      add("strength_but_low_score", path, `잘한 점 장면인데 관련 기준(${s.criterion}) 점수가 ${score}점입니다.`);
    }
  });
  if (report.segments.length >= 4) {
    const strengths = report.segments.filter((s) => s.sentiment === "strength").length;
    if (strengths === 0 || strengths === report.segments.length) {
      add("unbalanced_segments", "segments", strengths === 0 ? "잘한 점 장면이 하나도 없습니다." : "보완할 장면이 하나도 없습니다.");
    }
  }

  // 채점 근거
  for (const area of getRubric(report.mode).areas) {
    for (const c of area.criteria) {
      const v = report.scores[area.id]?.[c.id];
      if (!v) continue;
      const path = `scores.${area.id}.${c.id}`;
      checkTime(path, v.at);
      const ev = v.evidence.trim();
      const concrete = /["“'‘「]/.test(ev) || Boolean(v.at) || /\d{1,2}:\d{2}/.test(ev) || ev.includes("확인되지 않");
      if (ev.length < 12 || (VAGUE.test(ev) && !concrete)) add("vague_evidence", path, `근거가 막연합니다: "${ev.slice(0, 40)}"`);
    }
  }

  // 심층면접: 두괄식·꼬리 질문 (예전 기록에는 필드가 없으므로 있을 때만)
  if (report.mode === "interview") {
    report.questions.forEach((q, i) => {
      const path = `questions[${i}]`;
      checkTime(path, q.start, q.end);
      if (q.opening !== undefined) {
        if (!q.opening.quote.trim()) add("missing_opening", path, `문항 ${q.number}의 첫 문장(두괄식 판정)이 비어 있습니다.`);
        else if (hasTranscript && !quoted(q.opening.quote, transcriptText)) {
          add("opening_not_in_transcript", path, `문항 ${q.number}의 첫 문장 인용이 발화 기록에 없습니다.`);
        }
      }
      if (q.tailQuestions !== undefined && q.tailQuestions.length === 0) {
        add("missing_tail_questions", path, `문항 ${q.number}의 꼬리 질문이 없습니다.`);
      }
    });
  }
  return issues;
}

/** 화면 한 줄 요약용: 코드별 개수 */
export function summarizeIssues(issues: LintIssue[]): Partial<Record<LintCode, number>> {
  const out: Partial<Record<LintCode, number>> = {};
  for (const i of issues) out[i.code] = (out[i.code] ?? 0) + 1;
  return out;
}
