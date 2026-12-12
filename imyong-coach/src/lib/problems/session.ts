import { attachmentKind, sameFiles } from "@/lib/attachments";
import { similarUnlinkedRecords } from "@/lib/followUp";
import { useHistoryStore } from "@/lib/history/store";
import type { HistoryRecord } from "@/lib/history/types";
import { differsFromProblem } from "@/lib/problems/files";
import { useProblemsStore } from "@/lib/problems/store";
import type { Problem } from "@/lib/problems/types";
import { useSessionStore } from "@/lib/store";
import { limitsForMode } from "@/lib/timeLimits";

/** 보관함 문제 ↔ 입력 화면 연결 */

/** 지금 입력 (문제 글·첨부·이 모드의 시간 조건) */
export function currentInput() {
  const s = useSessionStore.getState();
  return {
    mode: s.mode,
    promptText: s.promptText,
    files: s.promptFiles.map((f) => f.file),
    timeLimits: limitsForMode(s.timeLimits, s.mode),
  };
}

export function inputIsEmpty() {
  const s = useSessionStore.getState();
  return !s.promptText.trim() && s.promptFiles.length === 0;
}

/** 지금 입력이 이 문제와 다른지 */
export function inputDiffersFrom(problem: Problem) {
  const s = useSessionStore.getState();
  return differsFromProblem(problem, { promptText: s.promptText, files: s.promptFiles.map((f) => f.file), timeLimits: s.timeLimits });
}

/** 문제를 입력 화면에 채움 (모드·글·첨부·시간 조건). 빠진 첨부가 있으면 그 수를 돌려줌 */
export async function loadProblemIntoSession(problem: Problem): Promise<{ missing: number }> {
  const { files, missing } = await useProblemsStore.getState().filesOf(problem);
  const s = useSessionStore.getState();
  s.setMode(problem.mode);
  s.setPromptText(problem.promptText);
  s.setPromptFiles(files.map((file) => ({ file, kind: attachmentKind(file) ?? "image" })));
  const t = problem.timeLimits;
  if (problem.mode === "demo") s.setTimeLimits({ lessonMin: t?.lessonMin ?? null, designMin: t?.designMin ?? null, note: t?.note ?? "" });
  else s.setTimeLimits({ preparedMin: t?.preparedMin ?? null, instantMin: t?.instantMin ?? null, note: t?.note ?? "" });
  s.setActiveProblem({ id: problem.id, mode: problem.mode });
  // 비교할 지난 기록은 이 문제의 기록으로 다시 제안받도록
  s.setCompareWith(null, false);
  return { missing };
}

/**
 * 새로 보관할 문제에 함께 묶을 지난 기록:
 * 문구가 거의 같은 기록 + (방금 이 입력으로 분석해 저장한 기록)
 */
export function linkCandidates(): HistoryRecord[] {
  const s = useSessionStore.getState();
  const records = useHistoryStore.getState().records;
  const known = new Set(useProblemsStore.getState().problems.map((p) => p.id));
  const found = new Map(similarUnlinkedRecords(records, s.mode, s.promptText, known).map((r) => [r.id, r]));
  const saved = s.historySave?.status === "saved" ? records.find((r) => r.id === (s.historySave as { id: string }).id) : undefined;
  const sameInput =
    s.analyzedInput &&
    s.analyzedInput.mode === s.mode &&
    s.analyzedInput.promptText === s.promptText &&
    sameFiles(s.analyzedInput.files, s.promptFiles.map((f) => f.file));
  if (saved && sameInput && !(saved.problemId && known.has(saved.problemId))) found.set(saved.id, saved);
  return [...found.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** 지난 기록을 문제에 연결 (기록의 '고친 시각'이 바뀌어 다른 컴퓨터에도 전달됨) */
export async function linkRecords(ids: string[], problemId: string): Promise<number> {
  const history = useHistoryStore.getState();
  let n = 0;
  for (const id of ids) {
    const record = useHistoryStore.getState().records.find((r) => r.id === id);
    if (!record || record.problemId === problemId) continue;
    await history.update({ ...record, problemId });
    n++;
  }
  return n;
}

/** 문제별 연습 기록 (오래된 것 → 최근) */
export function recordsOfProblem(records: HistoryRecord[], problemId: string) {
  return records.filter((r) => r.problemId === problemId);
}
