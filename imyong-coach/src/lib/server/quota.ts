import "server-only";
import type { DatabaseSync } from "node:sqlite";
import type { TokenUsage } from "@/lib/gemini/events";
import { estimateCostUsd } from "@/lib/models";
import type { ServerEnv } from "@/lib/server/env";

/**
 * hosted 모드의 비용 보호: 분당 요청 제한 · 사용자별 일일 할당량 · 서버 키 월 예산.
 * 날짜 경계는 한국 시간(KST) 자정·매월 1일.
 */

export type UsageKind = "analyze" | "practice" | "check";
export type PaidBy = "server" | "user-plan";

const DAY = 86_400_000;
const KST = 9 * 3_600_000;
export const kstDayStart = (now: number) => Math.floor((now + KST) / DAY) * DAY - KST;
export function kstMonthStart(now: number) {
  const d = new Date(now + KST);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) - KST;
}

/* ── 분당 제한 (메모리) ── */
// ponytail: 프로세스 메모리 슬라이딩 윈도. 서버를 여러 대로 늘리면 Redis 등 공유 저장소로.
const g = globalThis as unknown as { __imyongRate?: Map<string, number[]> };
const hits = (g.__imyongRate ??= new Map<string, number[]>());

/** 허용이면 null, 막으면 안내 문구 */
export function checkRateLimit(userId: string, limitPerMin: number, now = Date.now()): string | null {
  if (limitPerMin <= 0) return null;
  const recent = (hits.get(userId) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= limitPerMin) {
    hits.set(userId, recent);
    return "요청이 너무 잦아요. 1분 뒤 다시 시도하세요.";
  }
  recent.push(now);
  hits.set(userId, recent);
  return null;
}

/* ── 일일 할당량 · 월 예산 (DB) ── */

/** 허용이면 null, 막으면 안내 문구. 실패(error)한 요청은 할당량에서 빼 줌 */
export function checkQuota(
  db: DatabaseSync,
  env: Pick<ServerEnv, "QUOTA_ANALYSES_PER_DAY" | "QUOTA_PRACTICE_PER_DAY" | "BUDGET_USD_PER_MONTH">,
  userId: string,
  kind: UsageKind,
  paidBy: PaidBy,
  now = Date.now(),
): string | null {
  // 사용자가 자기 구독으로 내는 요청은 운영자 비용이 아니므로 할당량·예산 대상이 아님
  if (paidBy === "user-plan") return null;
  const limit = kind === "analyze" ? env.QUOTA_ANALYSES_PER_DAY : kind === "practice" ? env.QUOTA_PRACTICE_PER_DAY : null;
  if (limit !== null) {
    const row = db
      .prepare(`SELECT COUNT(*) AS n FROM usage WHERE user_id = ? AND kind = ? AND paid_by = 'server' AND status != 'error' AND created_at >= ?`)
      .get(userId, kind, kstDayStart(now)) as { n: number };
    if (row.n >= limit) {
      const what = kind === "analyze" ? "분석" : "다시 연습 확인";
      return `오늘 쓸 수 있는 ${what} 횟수(${limit}회)를 다 썼어요. 내일(한국 시간 자정 이후) 다시 이용해 주세요.`;
    }
  }
  if (env.BUDGET_USD_PER_MONTH) {
    const row = db
      .prepare(`SELECT COALESCE(SUM(cost_usd), 0) AS usd FROM usage WHERE paid_by = 'server' AND created_at >= ?`)
      .get(kstMonthStart(now)) as { usd: number };
    if (row.usd >= env.BUDGET_USD_PER_MONTH) {
      return "이번 달 서비스 AI 예산을 모두 사용해 분석을 잠시 멈췄어요. 운영자에게 문의해 주세요.";
    }
  }
  return null;
}

export function startUsage(
  db: DatabaseSync,
  row: { userId: string; kind: UsageKind; engine: string; paidBy: PaidBy; model: string | null },
  now = Date.now(),
): number {
  const r = db
    .prepare(`INSERT INTO usage (user_id, kind, engine, paid_by, model, created_at) VALUES (?, ?, ?, ?, ?, ?)`)
    .run(row.userId, row.kind, row.engine, row.paidBy, row.model, now);
  return Number(r.lastInsertRowid);
}

/**
 * 끝난 요청 기록. status: done(성공) · spent(취소·응답 잘림 등 AI가 이미 일했을 수 있음 → 할당량에 셈) ·
 * error(키 오류·요청 형식 등 AI 호출 전에 실패 → 셈하지 않음)
 */
export function finishUsage(
  db: DatabaseSync,
  id: number,
  result: { ok: boolean; spent?: boolean; model: string | null; usage: TokenUsage | null },
) {
  // ponytail: 가격표(models.ts)에 없는 모델(OpenAI·Claude·Grok 키)은 비용 null → 월 예산에 안 잡힘. 쓰면 가격표에 추가
  const cost = result.ok ? estimateCostUsd(result.model, result.usage) : null;
  db.prepare(`UPDATE usage SET status = ?, model = COALESCE(?, model), prompt_tokens = ?, output_tokens = ?, cost_usd = ? WHERE id = ?`).run(
    result.ok ? "done" : result.spent ? "spent" : "error",
    result.model,
    result.usage?.prompt ?? null,
    result.usage ? (result.usage.output ?? 0) + (result.usage.thoughts ?? 0) : null,
    cost,
    id,
  );
}
