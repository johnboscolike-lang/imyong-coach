import "server-only";
import fs from "node:fs";
import path from "node:path";

/**
 * 새 버전 확인 (ZIP으로 받아 쓰는 경우)
 * 이 프로그램을 준비(빌드)한 시각과 GitHub 브랜치에서 imyong-coach 폴더가 마지막으로 바뀐 시각을 비교합니다.
 * git으로 받은 폴더는 시작하기.bat이 실행할 때마다 자동으로 받으므로 확인하지 않습니다.
 * GitHub에는 저장소·브랜치 이름만 보내며(개인 정보 없음), 결과는 6시간 동안 기억합니다.
 */
export const UPDATE_REPO = process.env.UPDATE_REPO?.trim() || "dodeh1031/imyong-coach";
export const UPDATE_BRANCH = process.env.UPDATE_BRANCH?.trim() || "main";
const CACHE_MS = 6 * 60 * 60 * 1000;
/** 빌드와 같은 커밋인데 시계 차이로 '새 버전'이라고 하지 않도록 */
const MARGIN_MS = 10 * 60 * 1000;

/** 데스크톱 앱이 새 버전을 확인하는 저장소 (GitHub Releases) */
export const RELEASE_REPO = process.env.IMYONG_RELEASE_REPO?.trim() || "johnboscolike-lang/imyong-coach";

export interface VersionInfo {
  install: "git" | "zip" | "desktop";
  builtAt: string | null;
  latest: { date: string; sha: string } | null;
  updateAvailable: boolean;
  /** 확인하지 못한 이유 (인터넷 끊김 등) */
  error?: string;
}

function installKind(): "git" | "zip" {
  const forced = process.env.UPDATE_INSTALL_KIND?.trim();
  if (forced === "git" || forced === "zip") return forced;
  const cwd = process.cwd();
  return fs.existsSync(path.join(cwd, ".git")) || fs.existsSync(path.join(cwd, "..", ".git")) ? "git" : "zip";
}

let cache: { at: number; latest: VersionInfo["latest"]; error?: string } | null = null;

async function fetchLatest(fresh: boolean): Promise<{ latest: VersionInfo["latest"]; error?: string }> {
  if (!fresh && cache && Date.now() - cache.at < CACHE_MS) return cache;
  const base = process.env.UPDATE_CHECK_URL?.trim() || "https://api.github.com";
  const url = `${base}/repos/${UPDATE_REPO}/commits?sha=${encodeURIComponent(UPDATE_BRANCH)}&path=imyong-coach&per_page=1`;
  try {
    const res = await fetch(url, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "imyong-coach" },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`GitHub 응답 ${res.status}`);
    const list = (await res.json()) as { sha?: string; commit?: { committer?: { date?: string } } }[];
    const first = list[0];
    const date = first?.commit?.committer?.date;
    cache = { at: Date.now(), latest: date && first.sha ? { date, sha: first.sha.slice(0, 12) } : null };
  } catch (err) {
    // 실패도 잠시 기억해 매번 기다리지 않게 (30분)
    cache = { at: Date.now() - CACHE_MS + 30 * 60 * 1000, latest: null, error: err instanceof Error ? err.message : String(err) };
  }
  return cache;
}

/** '1.2.0' > '1.1.9' (v 접두어 무시, 숫자만 비교) */
export function newerVersion(latest: string, current: string): boolean {
  const n = (v: string) => v.replace(/^v/, "").split(/[.-]/).slice(0, 3).map((x) => Number.parseInt(x, 10) || 0);
  const [a, b] = [n(latest), n(current)];
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}

let releaseCache: { at: number; tag: string | null; date: string | null } | null = null;

/** 데스크톱 앱: GitHub Releases의 최신 판과 비교 */
async function desktopInfo(fresh: boolean): Promise<VersionInfo> {
  const builtAt = process.env.APP_BUILT_AT ?? null;
  const current = process.env.IMYONG_APP_VERSION ?? "0.0.0";
  if (fresh || !releaseCache || Date.now() - releaseCache.at > CACHE_MS) {
    try {
      const base = process.env.UPDATE_CHECK_URL?.trim() || "https://api.github.com";
      const res = await fetch(`${base}/repos/${RELEASE_REPO}/releases/latest`, {
        headers: { Accept: "application/vnd.github+json", "User-Agent": "imyong-coach" },
        signal: AbortSignal.timeout(8000),
      });
      const body = res.ok ? ((await res.json()) as { tag_name?: string; published_at?: string }) : {};
      releaseCache = { at: Date.now(), tag: body.tag_name ?? null, date: body.published_at ?? null };
    } catch {
      releaseCache = { at: Date.now() - CACHE_MS + 30 * 60 * 1000, tag: null, date: null };
    }
  }
  const { tag, date } = releaseCache;
  const updateAvailable = Boolean(tag && newerVersion(tag, current));
  return { install: "desktop", builtAt, latest: tag && date ? { date, sha: tag } : null, updateAvailable };
}

/** fresh: 기억해 둔 결과 대신 지금 다시 확인 */
export async function getVersionInfo({ fresh = false }: { fresh?: boolean } = {}): Promise<VersionInfo> {
  if (process.env.IMYONG_DESKTOP === "1") return desktopInfo(fresh);
  const install = installKind();
  const builtAt = process.env.APP_BUILT_AT ?? null;
  if (install === "git") return { install, builtAt, latest: null, updateAvailable: false };
  const { latest, error } = await fetchLatest(fresh);
  const updateAvailable = Boolean(latest && builtAt && Date.parse(latest.date) - Date.parse(builtAt) > MARGIN_MS);
  return { install, builtAt, latest, updateAvailable, ...(error ? { error } : {}) };
}
