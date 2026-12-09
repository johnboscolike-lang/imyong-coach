import { createPartFromUri, createUserContent, type GenerateContentConfig } from "@google/genai";
import { createGeminiClient, getGeminiConfig, resolveModel } from "@/lib/gemini/server/config";
import { GeminiError, isMediaResolutionRejection, toGeminiError, transientRetryDelay } from "@/lib/gemini/server/errors";
import { ndjsonResponse } from "@/lib/gemini/server/ndjson";
import { parseModelJson } from "@/lib/gemini/server/normalize";
import { toGeminiJsonSchema } from "@/lib/gemini/server/schema";
import { NO_KEY_MESSAGE, sleep, withRetry } from "@/lib/gemini/server/util";
import { openRouterApi } from "@/lib/ai/engines";
import { openRouterModels, openRouterVideoJson, pickPerceptionModel } from "@/lib/ai/openrouter";
import { getEnv } from "@/lib/server/env";
import { guardFailNdjson, guardRequest, isSpentError, meterAi } from "@/lib/server/guard";
import { isLocalUpload, readLocalUpload } from "@/lib/server/localUploads";
import { buildPracticeSystem, buildPracticeUser } from "@/lib/practice/prompt";
import {
  practicePayloadSchema,
  practiceResultSchema,
  type PracticeEvent,
  type PracticePayload,
  type PracticeResult,
} from "@/lib/practice/types";

/**
 * POST /api/gemini/practice  (JSON: PracticePayload)
 * 다시 연습한 짧은 영상(업로드된 파일)으로, 그 장면의 지난 피드백이 고쳐졌는지만 확인합니다.
 */
const pad = (t: string) => {
  const m = String(t ?? "").trim().match(/^(\d{1,2}):(\d{1,2})$/);
  return m ? `${m[1].padStart(2, "0")}:${m[2].padStart(2, "0")}` : "00:00";
};

/** 모델 응답을 조금 다듬어 검증 (시각 형식·목록 길이) */
function toResult(raw: unknown): PracticeResult {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const list = (v: unknown, max: number) => (Array.isArray(v) ? v.filter((x) => typeof x === "string" && x.trim()).slice(0, max) : []);
  const shaped = {
    ...r,
    transcript: Array.isArray(r.transcript)
      ? r.transcript.slice(0, 60).map((c) => ({ at: pad((c as { at?: string })?.at ?? ""), text: String((c as { text?: string })?.text ?? "") }))
      : [],
    score: typeof r.score === "number" ? Math.max(1, Math.min(5, Math.round(r.score))) : null,
    good: list(r.good, 4),
    remaining: list(r.remaining, 4),
  };
  const parsed = practiceResultSchema.safeParse(shaped);
  if (!parsed.success) throw new GeminiError("BAD_RESPONSE", "AI 응답 형식이 맞지 않습니다. 다시 시도해 주세요.");
  return parsed.data;
}

export async function POST(request: Request) {
  const guard = await guardRequest(request);
  if (!guard.ok) return guardFailNdjson(guard);
  const config = getGeminiConfig();
  let payload: PracticePayload | null = null;
  try {
    payload = practicePayloadSchema.parse(await request.json());
  } catch {
    payload = null;
  }
  const model = resolveModel(config, payload?.model);
  const metered = payload && !config.mock ? await meterAi(guard.caller, { kind: "practice", engine: "gemini", paidBy: "server", model }) : null;
  if (metered && !metered.ok) return guardFailNdjson(metered);
  const ticket = metered?.ticket;

  return ndjsonResponse<PracticeEvent>(request, async (send, signal) => {
    const started = Date.now();
    try {
      if (!payload) throw new GeminiError("BAD_REQUEST", "연습 확인 요청 형식이 올바르지 않습니다.");
      if (config.mock) {
        send({ type: "status", message: "모의 확인 중 (GEMINI_MOCK=1 — 실제 AI가 아닙니다)" });
        await sleep(600, signal);
        send({
          type: "done",
          result: {
            transcript: [{ at: "00:02", text: "(모의) 연습 영상의 발화" }],
            verdict: "partly",
            score: payload.target.criterion ? 3 : null,
            good: ["(모의) 지적한 부분을 다시 시도했어요."],
            remaining: ["(모의) 실제 확인은 API 키를 넣고 해 주세요."],
            nextTry: "(모의) 추천 예시를 소리 내어 한 번 더 해 보세요.",
            summary: "모의 확인 결과입니다. 실제 AI 판단이 아닙니다.",
          },
          meta: { model: "mock", mock: true, elapsedMs: Date.now() - started, usage: null },
        });
        return;
      }
      if (isLocalUpload(payload.file.uri)) {
        // Gemini 키 없이 OpenRouter로 연결: 영상을 받는 OpenRouter 모델로 확인
        const env = getEnv();
        const video = await readLocalUpload(payload.file.uri);
        if (!video) throw new GeminiError("FILE_EXPIRED", "연습 영상이 만료되었어요. 다시 올려 주세요.");
        if (!env.OPENROUTER_API_KEY) throw new GeminiError("NO_API_KEY", NO_KEY_MESSAGE);
        const orModel = env.OPENROUTER_PERCEPTION_MODEL ?? pickPerceptionModel(await openRouterModels({ base: openRouterApi(env) }));
        if (!orModel) throw new GeminiError("SERVER_BUSY", "OpenRouter에서 영상을 읽을 모델을 찾지 못했어요.");
        send({ type: "status", message: "AI가 연습 영상을 보는 중… (OpenRouter · 30초~1분)" });
        const r = await openRouterVideoJson({
          key: env.OPENROUTER_API_KEY,
          model: orModel,
          system: buildPracticeSystem(payload.mode),
          text: buildPracticeUser(payload),
          video: { mime: payload.file.mimeType, base64: video.toString("base64") },
          schema: practiceResultSchema,
          signal,
          base: openRouterApi(env),
        });
        const result = toResult(r.value);
        ticket?.finish({ ok: true, model: orModel, usage: r.usage });
        send({ type: "done", result, meta: { model: orModel, mock: false, elapsedMs: Date.now() - started, usage: r.usage } });
        return;
      }
      if (!config.apiKey) throw new GeminiError("NO_API_KEY", NO_KEY_MESSAGE);

      const ai = createGeminiClient({ ...config, apiKey: config.apiKey });
      const contents = [createUserContent([createPartFromUri(payload.file.uri, payload.file.mimeType), { text: buildPracticeUser(payload) }])];
      const cfg: GenerateContentConfig = {
        systemInstruction: buildPracticeSystem(payload.mode),
        responseMimeType: "application/json",
        responseJsonSchema: toGeminiJsonSchema(practiceResultSchema),
        mediaResolution: config.mediaResolution,
        maxOutputTokens: 8192,
        abortSignal: signal,
        ...(model.startsWith("gemini-2") ? { temperature: 0.4 } : {}),
      };
      send({ type: "status", message: "AI가 연습 영상을 보는 중… (30초~1분)" });
      const call = async (c: GenerateContentConfig) => {
        try {
          return await ai.models.generateContent({ model, contents, config: c });
        } catch (err) {
          if (!c.mediaResolution || !isMediaResolutionRejection(err)) throw err;
          const { mediaResolution: _drop, ...rest } = c;
          void _drop;
          return await ai.models.generateContent({ model, contents, config: rest });
        }
      };
      const response = await withRetry(() => call(cfg), {
        signal,
        retryDelay: transientRetryDelay,
        onRetry: (attempt, delayMs) =>
          send({ type: "status", message: `Gemini가 혼잡해 ${Math.round(delayMs / 1000)}초 뒤 자동으로 다시 요청합니다 (${attempt}/2)` }),
      });
      const text = response.text ?? "";
      if (!text.trim()) throw new GeminiError("BAD_RESPONSE", "AI가 빈 응답을 보냈습니다. 다시 시도해 주세요.");
      const u = response.usageMetadata;
      const usage = u
        ? { prompt: u.promptTokenCount ?? null, output: u.candidatesTokenCount ?? null, thoughts: u.thoughtsTokenCount ?? null, total: u.totalTokenCount ?? null }
        : null;
      const result = toResult(parseModelJson(text));
      ticket?.finish({ ok: true, model, usage });
      send({
        type: "done",
        result,
        meta: { model, mock: false, elapsedMs: Date.now() - started, usage },
      });
    } catch (err) {
      const e = toGeminiError(err, model, "analyze");
      ticket?.finish({ ok: false, spent: signal.aborted || isSpentError(e.code), model, usage: null });
      if (signal.aborted) return;
      console.error("[api/gemini/practice]", e.code, err);
      send({ type: "error", code: e.code, message: e.message, detail: e.detail });
    }
  });
}
