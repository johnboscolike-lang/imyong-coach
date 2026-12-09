// 피드백 품질: 평가셋·지시문 계약·응답 보정 (evals/run.mjs와 같은 기준)
import assert from "node:assert/strict";
import { test } from "node:test";
import { importApp } from "../e2e/lib/load-ts.mjs";
import { runCases, runPromptContract } from "../evals/run.mjs";

test("평가셋: 품질 점검이 망친 리포트를 잡아내고 좋은 리포트는 통과", async () => {
  for (const r of await runCases()) assert.ok(r.ok, `${r.name}: 빠진 코드 ${r.missing.join(",")} / 나온 문제 ${r.issues.map((i) => i.code).join(",")}`);
});

test("지시문 계약: 임용 채점 핵심 규칙이 지시문·응답 형식에 남아 있음", async () => {
  for (const r of await runPromptContract()) assert.ok(r.ok, r.name);
});

test("응답 보정: 두괄식·꼬리 질문이 빠지거나 형식이 틀려도 리포트를 살림", async () => {
  const { SAMPLE_REPORTS } = await importApp("src/lib/mock/sampleReport.ts");
  const { toReport } = await importApp("src/lib/gemini/server/normalize.ts");
  const raw = structuredClone(SAMPLE_REPORTS.interview);
  delete raw.mode;
  delete raw.questions[0].opening;
  raw.questions[1].tailQuestions = [{ question: "" }, { question: "구체적으로요?", intent: 3 }, "x"];
  const report = toReport(raw, "interview", 900);
  assert.deepEqual(report.questions[0].opening, { quote: "", conclusionFirst: false, note: "" });
  assert.deepEqual(report.questions[1].tailQuestions, [{ question: "구체적으로요?", intent: "", answerGuide: "" }]);
  assert.equal(report.questions[2].tailQuestions.length, 1);
});
