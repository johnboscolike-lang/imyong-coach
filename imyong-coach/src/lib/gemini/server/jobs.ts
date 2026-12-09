import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import type { AnalysisMeta, AnalyzeEvent, GeminiErrorCode } from "@/lib/gemini/events";
import type { AnalysisReport } from "@/lib/schema/report";
import { dataDir } from "@/lib/server/paths";

/**
 * 분석 작업 보관 (결과 복구용)
 * 브라우저 창이 닫히거나 새로고침되어 연결이 끊겨도 서버는 분석을 끝까지 하고 결과를 보관합니다.
 * 다음에 앱을 열면 브라우저가 작업 번호로 결과를 받아 기록에 저장합니다.
 *  - 메모리 + .data/analysis-jobs/<id>.json (프로그램을 껐다 켜도 끝난 결과는 남음)
 *  - 24시간 지나면 지움. 사용자가 '취소'를 누르면 그때만 분석을 멈춤
 */

export type JobStatus = "running" | "done" | "error" | "cancelled";

export interface JobSnapshot {
  id: string;
  /** 작업을 시작한 사용자 (local = "local"). 예전 파일에는 없음 → "local"로 봄 */
  owner?: string;
  status: JobStatus;
  startedAt: number;
  finishedAt?: number;
  result?: { report: AnalysisReport; meta: AnalysisMeta };
  error?: { code: GeminiErrorCode; message: string; detail?: string };
}

interface Job extends JobSnapshot {
  controller: AbortController;
}

const TTL_MS = 24 * 60 * 60 * 1000;
const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const dir = () => path.join(/*turbopackIgnore: true*/ dataDir(), "analysis-jobs");

// 개발 모드에서 파일을 고쳐 모듈이 다시 읽혀도 진행 중인 작업을 잃지 않도록 전역에 둠
const globalJobs = globalThis as unknown as { __imyongJobs?: Map<string, Job> };
const jobs = (globalJobs.__imyongJobs ??= new Map<string, Job>());

export const isJobId = (id: unknown): id is string => typeof id === "string" && ID_RE.test(id);
const fileOf = (id: string) => path.join(dir(), `${id}.json`);

function snapshot(job: Job): JobSnapshot {
  const { controller: _c, ...rest } = job;
  void _c;
  return rest;
}

async function persist(job: Job) {
  try {
    await fs.mkdir(dir(), { recursive: true });
    await fs.writeFile(fileOf(job.id), JSON.stringify(snapshot(job)));
  } catch (err) {
    console.warn("[jobs] 결과를 파일로 보관하지 못했습니다 (메모리에는 남음)", err);
  }
}

let lastCleanup = 0;
function cleanup() {
  const now = Date.now();
  if (now - lastCleanup < 10 * 60 * 1000) return;
  lastCleanup = now;
  for (const [id, job] of jobs) if (now - job.startedAt > TTL_MS) jobs.delete(id);
  void (async () => {
    try {
      for (const name of await fs.readdir(dir())) {
        const file = path.join(dir(), name);
        const stat = await fs.stat(file);
        if (now - stat.mtimeMs > TTL_MS) await fs.unlink(file);
      }
    } catch {
      /* 폴더가 아직 없음 */
    }
  })();
}

/** 작업 시작 (같은 번호로 다시 시작하면 이전 작업은 멈춤 — 업로드 만료로 다시 요청할 때) */
export function startJob(id: string, owner: string): AbortSignal | null {
  cleanup();
  const prev = jobs.get(id);
  // 다른 사용자의 작업 번호로는 시작할 수 없음 (번호 충돌·추측 방지)
  if (prev && (prev.owner ?? "local") !== owner) return null;
  if (prev?.status === "running") prev.controller.abort();
  const job: Job = { id, owner, status: "running", startedAt: Date.now(), controller: new AbortController() };
  jobs.set(id, job);
  return job.controller.signal;
}

/** 분석 이벤트를 받아 끝(결과·오류)을 기록 */
export function recordJobEvent(id: string, event: AnalyzeEvent) {
  const job = jobs.get(id);
  if (!job || job.status !== "running") return;
  if (event.type === "done") {
    Object.assign(job, { status: "done", finishedAt: Date.now(), result: { report: event.report, meta: event.meta } });
    void persist(job);
  } else if (event.type === "error") {
    Object.assign(job, { status: "error", finishedAt: Date.now(), error: { code: event.code, message: event.message, detail: event.detail } });
    void persist(job);
  }
}

const ownedBy = (job: JobSnapshot, owner: string) => (job.owner ?? "local") === owner;

/** 내 작업만 보임 (다른 사용자의 작업은 없는 것처럼) */
export async function getJob(id: string, owner: string): Promise<JobSnapshot | null> {
  const job = jobs.get(id);
  if (job) return ownedBy(job, owner) ? snapshot(job) : null;
  try {
    const saved = JSON.parse(await fs.readFile(fileOf(id), "utf8")) as JobSnapshot;
    return saved.id === id && ownedBy(saved, owner) ? saved : null;
  } catch {
    return null;
  }
}

/** 사용자가 취소함 → 분석 멈춤 */
export async function cancelJob(id: string, owner: string) {
  if (!(await getJob(id, owner))) return;
  const job = jobs.get(id);
  if (job?.status === "running") {
    job.controller.abort();
    Object.assign(job, { status: "cancelled", finishedAt: Date.now() });
  }
  await fs.unlink(fileOf(id)).catch(() => undefined);
}

/** 브라우저가 결과를 받아 저장함 → 보관 끝 */
export async function forgetJob(id: string, owner: string) {
  if (!(await getJob(id, owner))) return;
  const job = jobs.get(id);
  if (job && job.status !== "running") jobs.delete(id);
  await fs.unlink(fileOf(id)).catch(() => undefined);
}
