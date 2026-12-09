import "server-only";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { dataDir } from "@/lib/server/paths";

/**
 * 자격 증명(OAuth 토큰) 파일 암호화 저장: AES-256-GCM.
 * 키: APP_SECRET이 있으면 그것에서 만들고, 데스크톱 앱이면 IMYONG_SECRET_KEY(Electron이 OS 보안 저장소 safeStorage로
 * 보호하는 키)를 쓰고, 그 밖(local)은 데이터 폴더의 secret.key를 한 번 만들어 씀(권한 0600).
 * 같은 폴더에 키가 있으므로 '컴퓨터를 가진 사람'으로부터 지키는 것은 아니고, 토큰 파일만 따로 복사·동기화·백업돼
 * 새는 경우를 막습니다. 파일은 항상 원자적으로(임시 파일 → 이름 바꾸기) 0600으로 씁니다.
 */


function keyFrom(secret: string | undefined, dir: string): Buffer {
  if (secret) return crypto.createHash("sha256").update(`imyong-coach:secretbox:${secret}`).digest();
  const file = path.join(dir, "secret.key");
  try {
    return Buffer.from(fs.readFileSync(file, "utf8").trim(), "base64");
  } catch {
    const key = crypto.randomBytes(32);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, key.toString("base64"), { mode: 0o600, flag: "wx" });
    return key;
  }
}

export function seal(value: unknown, key: Buffer): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return JSON.stringify({ v: 1, iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64"), data: body.toString("base64") });
}

export function open<T>(sealed: string, key: Buffer): T {
  const box = JSON.parse(sealed) as { v: number; iv: string; tag: string; data: string };
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(box.iv, "base64"));
  decipher.setAuthTag(Buffer.from(box.tag, "base64"));
  const text = Buffer.concat([decipher.update(Buffer.from(box.data, "base64")), decipher.final()]).toString("utf8");
  return JSON.parse(text) as T;
}

/** 암호화된 JSON 파일 하나 (없거나 읽지 못하면 null) */
export function sealedFile<T>(name: string, opts: { dir?: string; secret?: string } = {}) {
  const dir = opts.dir ?? dataDir();
  const file = path.join(/*turbopackIgnore: true*/ dir, name);
  const key = () => keyFrom(opts.secret || process.env.APP_SECRET?.trim() || process.env.IMYONG_SECRET_KEY?.trim() || undefined, dir);
  return {
    read(): T | null {
      try {
        return open<T>(fs.readFileSync(file, "utf8"), key());
      } catch {
        return null;
      }
    },
    write(value: T) {
      fs.mkdirSync(dir, { recursive: true });
      const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
      fs.writeFileSync(tmp, seal(value, key()), { mode: 0o600 });
      fs.renameSync(tmp, file);
    },
    remove() {
      fs.rmSync(file, { force: true });
    },
  };
}
