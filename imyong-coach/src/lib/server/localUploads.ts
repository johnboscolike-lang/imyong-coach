import "server-only";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type { UploadedFileInfo } from "@/lib/gemini/events";
import { dataDir } from "@/lib/server/paths";

/**
 * Gemini 키 없이 OpenRouter로만 분석할 때: 분석용 압축 영상을 이 서버에 잠시(24시간) 보관합니다.
 * (Gemini Files API 대신. 인식할 때 OpenRouter의 영상 모델로 보냄)
 */
const TTL_MS = 24 * 3_600_000;
const ID_RE = /^local:\/\/([0-9a-f-]{36})$/;
const dir = () => path.join(/*turbopackIgnore: true*/ dataDir(), "uploads");

export const isLocalUpload = (uri: string) => ID_RE.test(uri);

export async function saveLocalUpload(file: File, now = Date.now()): Promise<UploadedFileInfo> {
  await fs.mkdir(dir(), { recursive: true });
  // 오래된 파일 정리
  for (const name of await fs.readdir(dir()).catch(() => [] as string[])) {
    const f = path.join(dir(), name);
    const st = await fs.stat(f).catch(() => null);
    if (st && now - st.mtimeMs > TTL_MS) await fs.unlink(f).catch(() => undefined);
  }
  const id = crypto.randomUUID();
  await fs.writeFile(path.join(dir(), `${id}.bin`), Buffer.from(await file.arrayBuffer()), { mode: 0o600 });
  return { name: `local/${id}`, uri: `local://${id}`, mimeType: file.type || "video/mp4", expiresAt: new Date(now + TTL_MS).toISOString() };
}

/** 보관한 영상 (없거나 만료면 null) */
export async function readLocalUpload(uri: string): Promise<Buffer | null> {
  const m = uri.match(ID_RE);
  if (!m) return null;
  return fs.readFile(path.join(dir(), `${m[1]}.bin`)).catch(() => null);
}
