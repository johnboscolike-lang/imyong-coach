// 휴대폰 연결(같은 Wi-Fi): 1회용 QR 코드·세션·연결 제한·조각 업로드(재시도·순서)·LAN 서버 동작
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { importApp } from "../e2e/lib/load-ts.mjs";

process.env.IMYONG_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "imyong-phone-"));
const c = await importApp("src/lib/server/companion.ts");

test("사설 네트워크 주소만 고름 (공인 IP에는 열지 않음)", () => {
  assert.ok(c.isPrivateIPv4("192.168.0.12") && c.isPrivateIPv4("10.1.2.3") && c.isPrivateIPv4("172.20.1.1"));
  assert.ok(!c.isPrivateIPv4("8.8.8.8") && !c.isPrivateIPv4("172.32.0.1") && !c.isPrivateIPv4("127.0.0.1"));
  const ifaces = {
    lo0: [{ family: "IPv4", address: "127.0.0.1", internal: true }],
    utun: [{ family: "IPv4", address: "100.64.0.2", internal: false }],
    en1: [{ family: "IPv4", address: "10.0.0.5", internal: false }],
    en0: [{ family: "IPv4", address: "192.168.1.20", internal: false }],
  };
  assert.equal(c.lanAddress(ifaces), "192.168.1.20");
  assert.equal(c.lanAddress({ lo0: ifaces.lo0, utun: ifaces.utun }), null);
});

test("QR 연결 코드: 1회용·10분 만료·틀린 코드 거부, 끊으면 세션도 사라짐", () => {
  const t0 = 1_800_000_000_000;
  c.newPairing(t0);
  const code = c.state.pairing.token;
  assert.equal(c.pair("wrong-code-wrong-code-xx", "폰", "192.168.0.7", t0), null);
  const sid = c.pair(code, "아이폰", "192.168.0.7", t0 + 1000);
  assert.ok(sid);
  assert.notEqual(c.state.pairing.token, code, "한 번 쓰면 새 코드");
  assert.equal(c.pair(code, "다른 폰", "192.168.0.8", t0 + 2000), null, "같은 코드 재사용 불가");
  const dev = c.deviceOf(sid, "192.168.0.7", t0 + 3000);
  assert.equal(dev.name, "아이폰");
  assert.equal(c.deviceOf(sid, "192.168.0.66", t0 + 3000), null, "다른 주소에서 같은 쿠키로는 안 됨");
  c.newPairing(t0);
  assert.equal(c.pair(c.state.pairing.token, "폰", "192.168.0.7", t0 + c.PAIR_TTL_MS + 1), null, "만료");
  c.revokeDevice(dev.id);
  assert.equal(c.deviceOf(sid, "192.168.0.7", t0 + 4000), null, "연결 끊기");
  assert.equal(c.deviceOf("nope", "192.168.0.7", t0), null);
});

test("연결 시도 제한: IP마다 분당 10회", () => {
  const t0 = 1_900_000_000_000;
  for (let i = 0; i < 10; i++) assert.ok(c.pairAllowed("192.168.0.99", t0 + i));
  assert.ok(!c.pairAllowed("192.168.0.99", t0 + 20));
  assert.ok(c.pairAllowed("192.168.0.99", t0 + 61_000));
});

test("조각 업로드: 종류·크기 검사, 같은 조각 다시 보내기 OK, 순서 틀리면 다음 번호 안내, 다 와야 마무리", () => {
  assert.ok("error" in c.startUpload("d1", { name: "x", mime: "text/plain", size: 10, kind: "video" }));
  assert.ok("error" in c.startUpload("d1", { name: "x", mime: "video/mp4", size: 2e10, kind: "video" }));
  assert.ok("error" in c.startUpload("d1", { name: "x.svg", mime: "image/svg+xml", size: 10, kind: "photo" }), "SVG 거부");
  assert.ok("error" in c.startUpload("d1", { name: "x", mime: "video/mp4; codecs=x", size: 10, kind: "video" }), "매개변수 붙은 형식 거부");
  const { uploadId } = c.startUpload("d1", { name: "답변.mp4", mime: "video/mp4", size: 10, kind: "video" });
  assert.deepEqual(c.putChunk("d2", uploadId, 0, Buffer.from("hello")).status, 404, "다른 기기는 못 씀");
  assert.deepEqual(c.putChunk("d1", uploadId, 0, Buffer.from("hello")), { next: 1 });
  assert.deepEqual(c.putChunk("d1", uploadId, 0, Buffer.from("hello")), { next: 1 }, "재시도는 그대로 성공");
  assert.equal(c.putChunk("d1", uploadId, 3, Buffer.from("x")).next, 1, "순서가 틀리면 다음 번호");
  assert.equal(c.finishUpload("d1", uploadId).status, 409, "아직 다 안 옴");
  c.putChunk("d1", uploadId, 1, Buffer.from("world"));
  const { item } = c.finishUpload("d1", uploadId);
  assert.equal(item.size, 10);
  assert.equal(fs.readFileSync(c.inboxFile(item.id), "utf8"), "helloworld");
  assert.equal(c.state.inbox[0].id, item.id);
  c.markTaken(item.id);
  assert.ok(!fs.existsSync(c.inboxFile(item.id)), "PC가 가져간 파일은 바로 지움");
  assert.equal(c.state.inbox[0].taken, true);
  const ids = [0, 1, 2].map(() => c.startUpload("d9", { name: "a", mime: "audio/mp4", size: 5, kind: "audio" }).uploadId);
  assert.ok(ids.every(Boolean));
  assert.match(c.startUpload("d9", { name: "a", mime: "audio/mp4", size: 5, kind: "audio" }).error, /너무 많아요/, "기기당 동시 업로드 제한");
  c.dropStaleUploads(Date.now() + 11 * 60_000);
  assert.equal([...c.state.uploads.values()].filter((u) => u.deviceId === "d9").length, 0, "10분 멈춘 업로드는 버림");
  c.startUpload("d9", { name: "a", mime: "audio/mp4", size: 5, kind: "audio" });
  c.revokeDevice("d9");
  assert.equal([...c.state.uploads.values()].filter((u) => u.deviceId === "d9").length, 0, "끊으면 받는 중이던 조각도 지움");
});

test("LAN 서버: QR → 쿠키 → 휴대폰 화면 → 다른 사이트 차단 → 4MB 조각 업로드", async () => {
  const server = http.createServer((req, res) => void c.handleLan(req, res));
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    let r = await fetch(`${base}/`);
    assert.equal(r.status, 403);
    assert.match(await r.text(), /QR을 휴대폰 카메라로 찍어/);
    c.newPairing();
    r = await fetch(`${base}/p/${c.state.pairing.token}`, { redirect: "manual", headers: { "User-Agent": "Mozilla/5.0 (Linux; Android 15)" } });
    assert.equal(r.status, 302);
    const cookie = r.headers.get("set-cookie");
    assert.match(cookie, /HttpOnly; SameSite=Strict/);
    const jar = cookie.split(";")[0];
    r = await fetch(`${base}/`, { headers: { Cookie: jar } });
    const html = await r.text();
    assert.equal(r.status, 200);
    assert.match(html, /답변 영상 찍기/);
    assert.match(html, /capture="user"/);
    assert.match(html, /안드로이드 폰 연결됨/);
    assert.match(r.headers.get("content-security-policy"), /default-src 'none'/);

    r = await fetch(`${base}/api/upload`, { method: "POST", headers: { Cookie: jar, Origin: "https://evil.example", "Content-Type": "application/json" }, body: "{}" });
    assert.equal(r.status, 403, "다른 사이트 요청 차단");
    r = await fetch(`${base}/api/upload`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    assert.equal(r.status, 401, "쿠키 없으면 거부");

    const data = Buffer.alloc(9 * 1024 * 1024, 7);
    r = await fetch(`${base}/api/upload`, {
      method: "POST",
      headers: { Cookie: jar, Origin: base, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "답변.mp4", mime: "video/mp4", size: data.length, kind: "video" }),
    });
    const { uploadId, chunkSize } = await r.json();
    assert.equal(chunkSize, 4 * 1024 * 1024);
    for (let i = 0; i * chunkSize < data.length; i++) {
      r = await fetch(`${base}/api/upload/${uploadId}/${i}`, { method: "PUT", headers: { Cookie: jar, Origin: base }, body: data.subarray(i * chunkSize, (i + 1) * chunkSize) });
      assert.equal(r.status, 200);
    }
    r = await fetch(`${base}/api/upload/${uploadId}/done`, { method: "POST", headers: { Cookie: jar, Origin: base } });
    assert.equal(r.status, 200);
    r = await fetch(`${base}/api/items`, { headers: { Cookie: jar } });
    const { items } = await r.json();
    assert.equal(items[0].size, data.length);
    assert.equal(fs.statSync(c.inboxFile(items[0].id)).size, data.length);
    r = await fetch(`${base}/api/upload/${uploadId}/0`, { method: "PUT", headers: { Cookie: jar, Origin: base }, body: Buffer.alloc(5 * 1024 * 1024) });
    assert.equal(r.status, 413, "너무 큰 조각 거부");
  } finally {
    server.close();
  }
});
