// 새 연결: 화면 설정 저장(암호화)·OpenRouter 로그인(PKCE)·Chat Completions 채점·내 PC 모델 찾기·연결 테스트·엔진 목록
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { importApp } from "../e2e/lib/load-ts.mjs";

process.env.IMYONG_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "imyong-connect-"));
process.env.IMYONG_SECRET_KEY = "k".repeat(40);

const settings = await importApp("src/lib/server/settings.ts");
const judges = await importApp("src/lib/ai/judges.ts");
const or = await importApp("src/lib/ai/openrouter.ts");
const local = await importApp("src/lib/ai/local.ts");
const { testConnection } = await importApp("src/lib/ai/connectionTest.ts");
const { getEnv } = await importApp("src/lib/server/env.ts");
const engines = await importApp("src/lib/ai/engines.ts");

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const sse = (events) =>
  new Response(
    new ReadableStream({
      start(c) {
        for (const e of events) c.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(e)}\n\n`));
        c.enqueue(new TextEncoder().encode("data: [DONE]\n\n"));
        c.close();
      },
    }),
    { status: 200 },
  );
const req = (over = {}) => ({ system: "S", text: "T", attachments: [], signal: new AbortController().signal, ...over });

test("설정: 화면에서 저장 → 암호화 파일, 환경변수보다 우선, hosted는 무시, 빈 값은 지움", () => {
  settings.updateSettings({ geminiApiKey: " AIzaTEST1234 ", openrouterKey: "sk-or-v1-abc" });
  const raw = fs.readFileSync(path.join(process.env.IMYONG_DATA_DIR, "settings.json"), "utf8");
  assert.ok(!raw.includes("AIzaTEST1234") && !raw.includes("sk-or"), "평문 키 없음");
  assert.equal(settings.readSettings().geminiApiKey, "AIzaTEST1234", "앞뒤 공백 제거");
  const merged = settings.settingsEnv({ GEMINI_API_KEY: "from-env", OPENAI_API_KEY: "env-openai" });
  assert.equal(merged.GEMINI_API_KEY, "AIzaTEST1234");
  assert.equal(merged.OPENROUTER_API_KEY, "sk-or-v1-abc");
  assert.equal(merged.OPENAI_API_KEY, "env-openai", "화면에 없는 값은 환경변수 그대로");
  assert.equal(settings.settingsEnv({ APP_MODE: "hosted", GEMINI_API_KEY: "op" }).GEMINI_API_KEY, "op", "hosted는 운영자 설정만");
  settings.updateSettings({ openrouterKey: "" });
  assert.equal(settings.readSettings().openrouterKey, undefined);
  assert.equal(settings.maskKey("AIzaTEST1234"), "••••1234");
  assert.equal(settings.maskKey(undefined), null);
  settings.updateSettings({ geminiApiKey: "" });
});

test("OpenRouter 로그인: 공식 PKCE 주소, 교환 시 verifier가 challenge와 맞음, state는 1회용", async () => {
  const url = new URL(or.startOpenRouterLogin("http://localhost:3000/api/ai/openrouter/callback", 1000, "https://or.test"));
  assert.equal(`${url.origin}${url.pathname}`, "https://or.test/auth");
  assert.equal(url.searchParams.get("callback_url"), "http://localhost:3000/api/ai/openrouter/callback");
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  const challenge = url.searchParams.get("code_challenge");
  const state = url.searchParams.get("state");
  let sent;
  const fakeFetch = async (u, init) => {
    sent = { u, body: JSON.parse(init.body) };
    return json(200, { key: "sk-or-v1-NEW" });
  };
  assert.deepEqual(await or.completeOpenRouterLogin(new URLSearchParams({ state: "nope", code: "c" }), { fetch: fakeFetch, now: 2000 }), {
    error: "로그인 요청이 만료되었어요. 다시 'OpenRouter로 로그인'을 눌러 주세요.",
  });
  const r = await or.completeOpenRouterLogin(new URLSearchParams({ state, code: "CODE" }), { fetch: fakeFetch, now: 2000, site: "https://or.test" });
  assert.deepEqual(r, { key: "sk-or-v1-NEW" });
  assert.equal(sent.u, "https://or.test/api/v1/auth/keys");
  assert.equal(sent.body.code, "CODE");
  assert.equal(crypto.createHash("sha256").update(sent.body.code_verifier).digest("base64url"), challenge);
  const again = await or.completeOpenRouterLogin(new URLSearchParams({ state, code: "CODE" }), { fetch: fakeFetch, now: 2000 });
  assert.ok("error" in again, "같은 state 재사용 불가");
});

test("OpenRouter: 크레딧 정보·기본 모델 고르기(Claude 채점, 영상 받는 Gemini 인식)", async () => {
  const info = await or.openRouterKeyInfo("k", { fetch: async () => json(200, { data: { usage: 1.5, limit: 10, limit_remaining: 8.5, is_free_tier: false } }), base: "x" });
  assert.deepEqual(info, { usage: 1.5, limit: 10, limitRemaining: 8.5, freeTier: false });
  await assert.rejects(or.openRouterKeyInfo("k", { fetch: async () => json(401, {}), base: "x" }), (e) => e.code === "INVALID_KEY");
  const list = [
    { id: "openai/gpt-x", name: "GPT", video: false },
    { id: "anthropic/claude-opus-5.5", name: "Opus", video: false },
    { id: "anthropic/claude-sonnet-5.5", name: "Sonnet", video: false },
    { id: "qwen/qwen4", name: "Qwen", video: true },
    { id: "google/gemini-4-hydrogen", name: "Hydrogen", video: true },
  ];
  assert.equal(or.pickJudgeModel(list), "anthropic/claude-sonnet-5.5");
  assert.equal(or.pickPerceptionModel(list), "google/gemini-4-hydrogen");
  assert.equal(or.pickPerceptionModel([{ id: "qwen/qwen4", name: "Q", video: true }]), "qwen/qwen4");
  assert.equal(or.pickJudgeModel([]), null);
});

test("Chat Completions 채점: OpenRouter는 이미지·PDF 첨부, 내 PC 모델은 글만 · 크레딧 부족(402) · 잘림", async () => {
  let body;
  const judge = judges.chatCompletionsJudge({
    baseUrl: "https://or.test/api/v1",
    token: async () => "K",
    model: "anthropic/claude-sonnet-5.5",
    label: "OpenRouter",
    attachments: "all",
    headers: { "X-Title": "imyong-coach" },
    fetch: async (_u, init) => {
      body = JSON.parse(init.body);
      assert.equal(init.headers.Authorization, "Bearer K");
      assert.equal(init.headers["X-Title"], "imyong-coach");
      return sse([{ choices: [{ delta: { content: '{"a"' } }] }, { choices: [{ delta: { content: ":1}" }, finish_reason: "stop" }] }, { usage: { prompt_tokens: 10, completion_tokens: 5 } }]);
    },
  });
  const r = await judge(req({ attachments: [{ mime: "image/png", name: "a.png", base64: "AA" }, { mime: "application/pdf", name: "q.pdf", base64: "BB" }] }));
  assert.equal(r.text, '{"a":1}');
  assert.equal(r.usage.total, 15);
  assert.equal(body.messages[0].role, "system");
  assert.deepEqual(body.messages[1].content.map((c) => c.type), ["text", "image_url", "file"]);
  assert.equal(body.stream, true);

  const localJudge = judges.chatCompletionsJudge({
    baseUrl: "http://127.0.0.1:11434/v1",
    token: async () => "local",
    model: "llama",
    label: "내 PC 모델",
    attachments: "none",
    fetch: async (_u, init) => {
      body = JSON.parse(init.body);
      return sse([{ choices: [{ delta: { content: "{}" }, finish_reason: "stop" }] }]);
    },
  });
  await localJudge(req({ attachments: [{ mime: "image/png", name: "a.png", base64: "AA" }] }));
  assert.equal(typeof body.messages[1].content, "string", "작은 모델에는 글만");

  const broke = judges.chatCompletionsJudge({ baseUrl: "x", token: async () => "K", model: "m", label: "OpenRouter", attachments: "all", fetch: async () => json(402, { error: { message: "no credits" } }) });
  await assert.rejects(broke(req()), (e) => e.code === "QUOTA" && /크레딧/.test(e.message));
  const cut = judges.chatCompletionsJudge({ baseUrl: "x", token: async () => "K", model: "m", label: "OpenRouter", attachments: "all", fetch: async () => sse([{ choices: [{ delta: { content: "{" }, finish_reason: "length" }] }]) });
  await assert.rejects(cut(req()), (e) => e.code === "TRUNCATED");
});

test("내 PC 모델: 기본 포트 찾기·크기 추정·작은 모델 경고", async () => {
  const fakeFetch = async (u) => (String(u).includes("11434") ? json(200, { data: [{ id: "qwen3:32b" }, { id: "llama3.2:3b" }] }) : Promise.reject(new Error("ECONNREFUSED")));
  const servers = await local.detectLocal({ fetch: fakeFetch });
  assert.deepEqual(servers, [{ name: "Ollama", baseUrl: "http://127.0.0.1:11434/v1", models: ["qwen3:32b", "llama3.2:3b"] }]);
  assert.equal(local.modelSizeB("llama3.2:3b"), 3);
  assert.equal(local.modelSizeB("qwen2.5-14b-instruct"), 14);
  assert.equal(local.modelSizeB("Qwen3-235B-A22B"), 235);
  assert.equal(local.modelSizeB("gpt-oss"), null);
  assert.match(local.localQualityWarning("llama3.2:3b"), /3B 모델은 작아서/);
  assert.match(local.localQualityWarning("qwen3:32b"), /느리고/);
  assert.match(local.localQualityWarning("mystery"), /알 수 없어요/);
});

test("연결 테스트: 쉬운 말 결과", async () => {
  const env = getEnv({ OPENROUTER_API_KEY: "k", ANTHROPIC_API_KEY: "bad", LOCAL_LLM_BASE_URL: "http://127.0.0.1:11434/v1", LOCAL_LLM_MODEL: "qwen3:32b" });
  const ok = await testConnection("openrouter", env, async () => json(200, { data: { usage: 0.25, limit_remaining: 4.75 } }));
  assert.ok(ok.ok && /남은 한도 \$4\.75/.test(ok.message));
  const broke = await testConnection("openrouter", env, async () => json(402, {}));
  assert.ok(!broke.ok && /크레딧/.test(broke.message));
  const claude = await testConnection("anthropic", env, async () => json(401, {}));
  assert.ok(!claude.ok && /키가 올바르지 않아요/.test(claude.message));
  const off = await testConnection("local", env, async () => Promise.reject(new Error("ECONNREFUSED")));
  assert.ok(!off.ok && /꺼져 있어요/.test(off.message));
  const missing = await testConnection("local", env, async () => json(200, { data: [{ id: "other" }] }));
  assert.ok(!missing.ok && /qwen3:32b/.test(missing.message));
  const noKey = await testConnection("openai", getEnv({}), fetch);
  assert.ok(!noKey.ok && /붙여 넣으세요/.test(noKey.message));
});

test("엔진 목록: Gemini 키 없이 OpenRouter만 있어도 2단계 분석 가능(인식=OpenRouter), 내 PC 모델은 경고 포함", async () => {
  const env = getEnv({ OPENROUTER_API_KEY: "k", OPENROUTER_MODEL: "anthropic/claude-sonnet-5.5", LOCAL_LLM_BASE_URL: "http://127.0.0.1:11434/v1", LOCAL_LLM_MODEL: "llama3.2:3b" });
  const list = await engines.listEngines(env, { hasKey: false, mock: false });
  const byId = Object.fromEntries(list.map((e) => [e.id, e]));
  assert.equal(byId.gemini.available, false);
  assert.equal(byId.openrouter.available, true);
  assert.equal(byId.openrouter.perception, "openrouter");
  assert.equal(byId.local.available, true);
  assert.match(byId.local.warning, /3B/);
  const none = await engines.listEngines(getEnv({ OPENAI_API_KEY: "k", OPENAI_MODEL: "m" }), { hasKey: false, mock: false });
  assert.match(none.find((e) => e.id === "openai").reason, /Gemini 키\(무료\) 또는 OpenRouter/, "영상 인식 수단이 없으면 안내");
  const { paidByLabel } = await importApp("src/lib/ai/types.ts");
  assert.equal(paidByLabel("own-key", "openrouter", "openrouter"), "채점: 내 OpenRouter 크레딧 + 영상 인식: 내 OpenRouter 크레딧");
  assert.equal(paidByLabel("own-key", "local", "gemini"), "채점: 내 PC (무료) + 영상 인식: 내 Gemini 키");
});
