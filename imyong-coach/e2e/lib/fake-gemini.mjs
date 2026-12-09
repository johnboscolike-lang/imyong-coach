// 테스트용 가짜 Gemini API — @google/genai SDK가 쓰는 통신 규약(파일 업로드·상태 조회·스트리밍 생성)을 흉내냅니다.
// 응답 내용은 앱의 샘플 리포트(src/lib/mock/sampleReport.ts)에서 만들어 항상 현재 스키마와 맞습니다.
//
// 제어용 주소
//   GET /__mode/<mode>  응답 방식 바꾸기 (아래 MODES)
//   GET /__log          지금까지 받은 생성 요청 (payload 포함)
//   GET /__reset        로그 비우고 ok로
//   GET /__files        업로드 파일을 지운 횟수 (연결 점검 뒤 정리 확인)
import http from "node:http";
import { importApp } from "./load-ts.mjs";

export const MODES = [
  "ok",
  "busy-once", // 503 한 번 → 자동 재시도로 성공
  "rate-once", // 분당 한도 429 한 번 (retry in 2.1s)
  "paid-only", // Neon에 무료 등급 불가(limit: 0)
  "daily", // 하루 한도
  "model-404",
  "bad-key",
  "leaky-400", // 오류 문구에 키·토큰이 섞여 옴 (가림 확인용)
  "media-reject-once",
  "schema-reject-once",
  "slow", // 응답을 천천히 (약 20초) — 분석 중 창 닫기 테스트용
];

async function loadSamples() {
  const { SAMPLE_REPORTS } = await importApp("src/lib/mock/sampleReport.ts");
  const out = {};
  for (const [mode, report] of Object.entries(SAMPLE_REPORTS)) {
    const body = structuredClone(report);
    delete body.mode;
    // 모델이 보낼 법한 형식 차이를 섞어 서버 보정 로직도 같이 검증
    body.segments[0].start = "0:00";
    body.alternatives[0].at = "2:30";
    out[mode] = body;
  }
  return out;
}

const json = (res, code, obj, headers = {}) => {
  res.writeHead(code, { "content-type": "application/json", ...headers });
  res.end(JSON.stringify(obj));
};
const readBody = (req) =>
  new Promise((resolve) => {
    const chunks = [];
    req.on("data", (d) => chunks.push(d));
    req.on("end", () => resolve(Buffer.concat(chunks)));
  });
const error = (res, code, status, message) => json(res, code, { error: { code, message, status } });

export async function startFakeGemini(port) {
  const samples = await loadSamples();
  let mode = "ok";
  let rejectedOnce = false;
  let fileGets = 0;
  let filesDeleted = 0;
  let githubDate = "2020-01-01T00:00:00Z";
  const generateLog = [];

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://localhost:${port}`);
    const body = await readBody(req);
    if (url.pathname.startsWith("/__mode/")) {
      mode = url.pathname.split("/")[2];
      rejectedOnce = false;
      return json(res, 200, { mode });
    }
    if (url.pathname === "/__log") return json(res, 200, generateLog);
    if (url.pathname === "/__files") return json(res, 200, { deleted: filesDeleted });
    // 새 버전 확인용 가짜 GitHub (커밋 날짜를 바꿔 가며 확인)
    if (url.pathname.startsWith("/repos/") && url.pathname.endsWith("/commits")) {
      return json(res, 200, [{ sha: "abc123def4567890", commit: { committer: { date: githubDate } } }]);
    }
    if (url.pathname === "/__github-date") {
      githubDate = url.searchParams.get("date") ?? githubDate;
      return json(res, 200, { githubDate });
    }
    if (url.pathname === "/__reset") {
      mode = "ok";
      rejectedOnce = false;
      generateLog.length = 0;
      filesDeleted = 0;
      return json(res, 200, { ok: true });
    }

    // 파일 업로드 (resumable)
    if (req.method === "POST" && /^\/upload\/v1(beta)?\/files$/.test(url.pathname)) {
      fileGets = 0;
      return json(res, 200, {}, { "x-goog-upload-url": `http://localhost:${port}/upload-session/abc` });
    }
    if (req.method === "POST" && url.pathname === "/upload-session/abc") {
      const cmd = req.headers["x-goog-upload-command"] || "";
      if (!cmd.includes("finalize")) return json(res, 200, {}, { "x-goog-upload-status": "active" });
      return json(
        res,
        200,
        { file: { name: "files/abc", uri: `http://localhost:${port}/v1beta/files/abc`, mimeType: "video/mp4", state: "PROCESSING", sizeBytes: String(body.length) } },
        { "x-goog-upload-status": "final" },
      );
    }
    // 파일 처리 상태 (두 번째 조회부터 ACTIVE)
    if (req.method === "GET" && /^\/v1(beta)?\/files\/abc$/.test(url.pathname)) {
      fileGets++;
      return json(res, 200, {
        name: "files/abc",
        uri: `http://localhost:${port}/v1beta/files/abc`,
        mimeType: "video/mp4",
        state: fileGets < 2 ? "PROCESSING" : "ACTIVE",
        expirationTime: new Date(Date.now() + 48 * 3600e3).toISOString(),
      });
    }

    if (req.method === "DELETE" && /^\/v1(beta)?\/files\/abc$/.test(url.pathname)) {
      filesDeleted++;
      return json(res, 200, {});
    }

    // 스트리밍 아닌 생성: 연결 점검 · 구간 다시 연습 확인 (첫 번째는 '일부 개선', 그다음부터 '개선됨')
    const g = url.pathname.match(/^\/v1(?:beta)?\/models\/([^:]+):generateContent$/);
    if (req.method === "POST" && g) {
      const payload = JSON.parse(body.toString("utf8"));
      const userText = (payload.contents || []).flatMap((c) => c.parts || []).map((p) => p.text || "").join("\n");
      const system = JSON.stringify(payload.systemInstruction || "");
      // 2단계 분석의 ① 인식: 발화 기록 + 비언어 관찰만 (샘플 리포트의 발화 기록 사용)
      if (system.includes("기록자")) {
        const which = system.includes("심층면접") ? "interview" : "demo";
        generateLog.push({ model: g[1], mode, kind: "perception", payload, userText });
        const perception = {
          transcript: samples[which].transcript,
          observations: [{ start: "00:05", end: "00:20", kind: "시선", note: "평가위원 쪽을 번갈아 봄" }],
          setting: "정면에서 상반신이 보이게 촬영",
        };
        return json(res, 200, {
          candidates: [{ content: { role: "model", parts: [{ text: JSON.stringify(perception) }] }, finishReason: "STOP", index: 0 }],
          usageMetadata: { promptTokenCount: 30000, candidatesTokenCount: 2000, totalTokenCount: 32000 },
          modelVersion: g[1],
        });
      }
      const isCheck = (userText + system).includes("[연결 점검]");
      generateLog.push({ model: g[1], mode, kind: isCheck ? "check" : "practice", payload, userText });
      if (mode === "bad-key") return error(res, 400, "INVALID_ARGUMENT", "API key not valid. Please pass a valid API key.");
      if (mode === "paid-only" && g[1].includes("neon"))
        return error(res, 429, "RESOURCE_EXHAUSTED", `Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 0, model: ${g[1]}`);
      if (isCheck) {
        const video = Boolean(payload.generationConfig?.responseJsonSchema);
        const text = video ? JSON.stringify({ color: "파란색", hasSound: true, seconds: 3 }) : "OK";
        return json(res, 200, {
          candidates: [{ content: { role: "model", parts: [{ text }] }, finishReason: "STOP", index: 0 }],
          usageMetadata: video
            ? { promptTokenCount: 420, candidatesTokenCount: 20, totalTokenCount: 440 }
            : { promptTokenCount: 12, candidatesTokenCount: 1, totalTokenCount: 13 },
          modelVersion: g[1],
        });
      }
      const n = generateLog.filter((x) => x.kind === "practice").length;
      const result = {
        transcript: [
          { at: "0:02", text: "자, 친구를 만나면 어떻게 인사할까요?" },
          { at: "00:06", text: "(잠시 기다림) 손을 흔들어도 좋아요." },
        ],
        verdict: n === 1 ? "partly" : "improved",
        score: userText.includes("[관련 기준] 없음") ? null : n === 1 ? 3 : 4,
        good: ["발문 뒤 3초 정도 기다렸어요.", "AAC 선택지를 함께 보여 줬어요."],
        remaining: n === 1 ? ["반응을 칭찬하는 말이 짧아요."] : [],
        nextTry: "학생 A가 반응하면 '손을 흔들어 인사했구나!'처럼 행동을 짚어 칭찬해 보세요.",
        summary: n === 1 ? "기다림은 좋아졌지만 칭찬이 아직 짧아요." : "지적한 기다림과 칭찬이 모두 좋아졌어요.",
      };
      return json(res, 200, {
        candidates: [{ content: { role: "model", parts: [{ text: JSON.stringify(result) }] }, finishReason: "STOP", index: 0 }],
        usageMetadata: { promptTokenCount: 9000, candidatesTokenCount: 400, totalTokenCount: 9400 },
        modelVersion: g[1],
      });
    }

    // 2단계 분석의 ② 채점: OpenAI Responses API 형식 (SSE). __mode/plan-limit이면 ChatGPT 플랜 한도 오류
    if (req.method === "POST" && url.pathname === "/v1/responses") {
      const payload = JSON.parse(body.toString("utf8"));
      generateLog.push({ kind: "responses", mode, auth: req.headers.authorization, payload });
      if (mode === "plan-limit") return json(res, 429, { error: { code: "subscription_sharing_usage_limit_exceeded", message: "limit" } });
      const which = String(payload.instructions).includes("[심층면접 작성 순서]") ? "interview" : "demo";
      const { transcript: _t, ...judged } = samples[which];
      void _t;
      const text = JSON.stringify(judged);
      res.writeHead(200, { "content-type": "text/event-stream" });
      for (let i = 0; i < text.length; i += 4000) {
        res.write(`event: response.output_text.delta\ndata: ${JSON.stringify({ type: "response.output_text.delta", delta: text.slice(i, i + 4000) })}\n\n`);
      }
      res.write(`event: response.completed\ndata: ${JSON.stringify({ type: "response.completed", response: { usage: { input_tokens: 20000, output_tokens: 9000, output_tokens_details: { reasoning_tokens: 3000 } } } })}\n\n`);
      return res.end();
    }

    const m = url.pathname.match(/^\/v1(?:beta)?\/models\/([^:]+):streamGenerateContent$/);
    if (req.method === "POST" && m) {
      const model = m[1];
      const payload = JSON.parse(body.toString("utf8"));
      generateLog.push({ model, mode, key: req.headers["x-goog-api-key"], payload });

      if (mode === "leaky-400")
        return error(res, 400, "INVALID_ARGUMENT", "Request contains an invalid argument. key AIzaSyFAKE_KEY_1234567890abcdefXYZ rejected; see https://example.test/v1?key=SECRET123&x=1");
      if (mode === "bad-key") return error(res, 400, "INVALID_ARGUMENT", "API key not valid. Please pass a valid API key.");
      if (mode === "busy-once" && !rejectedOnce) {
        rejectedOnce = true;
        return error(res, 503, "UNAVAILABLE", "The model is overloaded. Please try again later.");
      }
      if (mode === "rate-once" && !rejectedOnce) {
        rejectedOnce = true;
        return error(res, 429, "RESOURCE_EXHAUSTED", "You exceeded your current quota for input tokens per minute. Please retry in 2.1s.");
      }
      if (mode === "paid-only" && model.includes("neon"))
        return error(res, 429, "RESOURCE_EXHAUSTED", `Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 0, model: ${model}`);
      if (mode === "daily")
        return error(res, 429, "RESOURCE_EXHAUSTED", "Quota exceeded for metric: generate_content_free_tier_requests, limit: 250, model: x. GenerateRequestsPerDayPerProjectPerModel-FreeTier");
      if (mode === "model-404") return error(res, 404, "NOT_FOUND", `models/${model} is not found for API version v1beta, or is not supported for generateContent.`);
      if (mode === "media-reject-once" && !rejectedOnce && payload.generationConfig?.mediaResolution) {
        rejectedOnce = true;
        return error(res, 400, "INVALID_ARGUMENT", "Invalid value at 'generation_config.media_resolution': not supported for this model.");
      }
      if (mode === "schema-reject-once" && !rejectedOnce && payload.generationConfig?.responseJsonSchema) {
        rejectedOnce = true;
        return error(res, 400, "INVALID_ARGUMENT", "The specified schema produces a constraint that has too many states for serving.");
      }

      const sys = JSON.stringify(payload.systemInstruction || "");
      // 호출마다 점수를 조금씩 바꿔 기록 그래프 테스트에 변화를 줌
      const base = structuredClone(sys.includes("심층면접 채점표") ? samples.interview : samples.demo);
      const k = generateLog.length;
      let h = 0;
      for (const area of Object.values(base.scores))
        for (const c of Object.values(area)) {
          h++;
          c.score = Math.max(1, Math.min(5, c.score + ((k + h) % 3) - 1 + (k > 1 ? 1 : 0)));
        }
      // 지난 피드백 비교 요청이면 followUp 판정을 돌아가며 채움
      const userText = (payload.contents || [])
        .flatMap((c) => c.parts || [])
        .map((p) => p.text || "")
        .join("\n");
      const ids = [...userText.matchAll(/^- (p\d+) \[/gm)].map((x) => x[1]);
      generateLog.at(-1).followUpIds = ids;
      generateLog.at(-1).hasFollowUpSchema = Boolean(payload.generationConfig?.responseJsonSchema?.properties?.followUp);
      if (ids.length) {
        const st = ["improved", "partly", "not_yet", "not_observed"];
        base.followUp = {
          items: ids.map((id, i) => ({ id, status: st[i % 4], evidence: `fake evidence ${id}`, at: i === 0 ? "00:05" : "" })),
          summary: "fake follow-up summary",
        };
      }
      const text = JSON.stringify(base);
      res.writeHead(200, { "content-type": "text/event-stream" });
      const n = 6;
      for (let i = 0; i < n; i++) {
        const piece = text.slice(Math.floor((text.length * i) / n), Math.floor((text.length * (i + 1)) / n));
        const last = i === n - 1;
        const chunk = {
          candidates: [{ content: { role: "model", parts: [{ text: piece }] }, index: 0, ...(last ? { finishReason: "STOP" } : {}) }],
          ...(last ? { usageMetadata: { promptTokenCount: 88123, candidatesTokenCount: 4210, thoughtsTokenCount: 2050, totalTokenCount: 94383 } } : {}),
          modelVersion: model,
        };
        res.write(`data: ${JSON.stringify(chunk)}\r\n\r\n`);
        await new Promise((r) => setTimeout(r, mode === "slow" ? 3500 : 250));
      }
      return res.end();
    }
    error(res, 404, "NOT_FOUND", `fake: no route ${req.method} ${url.pathname}`);
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, resolve);
  });
  return {
    url: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}
