#!/usr/bin/env node
// 피드백 품질 평가: npm run eval
//  1) evals/cases.mjs — 샘플 리포트를 일부러 망쳐 품질 점검(src/lib/quality/reportLint.ts)이 잡아내는지
//  2) 지시문 계약 — 지시문·응답 형식에 꼭 있어야 할 규칙이 빠지지 않았는지
//  3) evals/recorded/*.json — 실제 AI 응답(기록 화면 '내보내기'의 report)을 넣어 두면 같은 기준으로 점검·요약
//     형식: { "mode": "interview", "durationSec": 780, "promptVersion": "...", "report": { ... } }
//     --max-issues N 을 주면 한 응답의 문제가 N개를 넘을 때 실패 (회귀 기준)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { importApp } from "../e2e/lib/load-ts.mjs";
import { CASES } from "./cases.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));

export async function runCases() {
  const { SAMPLE_REPORTS } = await importApp("src/lib/mock/sampleReport.ts");
  const { lintReport } = await importApp("src/lib/quality/reportLint.ts");
  return CASES.map((c) => {
    const report = structuredClone(SAMPLE_REPORTS[c.mode]);
    c.mutate(report);
    const issues = lintReport(report, { durationSec: c.durationSec ?? 900 });
    const codes = new Set(issues.map((i) => i.code));
    const missing = (c.expect.codes ?? []).filter((code) => !codes.has(code));
    const ok = c.expect.clean ? issues.length === 0 : missing.length === 0;
    return { name: c.name, ok, issues, missing };
  });
}

/** 지시문 계약: 의도(임용 2차 채점)를 지키는 핵심 규칙이 지시문·응답 형식에 남아 있는지 */
export async function runPromptContract() {
  const { buildSystemInstruction, PROMPT_VERSION } = await importApp("src/lib/gemini/server/prompt.ts");
  const { buildResponseSchema } = await importApp("src/lib/schema/report.ts");
  const { getRubric } = await importApp("src/lib/rubrics/index.ts");
  const interview = buildSystemInstruction("interview");
  const demo = buildSystemInstruction("demo");
  const schemaKeys = (mode) => JSON.stringify(buildResponseSchema(getRubric(mode)).toJSONSchema());
  const checks = [
    ["지시문 버전 형식", /^\d{4}-\d{2}-\d{2}\.\d+$/.test(PROMPT_VERSION)],
    ["근거 중심(지어내지 않기)", interview.includes("지어내지 않습니다") && demo.includes("지어내지 않습니다")],
    ["인용은 발화 기록 그대로", interview.includes("발화 기록(transcript)에 적은 그대로 인용")],
    ["critical ↔ 2점 이하 일관성 규칙", interview.includes("2점 이하") && interview.includes("strength")],
    ["면접: 두괄식 판정 지시", interview.includes("conclusionFirst")],
    ["면접: 꼬리 질문 지시", interview.includes("tailQuestions") && interview.includes("교사로서의 적성·교직관·인격 및 소양")],
    ["면접: 이름 말하지 않기 점검", interview.includes("noName")],
    ["수업실연: 가상 학생 반응을 관찰처럼 쓰지 않기", demo.includes("실제 학생 행동을 관찰한 것처럼 쓰지 않습니다")],
    ["면접 응답 형식에 opening·tailQuestions", /"opening"/.test(schemaKeys("interview")) && /"tailQuestions"/.test(schemaKeys("interview"))],
  ];
  return checks.map(([name, ok]) => ({ name, ok }));
}

export async function runRecorded(maxIssues) {
  const dir = path.join(here, "recorded");
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(".json")) : [];
  const { lintReport, summarizeIssues } = await importApp("src/lib/quality/reportLint.ts");
  return files.map((f) => {
    const data = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
    const issues = lintReport(data.report, { durationSec: data.durationSec ?? null });
    return { name: f, promptVersion: data.promptVersion ?? "(없음)", ok: maxIssues === null || issues.length <= maxIssues, summary: summarizeIssues(issues), count: issues.length };
  });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const i = process.argv.indexOf("--max-issues");
  const maxIssues = i > 0 ? Number(process.argv[i + 1]) : null;
  let failed = 0;
  console.log("■ 평가셋 (망친 리포트를 잡아내는지)");
  for (const r of await runCases()) {
    if (!r.ok) failed++;
    console.log(`  ${r.ok ? "✓" : "✗"} ${r.name}${r.ok ? "" : `  — 빠진 코드: ${r.missing.join(", ") || "-"} / 나온 문제: ${r.issues.map((x) => x.code).join(", ")}`}`);
  }
  console.log("■ 지시문 계약");
  for (const r of await runPromptContract()) {
    if (!r.ok) failed++;
    console.log(`  ${r.ok ? "✓" : "✗"} ${r.name}`);
  }
  const recorded = await runRecorded(maxIssues);
  console.log(`■ 실제 AI 응답 (evals/recorded/, ${recorded.length}개)`);
  for (const r of recorded) {
    if (!r.ok) failed++;
    console.log(`  ${r.ok ? "✓" : "✗"} ${r.name} [지시문 ${r.promptVersion}] 문제 ${r.count}개 ${JSON.stringify(r.summary)}`);
  }
  console.log(failed ? `\n실패 ${failed}건` : "\n모두 통과");
  process.exit(failed ? 1 : 0);
}
