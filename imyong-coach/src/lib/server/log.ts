import "server-only";
import { redactSecrets } from "@/lib/redact";

/**
 * 구조화 로그.
 *  - hosted: 한 줄 JSON (수집기에서 user·event로 검색)
 *  - local: 지금처럼 검은 창에서 읽기 쉬운 형식
 * 오류·문자열 값은 키·토큰을 가린 뒤 남깁니다.
 */
type Level = "info" | "warn" | "error";
type Fields = Record<string, unknown>;

function clean(v: unknown): unknown {
  if (v instanceof Error) return redactSecrets(`${v.name}: ${v.message}`).slice(0, 500);
  if (typeof v === "string") return redactSecrets(v).slice(0, 500);
  return v;
}

function write(level: Level, event: string, fields: Fields = {}) {
  const safe = Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, clean(v)]));
  const out = level === "error" ? console.error : level === "warn" ? console.warn : console.log;
  if (process.env.APP_MODE?.trim().toLowerCase() === "hosted") {
    out(JSON.stringify({ t: new Date().toISOString(), level, event, ...safe }));
  } else {
    out(`[${event}]`, ...(Object.keys(safe).length ? [safe] : []));
  }
}

export const log = {
  info: (event: string, fields?: Fields) => write("info", event, fields),
  warn: (event: string, fields?: Fields) => write("warn", event, fields),
  error: (event: string, fields?: Fields) => write("error", event, fields),
};
