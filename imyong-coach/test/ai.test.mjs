// AI 제공자 계층: SSE·채점 엔진 오류 매핑·ChatGPT 플랜(SIWC) 로그인/갱신/해제·자격 증명 암호화·2단계 합치기
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from "jose";
import { importApp } from "../e2e/lib/load-ts.mjs";

const judges = await importApp("src/lib/ai/judges.ts");
const { createChatgpt } = await importApp("src/lib/ai/chatgpt.ts");
const box = await importApp("src/lib/server/secretBox.ts");
const twoStage = await importApp("src/lib/ai/twoStage.ts");

const sse = (events, { split = 7 } = {}) => {
  const text = events.map((e) => `event: ${e.type ?? "message"}\ndata: ${JSON.stringify(e)}\n\n`).join("");
  const bytes = new TextEncoder().encode(text);
  return new ReadableStream({
    start(c) {
      for (let i = 0; i < bytes.length; i += split) c.enqueue(bytes.slice(i, i + split)); // 조각이 줄 중간에서 끊겨도
      c.close();
    },
  });
};
const sseResponse = (events) => new Response(sse(events), { status: 200, headers: { "Content-Type": "text/event-stream" } });
const jsonResponse = (status, body) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const req = (over = {}) => ({ system: "S", text: "T", attachments: [], signal: new AbortController().signal, ...over });

test("SSE: 조각난 스트림을 이벤트로", async () => {
  const out = [];
  for await (const e of judges.readSse(sse([{ type: "a", n: 1 }, { type: "b", n: 2 }], { split: 3 }))) out.push(e);
  assert.deepEqual(out.map((e) => [e.event, e.data.n]), [["a", 1], ["b", 2]]);
});

test("Responses(ChatGPT 플랜): 공식 요구대로 요청하고 글·토큰을 모음", async () => {
  let sent;
  const judge = judges.responsesJudge({
    baseUrl: "https://api.test/v1",
    token: async () => "AT",
    model: "gpt-x",
    plan: true,
    label: "ChatGPT",
    fetch: async (url, init) => {
      sent = { url, init, body: JSON.parse(init.body) };
      return sseResponse([
        { type: "response.output_text.delta", delta: '{"a":' },
        { type: "response.output_text.delta", delta: "1}" },
        { type: "response.completed", response: { usage: { input_tokens: 100, output_tokens: 30, output_tokens_details: { reasoning_tokens: 10 } } } },
      ]);
    },
  });
  let chars = 0;
  const r = await judge(req({ attachments: [{ mime: "image/png", name: "a.png", base64: "AAA" }, { mime: "application/pdf", name: "q.pdf", base64: "BBB" }], onChars: (n) => (chars = n) }));
  assert.equal(r.text, '{"a":1}');
  assert.deepEqual(r.usage, { prompt: 100, output: 20, thoughts: 10, total: 130 });
  assert.equal(chars, 7);
  assert.equal(sent.url, "https://api.test/v1/responses");
  assert.equal(sent.init.headers.Authorization, "Bearer AT");
  assert.equal(sent.body.store, false);
  assert.equal(sent.body.stream, true);
  for (const banned of ["max_output_tokens", "temperature", "metadata", "user", "previous_response_id"]) assert.ok(!(banned in sent.body), banned);
  assert.equal(sent.body.instructions, "S");
  const content = sent.body.input[0].content;
  assert.deepEqual(content.map((c) => c.type), ["input_text", "input_image", "input_file"]);
  assert.equal(content[1].image_url, "data:image/png;base64,AAA");
  assert.equal(content[2].file_data, "data:application/pdf;base64,BBB");
});

test("Responses: ChatGPT 플랜 한도·자격·혼잡 오류를 안내 코드로", async () => {
  const run = (res) => judges.responsesJudge({ baseUrl: "x", token: async () => "t", model: "m", plan: true, label: "ChatGPT", fetch: async () => res })(req());
  await assert.rejects(run(jsonResponse(429, { error: { code: "subscription_sharing_usage_limit_exceeded" } })), (e) => e.code === "PLAN_LIMIT");
  await assert.rejects(run(jsonResponse(403, { error: { code: "subscription_sharing_user_not_eligible" } })), (e) => e.code === "PLAN_UNAVAILABLE");
  await assert.rejects(run(jsonResponse(401, { detail: "nope" })), (e) => e.code === "PLAN_UNAVAILABLE");
  await assert.rejects(run(jsonResponse(503, { error: { code: "subscription_sharing_usage_unavailable" } })), (e) => e.code === "SERVER_BUSY");
  await assert.rejects(run(jsonResponse(400, { error: { code: "subscription_sharing_unsupported_capability", param: "input" } })), (e) => e.code === "BAD_REQUEST" && /input/.test(e.message));
  // 스트림이 열린 뒤 실패 (한도 도달)
  await assert.rejects(run(sseResponse([{ type: "response.failed", response: { error: { code: "subscription_sharing_usage_limit_exceeded" } } }])), (e) => e.code === "PLAN_LIMIT");
  // 끝 표시 없이 끊김
  await assert.rejects(run(sseResponse([{ type: "response.output_text.delta", delta: "{" }])), (e) => e.code === "TRUNCATED");
  // API 키 경로: 401은 키 오류
  const keyed = judges.responsesJudge({ baseUrl: "x", token: async () => "k", model: "m", plan: false, label: "OpenAI", fetch: async () => jsonResponse(401, {}) });
  await assert.rejects(keyed(req()), (e) => e.code === "INVALID_KEY");
  // 다시 시도: 혼잡만, 플랜 한도는 바로 안내
  const { GeminiError } = await importApp("src/lib/gemini/server/errors.ts");
  assert.equal(judges.judgeRetryDelay(new GeminiError("SERVER_BUSY", ""), 1), 5000);
  assert.equal(judges.judgeRetryDelay(new GeminiError("PLAN_LIMIT", ""), 1), null);
});

test("Claude: 스트림 글·토큰, 출력 상한에서 잘림 감지", async () => {
  let body;
  const ok = judges.anthropicJudge({
    baseUrl: "https://a.test",
    apiKey: "K",
    model: "claude-x",
    fetch: async (_u, init) => {
      body = JSON.parse(init.body);
      return sseResponse([
        { type: "message_start", message: { usage: { input_tokens: 50 } } },
        { type: "content_block_delta", delta: { type: "text_delta", text: "{}" } },
        { type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 5 } },
      ]);
    },
  });
  const r = await ok(req({ attachments: [{ mime: "application/pdf", name: "q.pdf", base64: "B" }] }));
  assert.equal(r.text, "{}");
  assert.equal(r.usage.total, 55);
  assert.equal(body.messages[0].content[0].type, "document");
  const cut = judges.anthropicJudge({ baseUrl: "x", apiKey: "K", model: "m", fetch: async () => sseResponse([{ type: "message_delta", delta: { stop_reason: "max_tokens" }, usage: { output_tokens: 1 } }]) });
  await assert.rejects(cut(req()), (e) => e.code === "TRUNCATED");
});

test("자격 증명 암호화: 다른 키·변조는 열리지 않고 파일은 0600", () => {
  const key = crypto.randomBytes(32);
  const sealed = box.seal({ a: 1 }, key);
  assert.deepEqual(box.open(sealed, key), { a: 1 });
  assert.throws(() => box.open(sealed, crypto.randomBytes(32)));
  const t = JSON.parse(sealed);
  t.data = Buffer.from("tampered").toString("base64");
  assert.throws(() => box.open(JSON.stringify(t), key));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "imyong-box-"));
  const f = box.sealedFile("c.json", { dir, secret: "s".repeat(40) });
  assert.equal(f.read(), null);
  f.write({ token: "AT" });
  assert.deepEqual(f.read(), { token: "AT" });
  assert.ok(!fs.readFileSync(path.join(dir, "c.json"), "utf8").includes("AT"), "평문으로 저장하지 않음");
  if (process.platform !== "win32") assert.equal(fs.statSync(path.join(dir, "c.json")).mode & 0o777, 0o600);
  fs.rmSync(dir, { recursive: true, force: true });
});

/* ── ChatGPT 플랜 (SIWC) ── */

const AUTH = "https://auth.test";
async function fakeOpenAI() {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256" };
  const state = { now: 1_800_000_000_000, saved: null, calls: [], refreshCount: 0, nextRefresh: null, revoked: false };
  const idToken = async (aud, nonce, sub = "user-1") =>
    new SignJWT({ email: "t@example.com", nonce }).setProtectedHeader({ alg: "RS256", kid: "k1" }).setIssuer(AUTH).setAudience(aud).setSubject(sub).setIssuedAt().setExpirationTime("1h").sign(privateKey);
  const fetchFn = async (url, init = {}) => {
    const u = String(url);
    const form = init.body ? Object.fromEntries(new URLSearchParams(init.body)) : {};
    state.calls.push({ url: u, form });
    if (u.endsWith("/.well-known/openid-configuration")) return jsonResponse(200, { revocation_endpoint: `${AUTH}/revoke` });
    if (u === `${AUTH}/revoke`) {
      state.revoked = form.token_type_hint === "refresh_token";
      return new Response("", { status: 200 });
    }
    if (u === `${AUTH}/api/accounts/oauth/token` && form.grant_type === "authorization_code") {
      return jsonResponse(200, { access_token: "AT1", refresh_token: "RT1", id_token: await idToken(form.client_id, state.pendingNonce, state.sub), expires_in: 3600, scope: state.scope ?? "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct" });
    }
    if (u === `${AUTH}/api/accounts/oauth/token` && form.grant_type === "refresh_token") {
      state.refreshCount++;
      await new Promise((r) => setTimeout(r, 10));
      if (state.nextRefresh) return state.nextRefresh;
      return jsonResponse(200, { access_token: `AT${state.refreshCount + 1}`, refresh_token: `RT${state.refreshCount + 1}`, expires_in: 3600, scope: "openid chatgpt.tokens.use.direct" });
    }
    if (u === "https://api.test/v1/models") return jsonResponse(200, { models: [{ slug: "gpt-a", display_name: "A", visibility: "list" }, { slug: "hidden", visibility: "hide" }] });
    return jsonResponse(404, {});
  };
  const client = createChatgpt({
    authBase: AUTH,
    apiBase: "https://api.test/v1",
    store: { read: () => (state.saved ? structuredClone(state.saved) : null), write: (v) => (state.saved = structuredClone(v)) },
    fetch: fetchFn,
    now: () => state.now,
    jwks: createLocalJWKSet({ keys: [jwk] }),
  });
  return { client, state };
}

const callbackFrom = (authUrl, extra = {}) => {
  const q = new URL(authUrl).searchParams;
  return new URLSearchParams({ state: q.get("state"), code: "CODE", ...extra });
};

test("ChatGPT: 첫 등록 주소는 공식 파라미터대로", async () => {
  const { client } = await fakeOpenAI();
  const url = new URL(client.startAuthorization("http://127.0.0.1:3000/api/ai/chatgpt/callback"));
  const q = url.searchParams;
  assert.equal(`${url.origin}${url.pathname}`, `${AUTH}/api/accounts/authorize`);
  assert.equal(q.get("client_id"), "dynamic_agent_client");
  assert.equal(q.get("agent_name_hint"), "imyong-coach");
  assert.match(q.get("ext_agent_host_id"), /^urn:uuid:[0-9a-f-]{36}$/);
  assert.equal(q.get("redirect_uri"), "http://127.0.0.1:3000/api/ai/chatgpt/callback");
  assert.equal(q.get("response_type"), "code");
  assert.equal(q.get("resource"), "https://api.openai.com/v1");
  assert.equal(q.get("code_challenge_method"), "S256");
  assert.ok(q.get("scope").split(" ").includes("chatgpt.tokens.use.direct"));
  assert.ok(q.get("state") && q.get("nonce") && q.get("code_challenge"));
});

test("ChatGPT: 콜백 검증 → 등록·토큰 저장 → 다시 로그인은 발급받은 client_id로", async () => {
  const { client, state } = await fakeOpenAI();
  const url = client.startAuthorization("http://127.0.0.1:3000/api/ai/chatgpt/callback");
  state.pendingNonce = new URL(url).searchParams.get("nonce");
  assert.match(await client.completeAuthorization(new URLSearchParams({ state: "forged", code: "x", client_id: "oaiapp_1" })), /만료|올바르지/);

  const url2 = client.startAuthorization("http://127.0.0.1:3000/api/ai/chatgpt/callback");
  state.pendingNonce = new URL(url2).searchParams.get("nonce");
  assert.match(await client.completeAuthorization(callbackFrom(url2)), /등록이 끝나지/, "새 등록인데 client_id가 없으면 거부");

  const url3 = client.startAuthorization("http://127.0.0.1:3000/api/ai/chatgpt/callback");
  state.pendingNonce = new URL(url3).searchParams.get("nonce");
  assert.equal(await client.completeAuthorization(callbackFrom(url3, { client_id: "oaiapp_1" })), null);
  const exchange = state.calls.find((c) => c.form.grant_type === "authorization_code");
  assert.equal(exchange.form.client_id, "oaiapp_1");
  assert.equal(exchange.form.redirect_uri, "http://127.0.0.1:3000/api/ai/chatgpt/callback");
  assert.ok(exchange.form.code_verifier);
  assert.equal(state.saved.registration.clientId, "oaiapp_1");
  assert.equal(state.saved.registration.email, "t@example.com");
  assert.equal(state.saved.tokens.refreshToken, "RT1");
  assert.equal(state.saved.pending, undefined, "state는 1회용");

  const st = await client.status();
  assert.equal(st.connected, true);
  assert.equal(st.planEnabled, true);
  assert.deepEqual(st.models, [{ slug: "gpt-a", name: "A" }]);
  assert.equal(st.model, "gpt-a");

  const again = new URL(client.startAuthorization("http://127.0.0.1:3000/api/ai/chatgpt/callback")).searchParams;
  assert.equal(again.get("client_id"), "oaiapp_1");
  assert.equal(again.get("agent_name_hint"), null);
  assert.ok(again.get("id_token_hint"));
  assert.equal(again.get("ext_agent_host_id"), state.saved.hostId, "같은 컴퓨터는 같은 호스트 ID");
});

test("ChatGPT: 다른 계정으로 다시 로그인하면 기존 등록을 덮어쓰지 않음, ID 토큰 nonce 불일치 거부", async () => {
  const { client, state } = await fakeOpenAI();
  let url = client.startAuthorization("http://127.0.0.1:3000/cb");
  state.pendingNonce = new URL(url).searchParams.get("nonce");
  await client.completeAuthorization(callbackFrom(url, { client_id: "oaiapp_1" }));
  url = client.startAuthorization("http://127.0.0.1:3000/cb");
  state.pendingNonce = new URL(url).searchParams.get("nonce");
  state.sub = "someone-else";
  assert.match(await client.completeAuthorization(callbackFrom(url)), /다른 계정/);
  assert.equal(state.saved.registration.subject, "user-1");
  url = client.startAuthorization("http://127.0.0.1:3000/cb");
  state.pendingNonce = "wrong-nonce";
  state.sub = undefined;
  assert.match(await client.completeAuthorization(callbackFrom(url)), /검증/);
});

test("ChatGPT: 플랜 권한 없이 로그인하면 분석 불가 안내", async () => {
  const { client, state } = await fakeOpenAI();
  state.scope = "openid profile email";
  const url = client.startAuthorization("http://127.0.0.1:3000/cb");
  state.pendingNonce = new URL(url).searchParams.get("nonce");
  assert.equal(await client.completeAuthorization(callbackFrom(url, { client_id: "oaiapp_1" })), null);
  await assert.rejects(client.accessToken(), (e) => e.code === "PLAN_UNAVAILABLE" && /허용/.test(e.message));
  assert.equal((await client.status()).planEnabled, false);
});

test("ChatGPT: 만료 전 갱신은 동시에 한 번만, 회전된 토큰 저장 / 쓸 수 없는 갱신이면 토큰만 지움 / 연결 해제는 폐기 요청", async () => {
  const { client, state } = await fakeOpenAI();
  const url = client.startAuthorization("http://127.0.0.1:3000/cb");
  state.pendingNonce = new URL(url).searchParams.get("nonce");
  await client.completeAuthorization(callbackFrom(url, { client_id: "oaiapp_1" }));
  assert.equal(await client.accessToken(), "AT1");
  state.now += 58 * 60_000; // 만료 2분 전
  const tokens = await Promise.all([client.accessToken(), client.accessToken(), client.accessToken()]);
  assert.deepEqual(tokens, ["AT2", "AT2", "AT2"]);
  assert.equal(state.refreshCount, 1, "갱신 직렬화");
  assert.equal(state.saved.tokens.refreshToken, "RT2", "회전된 리프레시 토큰 저장");
  const refreshCall = state.calls.find((c) => c.form.grant_type === "refresh_token");
  assert.equal(refreshCall.form.client_id, "oaiapp_1");
  assert.equal(refreshCall.form.resource, "https://api.openai.com/v1");

  state.now += 60 * 60_000;
  state.nextRefresh = jsonResponse(400, { error: "refresh_token_reused" });
  await assert.rejects(client.accessToken(), (e) => e.code === "PLAN_UNAVAILABLE");
  assert.equal(state.saved.tokens, undefined);
  assert.equal(state.saved.registration.clientId, "oaiapp_1", "등록은 남겨 다시 로그인에 씀");

  // 다시 연결 후 해제
  state.nextRefresh = null;
  const url2 = client.startAuthorization("http://127.0.0.1:3000/cb");
  state.pendingNonce = new URL(url2).searchParams.get("nonce");
  await client.completeAuthorization(callbackFrom(url2));
  const r = await client.disconnect();
  assert.equal(r.revoked, true);
  assert.equal(state.revoked, true);
  assert.equal(state.saved.tokens, undefined);
  assert.ok(state.saved.hostId && state.saved.registration);
});

test("2단계: 채점 엔진에는 발화 기록 없는 응답 형식, 결과에는 인식 단계 발화 기록을 붙여 검증", async () => {
  const { SAMPLE_REPORTS } = await importApp("src/lib/mock/sampleReport.ts");
  const system = twoStage.judgeSystem("기존 지시문", "interview", []);
  const schema = JSON.parse(system.slice(system.indexOf("[응답 JSON 스키마]") + "[응답 JSON 스키마]".length));
  assert.ok(!("transcript" in schema.properties));
  assert.ok(!schema.required.includes("transcript"));
  assert.ok("questions" in schema.properties);
  assert.match(system, /^기존 지시문/);

  const perception = { transcript: [{ start: "00:01", end: "00:05", text: "인식 단계 발화" }], observations: [{ start: "00:01", end: "00:05", kind: "시선", note: "평가위원을 봄" }], setting: "정면" };
  const userText = twoStage.judgeUserText("문제 블록", perception);
  assert.match(userText, /<<<기록 시작>>>\n00:01–00:05 인식 단계 발화\n<<<기록 끝>>>/);
  assert.match(userText, /\[시선\] 평가위원을 봄/);

  const raw = structuredClone(SAMPLE_REPORTS.interview);
  delete raw.mode;
  delete raw.transcript;
  const { report } = await twoStage.judgeToReport({
    judge: async () => ({ text: JSON.stringify(raw), usage: null }),
    system,
    userText,
    attachments: [],
    perception,
    mode: "interview",
    durationSec: 900,
    previous: null,
    signal: new AbortController().signal,
  });
  assert.equal(report.mode, "interview");
  assert.deepEqual(report.transcript.map((c) => c.text), ["인식 단계 발화"]);
});

test("hosted + 월 예산: 비용을 셀 수 없는 서버 키 채점 엔진은 끔", async () => {
  const { unmeteredReason } = await importApp("src/lib/ai/engines.ts");
  assert.match(unmeteredReason({ hosted: true, BUDGET_USD_PER_MONTH: 50 }), /Gemini/);
  assert.equal(unmeteredReason({ hosted: true }), null);
  assert.equal(unmeteredReason({ hosted: false, BUDGET_USD_PER_MONTH: 50 }), null);
});

test("오류 문구 속 OpenAI·OpenRouter·Anthropic·xAI 키 가림", async () => {
  const { redactSecrets } = await importApp("src/lib/redact.ts");
  const text = "bad sk-or-v1-abcdef0123456789abcd and sk-ant-api03-ABCDEFGHIJKLMNOPQRST xai-0123456789abcdefABCD sk-proj-0123456789ABCDEFGHIJ";
  const out = redactSecrets(text);
  assert.ok(!/sk-or|sk-ant|xai-0|sk-proj/.test(out), out);
});
