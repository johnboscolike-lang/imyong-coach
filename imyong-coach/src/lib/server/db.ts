import "server-only";
import fs from "node:fs";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { getEnv } from "@/lib/server/env";
import { dataDir } from "@/lib/server/paths";

/**
 * hosted 모드 전용 SQLite (Node 내장 node:sqlite — 새 네이티브 의존성 없음).
 * 사용자·세션(better-auth 표)과 AI 사용량(usage)을 담습니다. 분석 기록은 여전히 각 브라우저에 있습니다.
 * local 모드에서는 열지 않습니다(Node 20 사용자·시작하기.bat 흐름 보호).
 * ponytail: 단일 서버 전제. 여러 대로 늘리면 Postgres(better-auth Kysely 어댑터)로 바꾸고 이 파일의 SQL만 옮기면 됨.
 */

const g = globalThis as unknown as { __imyongDb?: DatabaseSync };

export async function getDb(): Promise<DatabaseSync> {
  if (g.__imyongDb) return g.__imyongDb;
  const { DatabaseSync } = await import("node:sqlite");
  const file = path.resolve(/*turbopackIgnore: true*/ dataDir(), getEnv().DATABASE_PATH ?? "app.db");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;`);
  migrate(db);
  g.__imyongDb = db;
  return db;
}

/** 앱 자체 표 (better-auth 표는 auth.ts에서 만듦) */
export function migrate(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS usage (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      kind TEXT NOT NULL,           -- analyze | practice | check
      engine TEXT NOT NULL,         -- gemini | chatgpt | openai | anthropic | xai
      paid_by TEXT NOT NULL,        -- server | user-plan
      model TEXT,
      status TEXT NOT NULL DEFAULT 'running',  -- running | done | error
      prompt_tokens INTEGER,
      output_tokens INTEGER,
      cost_usd REAL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS usage_user_day ON usage (user_id, kind, created_at);
    CREATE INDEX IF NOT EXISTS usage_month ON usage (paid_by, created_at);
  `);
}
