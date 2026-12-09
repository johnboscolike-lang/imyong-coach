import "server-only";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import QRCode from "qrcode";
import { dataDir } from "@/lib/server/paths";
import { log } from "@/lib/server/log";
import { phonePage } from "@/lib/server/companionPage";

/**
 * 휴대폰 연결 (같은 Wi-Fi) — PC 앱이 집 안 네트워크에만 작은 서버를 열고, 휴대폰이 QR로 접속해
 * 답변 영상·녹음·사진을 PC로 바로 보냅니다. 분석·피드백은 PC 화면에서.
 *
 * 보안
 *  - 기본은 꺼짐. 켜면 PC의 사설 네트워크 주소(192.168.x 등)에만 열고, 앱 본체 서버(127.0.0.1)와는 따로 동작
 *    (휴대폰은 AI 키·기록·설정에 접근할 수 없음 — 이 서버에는 업로드 기능만 있음)
 *  - QR 안의 1회용 연결 코드(10분 만료, 한 번 쓰면 새 코드) → 휴대폰에 세션 쿠키(2시간, HttpOnly·SameSite=Strict, 연결한 주소에서만)
 *  - 연결 시도는 IP마다 분당 10회까지. PC 화면에서 연결된 휴대폰을 보고 끊을 수 있음
 * 카메라: 휴대폰 브라우저는 https가 아니면 화면 안 녹화(getUserMedia)를 막으므로, 인증서 설치 대신
 *   <input type="file" capture>로 휴대폰 기본 카메라·녹음 앱을 엽니다(가장 쉬움, https 불필요).
 */

export const PAIR_TTL_MS = 10 * 60_000;
export const SESSION_TTL_MS = 2 * 3_600_000;
export const CHUNK_BYTES = 4 * 1024 * 1024;
export const MAX_UPLOAD_BYTES = 1.5 * 1024 * 1024 * 1024;
/** 동시에 받는 중인 업로드(기기당) · 받는 중 + 받은 파일 전체 용량 상한 (디스크 채우기 방지) */
export const MAX_PENDING_PER_DEVICE = 3;
export const MAX_TOTAL_BYTES = 6 * 1024 * 1024 * 1024;
const INBOX_LIMIT = 30;
/** 기기당 아직 PC에서 가져가지 않은 파일 수 상한 (다른 휴대폰의 파일을 밀어내지 않도록) */
const MAX_UNTAKEN_PER_DEVICE = 10;
/** 조각이 10분 동안 안 오면 그 업로드는 버림 */
const UPLOAD_IDLE_MS = 10 * 60_000;

/** 받는 형식 (정확한 값만 — 매개변수·SVG 등은 거부) */
export const ALLOWED_MIME: Record<InboxKind, string[]> = {
  video: ["video/mp4", "video/quicktime", "video/webm", "video/3gpp", "video/x-matroska"],
  audio: ["audio/mp4", "audio/x-m4a", "audio/m4a", "audio/aac", "audio/mpeg", "audio/wav", "audio/x-wav", "audio/webm", "audio/ogg", "audio/amr", "audio/3gpp"],
  photo: ["image/jpeg", "image/png", "image/heic", "image/heif", "image/webp"],
};
const PREFERRED_PORT = 3939;

export type InboxKind = "video" | "audio" | "photo";

export interface Device {
  id: string;
  name: string;
  /** 연결한 휴대폰의 주소 — 세션은 이 주소에서만 통함 (PC 화면에 표시해 모르는 기기를 알아보게) */
  ip: string;
  pairedAt: number;
  lastSeen: number;
}

export interface InboxItem {
  id: string;
  kind: InboxKind;
  name: string;
  mime: string;
  size: number;
  receivedAt: number;
  deviceId: string;
  /** PC에서 가져가(분석 준비·문제지 첨부) 처리했는지 */
  taken: boolean;
}

interface Upload {
  deviceId: string;
  name: string;
  mime: string;
  kind: InboxKind;
  size: number;
  received: number;
  nextIndex: number;
  file: string;
  lastChunkAt: number;
}

interface State {
  server: http.Server | null;
  host: string | null;
  port: number | null;
  pairing: { token: string; expiresAt: number } | null;
  sessions: Map<string, { deviceId: string; ip: string; expiresAt: number }>;
  devices: Map<string, Device>;
  inbox: InboxItem[];
  uploads: Map<string, Upload>;
  attempts: Map<string, number[]>;
}

const g = globalThis as unknown as { __imyongCompanion?: State };
export const state: State = (g.__imyongCompanion ??= {
  server: null,
  host: null,
  port: null,
  pairing: null,
  sessions: new Map(),
  devices: new Map(),
  inbox: [],
  uploads: new Map(),
  attempts: new Map(),
});

const inboxDir = () => path.join(/*turbopackIgnore: true*/ dataDir(), "phone-inbox");
const token = (bytes = 24) => crypto.randomBytes(bytes).toString("base64url");

/** 사설 네트워크(집·학교 Wi-Fi) IPv4 주소 — 공인 IP에는 열지 않음 */
export function isPrivateIPv4(ip: string): boolean {
  return /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
}

export function lanAddress(ifaces: NodeJS.Dict<os.NetworkInterfaceInfo[]> = os.networkInterfaces()): string | null {
  const all = Object.values(ifaces).flat().filter((i): i is os.NetworkInterfaceInfo => Boolean(i));
  const v4 = all.filter((i) => i.family === "IPv4" && !i.internal && isPrivateIPv4(i.address)).map((i) => i.address);
  return v4.find((a) => a.startsWith("192.168.")) ?? v4[0] ?? null;
}

export function pairingUrl(): string | null {
  if (!state.server || !state.pairing) return null;
  return `http://${state.host}:${state.port}/p/${state.pairing.token}`;
}

export function newPairing(now = Date.now()) {
  state.pairing = { token: token(), expiresAt: now + PAIR_TTL_MS };
}

/** 연결 시도 제한 (IP마다 분당 10회) */
export function pairAllowed(ip: string, now = Date.now()): boolean {
  const recent = (state.attempts.get(ip) ?? []).filter((t) => now - t < 60_000);
  recent.push(now);
  state.attempts.set(ip, recent);
  return recent.length <= 10;
}

/** QR 코드로 연결: 코드가 맞고 만료 전이면 새 기기 세션 (코드는 한 번 쓰면 새로 만듦) */
export function pair(code: string, deviceName: string, ip: string, now = Date.now()): string | null {
  const p = state.pairing;
  if (!p || now > p.expiresAt) return null;
  const a = Buffer.from(code);
  const b = Buffer.from(p.token);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  newPairing(now);
  const deviceId = token(9);
  const sessionId = token(32);
  state.devices.set(deviceId, { id: deviceId, name: deviceName, ip, pairedAt: now, lastSeen: now });
  state.sessions.set(sessionId, { deviceId, ip, expiresAt: now + SESSION_TTL_MS });
  return sessionId;
}

export function deviceOf(sessionId: string | null | undefined, ip: string, now = Date.now()): Device | null {
  if (!sessionId) return null;
  const s = state.sessions.get(sessionId);
  // 쿠키를 엿본 다른 기기가 쓰지 못하게, 연결한 주소에서 온 요청만
  if (!s || now > s.expiresAt || s.ip !== ip) return null;
  const d = state.devices.get(s.deviceId);
  if (d) d.lastSeen = now;
  return d ?? null;
}

export function revokeDevice(deviceId: string) {
  state.devices.delete(deviceId);
  for (const [sid, s] of state.sessions) if (s.deviceId === deviceId) state.sessions.delete(sid);
  for (const [id, u] of state.uploads) if (u.deviceId === deviceId) dropUpload(id);
}

function dropUpload(id: string) {
  const u = state.uploads.get(id);
  state.uploads.delete(id);
  if (u) fs.rmSync(u.file, { force: true });
}

/** 받는 중 + 아직 가져가지 않은 파일 용량 (가져간 파일은 바로 지우므로 셈하지 않음) */
const usedBytes = () =>
  [...state.uploads.values()].reduce((n, u) => n + u.size, 0) + state.inbox.filter((i) => !i.taken).reduce((n, i) => n + i.size, 0);

/** PC가 파일을 가져감 → 디스크에서 지우고 목록에는 '가져감'으로만 남김 */
export function markTaken(id: string) {
  const item = state.inbox.find((i) => i.id === id);
  if (!item) return;
  item.taken = true;
  fs.rmSync(path.join(inboxDir(), `${id}.bin`), { force: true });
}

/* ── 조각 업로드 (휴대폰 → PC, 이어 올리기·다시 시도) ── */


/** 오래 멈춘 업로드 버리기 */
export function dropStaleUploads(now = Date.now()) {
  for (const [id, u] of state.uploads) if (now - u.lastChunkAt > UPLOAD_IDLE_MS) dropUpload(id);
}

export function startUpload(
  deviceId: string,
  meta: { name: unknown; mime: unknown; size: unknown; kind: unknown },
  now = Date.now(),
): { uploadId: string; chunkSize: number } | { error: string } {
  dropStaleUploads(now);
  const kind = meta.kind as InboxKind;
  const mime = String(meta.mime ?? "");
  const size = Number(meta.size);
  if (!ALLOWED_MIME[kind]) return { error: "보낼 수 없는 종류예요." };
  if (!ALLOWED_MIME[kind].includes(mime)) return { error: "이 파일 형식은 보낼 수 없어요(영상 mp4·mov, 녹음 m4a·mp3, 사진 jpg·png)." };
  if (!Number.isFinite(size) || size <= 0 || size > MAX_UPLOAD_BYTES) return { error: "파일이 너무 커요(1.5GB 이하)." };
  if ([...state.uploads.values()].filter((u) => u.deviceId === deviceId).length >= MAX_PENDING_PER_DEVICE) {
    return { error: "보내는 중인 파일이 너무 많아요. 끝난 뒤 다시 보내 주세요." };
  }
  if (state.inbox.filter((i) => i.deviceId === deviceId && !i.taken).length >= MAX_UNTAKEN_PER_DEVICE) {
    return { error: "PC에서 아직 열지 않은 파일이 많아요. PC 화면에서 먼저 가져간 뒤 보내 주세요." };
  }
  if (usedBytes() + size > MAX_TOTAL_BYTES) return { error: "PC에 받아 둔 파일이 너무 많아요. PC 화면에서 정리한 뒤 보내 주세요." };
  fs.mkdirSync(inboxDir(), { recursive: true });
  const uploadId = token(12);
  const file = path.join(inboxDir(), `${uploadId}.part`);
  fs.writeFileSync(file, "", { mode: 0o600 });
  state.uploads.set(uploadId, { deviceId, name: String(meta.name ?? "phone").slice(0, 120), mime, kind, size, received: 0, nextIndex: 0, file, lastChunkAt: now });
  return { uploadId, chunkSize: CHUNK_BYTES };
}

/** 조각 받기: 같은 조각을 다시 보내면(연결 끊김 뒤 재시도) 그대로 성공, 순서가 틀리면 다음에 보낼 번호를 알려 줌 */
export function putChunk(deviceId: string, uploadId: string, index: number, data: Buffer): { next: number } | { error: string; next?: number; status: number } {
  const u = state.uploads.get(uploadId);
  if (!u || u.deviceId !== deviceId) return { error: "업로드를 찾지 못했어요.", status: 404 };
  if (index < u.nextIndex) return { next: u.nextIndex };
  if (index > u.nextIndex) return { error: "조각 순서가 맞지 않아요.", next: u.nextIndex, status: 409 };
  if (data.length === 0 || data.length > CHUNK_BYTES || u.received + data.length > u.size) return { error: "조각 크기가 맞지 않아요.", status: 400 };
  fs.appendFileSync(u.file, data);
  u.lastChunkAt = Date.now();
  u.received += data.length;
  u.nextIndex += 1;
  return { next: u.nextIndex };
}

export function finishUpload(deviceId: string, uploadId: string, now = Date.now()): { item: InboxItem } | { error: string; status: number } {
  const u = state.uploads.get(uploadId);
  if (!u || u.deviceId !== deviceId) return { error: "업로드를 찾지 못했어요.", status: 404 };
  if (u.received !== u.size) return { error: `아직 다 오지 않았어요 (${u.received}/${u.size}).`, status: 409 };
  state.uploads.delete(uploadId);
  const item: InboxItem = { id: uploadId, kind: u.kind, name: u.name, mime: u.mime, size: u.size, receivedAt: now, deviceId, taken: false };
  fs.renameSync(u.file, path.join(inboxDir(), `${uploadId}.bin`));
  state.inbox.unshift(item);
  // 너무 많으면 PC에서 이미 가져간 오래된 파일만 지움 (가져가지 않은 파일은 지우지 않음)
  while (state.inbox.length > INBOX_LIMIT) {
    const idx = state.inbox.findLastIndex((i) => i.taken);
    if (idx < 0) break;
    const [old] = state.inbox.splice(idx, 1);
    fs.rmSync(path.join(inboxDir(), `${old.id}.bin`), { force: true });
  }
  log.info("companion.received", { kind: item.kind, size: item.size });
  return { item };
}

export const inboxFile = (id: string) => (/^[\w-]{16}$/.test(id) ? path.join(inboxDir(), `${id}.bin`) : null);

/* ── LAN 서버 ── */

const SESSION_COOKIE = "ic_phone";
const cookieOf = (req: http.IncomingMessage) => (req.headers.cookie ?? "").split(/;\s*/).find((c) => c.startsWith(`${SESSION_COOKIE}=`))?.slice(SESSION_COOKIE.length + 1);

function send(res: http.ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) {
  const isHtml = typeof body === "string";
  res.writeHead(status, {
    "Content-Type": isHtml ? "text/html; charset=utf-8" : "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Frame-Options": "DENY",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    ...(isHtml ? { "Content-Security-Policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src blob: data:; connect-src 'self'; form-action 'none'; base-uri 'none'" } : {}),
    ...headers,
  });
  res.end(isHtml ? body : JSON.stringify(body));
}

async function readBody(req: http.IncomingMessage, limit: number): Promise<Buffer | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > limit) return null;
    chunks.push(c as Buffer);
  }
  return Buffer.concat(chunks);
}

export async function handleLan(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
  const url = new URL(req.url ?? "/", "http://lan");
  const ip = req.socket.remoteAddress?.replace(/^::ffff:/, "") ?? "?";
  const pairMatch = url.pathname.match(/^\/p\/([\w-]{20,64})$/);
  if (req.method === "GET" && pairMatch) {
    if (!pairAllowed(ip)) return send(res, 429, phonePage({ state: "error", message: "연결 시도가 너무 많아요. 1분 뒤 다시 QR을 찍어 주세요." }));
    const ua = String(req.headers["user-agent"] ?? "");
    const name = /iPhone|iPad/.test(ua) ? "아이폰" : /Android/.test(ua) ? "안드로이드 폰" : "휴대폰";
    const sid = pair(pairMatch[1], name, ip);
    if (!sid) return send(res, 403, phonePage({ state: "error", message: "연결 코드가 만료되었거나 이미 쓰였어요. PC 화면의 새 QR을 찍어 주세요." }));
    log.info("companion.paired", { device: name });
    return send(res, 302, "", { Location: "/", "Set-Cookie": `${SESSION_COOKIE}=${sid}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_TTL_MS / 1000}` });
  }

  const device = deviceOf(cookieOf(req), ip);
  if (req.method === "GET" && url.pathname === "/") {
    return send(res, device ? 200 : 403, phonePage(device ? { state: "ready", device: device.name } : { state: "error", message: "먼저 PC 화면의 '휴대폰 연결' QR을 휴대폰 카메라로 찍어 주세요." }));
  }
  if (!device) return send(res, 401, { error: "연결이 끊겼어요. PC 화면의 QR을 다시 찍어 주세요." });
  // 상태를 바꾸는 요청은 이 페이지에서 보낸 것만 (다른 사이트의 요청 차단)
  const origin = req.headers.origin;
  if (req.method !== "GET" && origin && origin !== `http://${req.headers.host}`) return send(res, 403, { error: "다른 사이트에서 보낸 요청은 받지 않아요." });

  if (req.method === "POST" && url.pathname === "/api/upload") {
    const body = await readBody(req, 4096);
    let meta: Record<string, unknown> = {};
    try {
      meta = JSON.parse(String(body ?? "{}"));
    } catch {
      /* 아래에서 거부 */
    }
    const r = startUpload(device.id, meta as { name: unknown; mime: unknown; size: unknown; kind: unknown });
    return send(res, "error" in r ? 400 : 200, r);
  }
  const chunk = url.pathname.match(/^\/api\/upload\/([\w-]{16})\/(\d{1,6})$/);
  if (req.method === "PUT" && chunk) {
    const data = await readBody(req, CHUNK_BYTES);
    if (!data) return send(res, 413, { error: "조각이 너무 커요." });
    const r = putChunk(device.id, chunk[1], Number(chunk[2]), data);
    return send(res, "status" in r ? r.status : 200, r);
  }
  const done = url.pathname.match(/^\/api\/upload\/([\w-]{16})\/done$/);
  if (req.method === "POST" && done) {
    const r = finishUpload(device.id, done[1]);
    return send(res, "status" in r ? r.status : 200, "status" in r ? r : { id: r.item.id });
  }
  if (req.method === "GET" && url.pathname === "/api/items") {
    return send(res, 200, { items: state.inbox.filter((i) => i.deviceId === device.id).map(({ id, kind, name, size, taken, receivedAt }) => ({ id, kind, name, size, taken, receivedAt })) });
  }
  return send(res, 404, { error: "없는 주소예요." });
}

let starting: Promise<{ ok: true } | { ok: false; error: string }> | null = null;

/** 휴대폰 연결 켜기: 사설 네트워크 주소에만 열기 (동시에 눌러도 서버는 하나만) */
export function enableCompanion(): Promise<{ ok: true } | { ok: false; error: string }> {
  starting ??= startCompanion().finally(() => {
    starting = null;
  });
  return starting;
}

async function startCompanion(): Promise<{ ok: true } | { ok: false; error: string }> {
  if (state.server) {
    if (!state.pairing || Date.now() > state.pairing.expiresAt) newPairing();
    return { ok: true };
  }
  // 지난 실행에서 남은 파일 정리 (받은 목록은 메모리에만 있으므로 이전 파일은 아무도 쓰지 않음)
  if (state.inbox.length === 0 && state.uploads.size === 0) fs.rmSync(inboxDir(), { recursive: true, force: true });
  const host = lanAddress();
  if (!host) return { ok: false, error: "Wi-Fi(사설 네트워크) 주소를 찾지 못했어요. PC가 와이파이나 공유기에 연결되어 있는지 확인하세요." };
  const server = http.createServer((req, res) => {
    handleLan(req, res).catch((err) => {
      log.error("companion.request_failed", { err });
      if (!res.headersSent) send(res, 500, { error: "PC에서 처리하지 못했어요. 다시 시도해 주세요." });
    });
  });
  server.requestTimeout = 5 * 60_000;
  const listen = (port: number) =>
    new Promise<number>((resolve, reject) => {
      server.once("error", reject);
      server.listen(port, host, () => {
        server.off("error", reject);
        resolve((server.address() as { port: number }).port);
      });
    });
  try {
    state.port = await listen(PREFERRED_PORT).catch(() => listen(0));
  } catch (err) {
    log.error("companion.listen_failed", { err });
    return { ok: false, error: "휴대폰 연결용 서버를 열지 못했어요. 방화벽 설정을 확인하세요." };
  }
  state.server = server;
  state.host = host;
  newPairing();
  log.info("companion.enabled", { host, port: state.port });
  return { ok: true };
}

export async function disableCompanion() {
  const s = state.server;
  state.server = null;
  state.pairing = null;
  state.sessions.clear();
  state.devices.clear();
  for (const id of [...state.uploads.keys()]) dropUpload(id);
  if (s) await new Promise<void>((r) => s.close(() => r()));
  log.info("companion.disabled");
}

export async function companionStatus() {
  const url = pairingUrl();
  return {
    enabled: Boolean(state.server),
    url,
    qrSvg: url ? await QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M" }) : null,
    expiresAt: state.pairing?.expiresAt ?? null,
    devices: [...state.devices.values()],
    inbox: state.inbox,
  };
}
