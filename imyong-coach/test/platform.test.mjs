// 플랫폼(설정·요청 검사·할당량·작업 소유자) 단위 테스트 — npm test (Playwright 없이 몇 초)
import assert from "node:assert/strict";
import { test } from "node:test";
import { importApp } from "../e2e/lib/load-ts.mjs";

const { getEnv } = await importApp("src/lib/server/env.ts");
const { hostedOriginReason } = await importApp("src/lib/server/guard.ts");
const quota = await importApp("src/lib/server/quota.ts");
const { migrate } = await importApp("src/lib/server/db.ts");

const HOSTED = {
  APP_MODE: "hosted",
  APP_URL: "https://coach.example.kr",
  APP_SECRET: "x".repeat(40),
  KAKAO_CLIENT_ID: "k",
  KAKAO_CLIENT_SECRET: "s",
};

test("env: local이 기본값이고 빈 값은 '설정 안 함'", () => {
  const env = getEnv({ GEMINI_API_KEY: "a", OPENAI_API_KEY: "", QUOTA_ANALYSES_PER_DAY: "" });
  assert.equal(env.APP_MODE, "local");
  assert.equal(env.hosted, false);
  assert.equal(env.OPENAI_API_KEY, undefined);
  assert.equal(env.QUOTA_ANALYSES_PER_DAY, 5);
});

test("env: local에서는 틀린 값만 무시하고 계속 동작", () => {
  const env = getEnv({ APP_URL: "not a url", RATE_LIMIT_PER_MIN: "3" });
  assert.equal(env.APP_URL, undefined);
  assert.equal(env.RATE_LIMIT_PER_MIN, 3);
});

test("env: hosted는 필수 값이 없으면 시작하지 않음", () => {
  assert.throws(() => getEnv({ APP_MODE: "hosted" }), /APP_URL.*APP_SECRET.*로그인 제공자/);
  assert.throws(() => getEnv({ ...HOSTED, APP_SECRET: "short" }), /32자/);
  const env = getEnv(HOSTED);
  assert.equal(env.hosted, true);
});

test("guard: hosted 출처 검사", () => {
  const req = (method, headers) => new Request("https://coach.example.kr/api/x", { method, headers });
  const url = HOSTED.APP_URL;
  assert.equal(hostedOriginReason(req("GET", {}), url), null);
  assert.equal(hostedOriginReason(req("POST", { origin: url }), url), null);
  assert.equal(hostedOriginReason(req("POST", { "sec-fetch-site": "same-origin" }), url), null);
  assert.match(hostedOriginReason(req("POST", { origin: "https://evil.example" }), url), /다른 사이트/);
  assert.match(hostedOriginReason(req("POST", { "sec-fetch-site": "cross-site", origin: url }), url), /다른 사이트/);
  assert.match(hostedOriginReason(req("POST", {}), url), /출처/);
});

test("quota: 분당 제한", () => {
  const t0 = 1_800_000_000_000;
  for (let i = 0; i < 3; i++) assert.equal(quota.checkRateLimit("rate-user", 3, t0 + i), null);
  assert.match(quota.checkRateLimit("rate-user", 3, t0 + 10), /1분 뒤/);
  assert.equal(quota.checkRateLimit("rate-user", 3, t0 + 61_000), null, "1분 지나면 다시 허용");
  assert.equal(quota.checkRateLimit("other", 0, t0), null, "0이면 제한 없음");
});

test("quota: KST 날짜 경계", () => {
  // 2026-12-09 23:30 KST = 14:30 UTC → 그날 0시 KST = 2026-12-08 15:00 UTC
  const now = Date.UTC(2026, 11, 9, 14, 30);
  assert.equal(new Date(quota.kstDayStart(now)).toISOString(), "2026-12-08T15:00:00.000Z");
  assert.equal(new Date(quota.kstMonthStart(now)).toISOString(), "2026-11-30T15:00:00.000Z");
});

test("quota: 일일 할당량·실패는 빼 줌·월 예산·내 구독은 제외", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(":memory:");
  migrate(db);
  const env = { QUOTA_ANALYSES_PER_DAY: 2, QUOTA_PRACTICE_PER_DAY: 5, BUDGET_USD_PER_MONTH: 1 };
  const now = Date.UTC(2026, 11, 9, 3, 0);
  const row = { userId: "u1", kind: "analyze", engine: "gemini", paidBy: "server", model: "gemini-4-hydrogen" };
  const a = quota.startUsage(db, row, now);
  quota.finishUsage(db, a, { ok: false, model: null, usage: null });
  assert.equal(quota.checkQuota(db, env, "u1", "analyze", "server", now), null, "AI 호출 전 실패는 셈하지 않음");
  const c = quota.startUsage(db, row, now);
  quota.finishUsage(db, c, { ok: false, spent: true, model: null, usage: null });
  quota.startUsage(db, row, now);
  assert.match(quota.checkQuota(db, env, "u1", "analyze", "server", now), /2회/, "취소(spent)도 셈");
  assert.equal(quota.checkQuota(db, env, "u1", "analyze", "server", now + 86_400_000), null, "다음 날은 다시 허용");
  assert.equal(quota.checkQuota(db, env, "u1", "analyze", "user-plan", now), null, "내 구독은 할당량 대상 아님");

  const b = quota.startUsage(db, { ...row, userId: "u2" }, now);
  // Hydrogen: 입력 $1.5/M, 출력 $7.5/M → 입력 200k + 출력 100k = $1.05
  quota.finishUsage(db, b, { ok: true, model: "gemini-4-hydrogen", usage: { prompt: 200_000, output: 100_000, thoughts: 0, total: 300_000 } });
  assert.match(quota.checkQuota(db, env, "u3", "practice", "server", now), /예산/);
});

test("jobs: 다른 사용자의 작업은 보이지 않고 취소할 수 없음", async () => {
  const jobs = await importApp("src/lib/gemini/server/jobs.ts");
  const id = "11111111-2222-4333-8444-555555555555";
  const signal = jobs.startJob(id, "alice");
  assert.ok(signal);
  assert.equal(jobs.startJob(id, "mallory"), null, "남의 작업 번호로 시작 불가");
  assert.equal(await jobs.getJob(id, "mallory"), null);
  await jobs.cancelJob(id, "mallory");
  assert.equal(signal.aborted, false, "남이 취소할 수 없음");
  assert.equal((await jobs.getJob(id, "alice")).status, "running");
  await jobs.cancelJob(id, "alice");
  assert.equal(signal.aborted, true);
});

test("데스크톱 새 버전 비교", async () => {
  const { newerVersion } = await importApp("src/lib/server/updateCheck.ts");
  assert.ok(newerVersion("v1.1.0", "1.0.0"));
  assert.ok(newerVersion("v1.0.10", "1.0.9"));
  assert.ok(!newerVersion("v1.0.0", "1.0.0"));
  assert.ok(!newerVersion("v0.9.9", "1.0.0"));
});
