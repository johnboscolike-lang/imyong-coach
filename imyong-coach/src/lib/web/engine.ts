/**
 * 웹판 분석 엔진 — PC판 서버(api/gemini/*)가 하던 일을 브라우저에서 그대로 합니다.
 * 같은 지시문·응답 형식·검증(prompt.ts·schema·normalize·judges·twoStage)을 쓰므로 리포트·기록·품질 점검이 PC판과 같습니다.
 * 요청은 이 브라우저에서 AI 회사로 바로 갑니다(Gemini·OpenRouter·OpenAI·Anthropic·xAI) — 서버·운영자 키·비용 없음.
 */
import { FileState, GoogleGenAI, MediaResolution, createPartFromBase64, createPartFromUri, createUserContent } from "@google/genai";
import { anthropicJudge, chatCompletionsJudge, responsesJudge, type Judge } from "@/lib/ai/judges";
import { OPENROUTER_API, OPENROUTER_HEADERS, openRouterKeyInfo, openRouterModels, openRouterVideoJson, pickJudgeModel, pickPerceptionModel } from "@/lib/ai/openrouterApi";
import { judgeSystem, judgeToReport, judgeUserText, perceive, perceptionSchema } from "@/lib/ai/twoStage";
import { ENGINE_LABEL, type ConnectionTestResult, type EngineId, type EngineInfo, type PerceptionBy } from "@/lib/ai/types";
import { attachmentKind, attachmentMime } from "@/lib/attachments";
import type { AnalysisMeta, AnalyzePayload, GeminiClientConfig, TokenUsage, UploadedFileInfo } from "@/lib/gemini/events";
import { GeminiClientError } from "@/lib/gemini/api";
import { GeminiError, toGeminiError, transientRetryDelay } from "@/lib/gemini/server/errors";
import { parseModelJson, toReport } from "@/lib/gemini/server/normalize";
import { PROMPT_VERSION, buildPerceptionInstruction, buildSystemInstruction, buildUserPrompt } from "@/lib/gemini/server/prompt";
import { toGeminiJsonSchema } from "@/lib/gemini/server/schema";
import { withRetry } from "@/lib/gemini/server/util";
import { MODEL_OPTIONS } from "@/lib/models";
import { buildPracticeSystem, buildPracticeUser } from "@/lib/practice/prompt";
import { practiceResultSchema, type PracticeMeta, type PracticePayload, type PracticeResult } from "@/lib/practice/types";
import { getRubric } from "@/lib/rubrics";
import { buildResponseSchema, type AnalysisReport } from "@/lib/schema/report";
import { loadWebKeys, type WebKeys } from "@/lib/web/keys";

const DEFAULT_MODEL = MODEL_OPTIONS[0].id;
/** OpenRouter로 영상을 보낼 때 분석용 압축본 크기 상한 (요청 본문에 실림) */
export const MAX_OPENROUTER_VIDEO = 40 * 1024 * 1024;

/** Gemini 키가 없을 때 업로드한 영상은 이 탭의 메모리에만 (OpenRouter로 보낼 때 꺼냄) */
const memFiles = new Map<string, File>();

const toB64 = async (blob: Blob) => {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

const asClientError = (err: unknown, model: string): GeminiClientError => {
  if (err instanceof GeminiClientError) return err;
  const e = err instanceof GeminiError ? err : toGeminiError(err, model, "analyze");
  return new GeminiClientError(e.code, e.message, e.detail);
};

function perceptionOf(keys: WebKeys): PerceptionBy | null {
  return keys.gemini ? "gemini" : keys.openrouter ? "openrouter" : null;
}

/* ── 화면 설정(엔진 목록) — PC판의 /api/gemini/config 대신 ── */

export async function webClientConfig(): Promise<GeminiClientConfig> {
  const keys = await loadWebKeys();
  const perception = perceptionOf(keys);
  const need = perception ? undefined : "영상에서 말·행동을 읽을 Gemini 키(무료) 또는 OpenRouter 로그인이 필요해요.";
  const twoStage = (id: EngineId, reason: string | undefined, model: string | null): EngineInfo => ({
    id,
    label: ENGINE_LABEL[id],
    available: !reason,
    ...(reason ? { reason } : {}),
    paidBy: "own-key",
    model,
    twoStage: true,
    perception,
  });
  const keyed = (id: "openai" | "anthropic" | "xai", key?: string, model?: string) =>
    twoStage(id, !key || !model ? "'AI 연결'에서 키와 모델을 넣으면 쓸 수 있어요." : need, model ?? null);
  const engines: EngineInfo[] = [
    { id: "gemini", label: ENGINE_LABEL.gemini, available: Boolean(keys.gemini), ...(keys.gemini ? {} : { reason: "Gemini API 키가 필요해요(무료 발급)." }), paidBy: "own-key", twoStage: false },
    twoStage("openrouter", keys.openrouter ? undefined : "'OpenRouter로 로그인'으로 연결하세요.", keys.openrouterModel ?? null),
    keyed("openai", keys.openai, keys.openaiModel),
    keyed("anthropic", keys.anthropic, keys.anthropicModel),
    keyed("xai", keys.xai, keys.xaiModel),
    { ...twoStage("chatgpt", "ChatGPT 구독 로그인은 PC 앱에서만 쓸 수 있어요(OpenAI 정책).", null), paidBy: "user-plan" },
    twoStage("local", "내 PC 무료 모델은 PC 앱에서만 쓸 수 있어요.", null),
  ];
  return {
    defaultModel: DEFAULT_MODEL,
    hasApiKey: Boolean(keys.gemini),
    mock: false,
    options: MODEL_OPTIONS.map(({ id, label, badge, description }) => ({ id, label, badge, description })),
    ignoredModel: null,
    appMode: "web",
    engines,
    needsSetup: !keys.onboarded && !engines.some((e) => e.available),
  };
}

/* ── 업로드 ── */

export async function webUpload(file: File, opts: { signal: AbortSignal; onStatus: (message: string, progress?: number) => void }): Promise<UploadedFileInfo> {
  const keys = await loadWebKeys();
  if (keys.gemini) {
    const ai = new GoogleGenAI({ apiKey: keys.gemini });
    opts.onStatus("Gemini로 업로드하는 중", 0.15);
    try {
      let f = await withRetry(() => ai.files.upload({ file, config: { mimeType: file.type || "video/mp4", displayName: file.name, abortSignal: opts.signal } }), {
        signal: opts.signal,
        retryDelay: transientRetryDelay,
      });
      const started = Date.now();
      while (f.state !== FileState.ACTIVE) {
        if (f.state === FileState.FAILED) throw new GeminiError("UPLOAD_FAILED", "Gemini가 영상을 처리하지 못했어요.");
        if (Date.now() - started > 10 * 60_000) throw new GeminiError("UPLOAD_FAILED", "Gemini의 영상 처리가 너무 오래 걸려요.");
        opts.onStatus(`Gemini가 영상을 준비하는 중… ${Math.round((Date.now() - started) / 1000)}초`, 0.4 + 0.55 * Math.min(1, (Date.now() - started) / 90_000));
        await new Promise((r) => setTimeout(r, 2000));
        f = await ai.files.get({ name: f.name!, config: { abortSignal: opts.signal } });
      }
      return { name: f.name!, uri: f.uri ?? "", mimeType: f.mimeType ?? file.type, expiresAt: f.expirationTime ?? null };
    } catch (err) {
      const e = err instanceof GeminiError ? err : toGeminiError(err, DEFAULT_MODEL, "upload");
      throw new GeminiClientError(e.code === "UNKNOWN" ? "UPLOAD_FAILED" : e.code, e.message, e.detail);
    }
  }
  if (keys.openrouter) {
    if (file.size > MAX_OPENROUTER_VIDEO) {
      throw new GeminiClientError("UPLOAD_FAILED", `분석용 영상이 너무 커요(${Math.round(file.size / 1048576)}MB). OpenRouter로는 40MB까지 보낼 수 있어요. 영상을 나눠 찍거나 Gemini 키를 연결하세요.`);
    }
    const id = crypto.randomUUID();
    memFiles.set(id, file);
    return { name: `mem/${id}`, uri: `mem://${id}`, mimeType: file.type || "video/mp4", expiresAt: new Date(Date.now() + 6 * 3_600_000).toISOString() };
  }
  throw new GeminiClientError("NO_API_KEY", "AI가 아직 연결되지 않았어요. 'AI 연결'에서 OpenRouter로 로그인하거나 키를 붙여 넣으세요.");
}

const memFile = (uri: string) => (uri.startsWith("mem://") ? memFiles.get(uri.slice(6)) : undefined);

/* ── 채점기 ── */

async function webJudge(engine: Exclude<EngineId, "gemini">, keys: WebKeys): Promise<{ judge: Judge; model: string; label: string }> {
  const label = ENGINE_LABEL[engine];
  const missing = () => new GeminiError("NO_API_KEY", `${label}로 채점하려면 'AI 연결'에서 키와 모델을 넣어 주세요.`);
  switch (engine) {
    case "openrouter": {
      if (!keys.openrouter) throw new GeminiError("NO_API_KEY", "'OpenRouter로 로그인'으로 먼저 연결해 주세요.");
      const key = keys.openrouter;
      const model = keys.openrouterModel ?? pickJudgeModel(await openRouterModels());
      if (!model) throw new GeminiError("SERVER_BUSY", "OpenRouter 모델 목록을 불러오지 못했어요.");
      return { judge: chatCompletionsJudge({ baseUrl: OPENROUTER_API, token: async () => key, model, label: "OpenRouter", attachments: "all", headers: OPENROUTER_HEADERS }), model, label };
    }
    case "openai":
      if (!keys.openai || !keys.openaiModel) throw missing();
      return { judge: responsesJudge({ baseUrl: "https://api.openai.com/v1", token: async () => keys.openai!, model: keys.openaiModel, plan: false, label }), model: keys.openaiModel, label };
    case "xai":
      if (!keys.xai || !keys.xaiModel) throw missing();
      return { judge: responsesJudge({ baseUrl: "https://api.x.ai/v1", token: async () => keys.xai!, model: keys.xaiModel, plan: false, label }), model: keys.xaiModel, label };
    case "anthropic":
      if (!keys.anthropic || !keys.anthropicModel) throw missing();
      return {
        // Anthropic은 브라우저에서 직접 부르려면 이 헤더가 필요 (키가 이 브라우저에만 있는 본인 키라서 안전)
        judge: anthropicJudge({ baseUrl: "https://api.anthropic.com", apiKey: keys.anthropic, model: keys.anthropicModel, headers: { "anthropic-dangerous-direct-browser-access": "true" } }),
        model: keys.anthropicModel,
        label,
      };
    default:
      throw new GeminiError("BAD_REQUEST", `${label}은(는) PC 앱에서만 쓸 수 있어요.`);
  }
}

/* ── 분석 ── */

export async function webAnalyze(
  payload: AnalyzePayload,
  files: File[],
  opts: { signal: AbortSignal; onStatus: (message: string) => void; onProgress: (chars: number) => void },
): Promise<{ report: AnalysisReport; meta: AnalysisMeta }> {
  const keys = await loadWebKeys();
  const model = payload.model && MODEL_OPTIONS.some((m) => m.id === payload.model) ? payload.model : DEFAULT_MODEL;
  const local = memFile(payload.file.uri);
  const engine: EngineId = payload.engine ?? (keys.gemini && !local ? "gemini" : "openrouter");
  const started = Date.now();
  const previous = payload.previous ?? null;
  try {
    const attachments = await Promise.all(files.map(async (f) => ({ mime: attachmentMime(f), name: f.name, base64: await toB64(f) })));
    const userPrompt = buildUserPrompt({
      mode: payload.mode,
      promptText: payload.promptText,
      attachments: { images: files.filter((f) => attachmentKind(f) === "image").length, pdfs: files.filter((f) => attachmentKind(f) === "pdf").length },
      durationSec: payload.durationSec,
      timeLimits: payload.timeLimits,
      previous,
      requests: payload.customInstructions ?? "",
      exemplars: payload.exemplars,
    });
    const system = buildSystemInstruction(payload.mode, { followUp: previous !== null });
    const ai = keys.gemini ? new GoogleGenAI({ apiKey: keys.gemini }) : null;
    const retry = { signal: opts.signal, retryDelay: transientRetryDelay, onRetry: (_a: number, ms: number) => opts.onStatus(`서버가 혼잡해 ${Math.round(ms / 1000)}초 뒤 다시 요청합니다`) };

    if (engine === "gemini") {
      if (!ai || local) throw new GeminiError("NO_API_KEY", "Gemini로 분석하려면 'AI 연결'에서 Gemini 키를 넣어 주세요.");
      opts.onStatus("AI가 영상을 보고 채점하는 중… (영상 길이에 따라 1~5분)");
      const stream = await withRetry(
        () =>
          ai.models.generateContentStream({
            model,
            contents: [createUserContent([createPartFromUri(payload.file.uri, payload.file.mimeType), ...attachments.map((a) => createPartFromBase64(a.base64, a.mime)), { text: userPrompt }])],
            config: {
              systemInstruction: system,
              responseMimeType: "application/json",
              responseJsonSchema: toGeminiJsonSchema(buildResponseSchema(getRubric(payload.mode), previous?.items.map((p) => p.id) ?? [])),
              mediaResolution: MediaResolution.MEDIA_RESOLUTION_LOW,
              maxOutputTokens: 65536,
              abortSignal: opts.signal,
            },
          }),
        retry,
      );
      let text = "";
      let usage: TokenUsage | null = null;
      for await (const chunk of stream) {
        if (chunk.text) {
          text += chunk.text;
          opts.onProgress(text.length);
        }
        const u = chunk.usageMetadata;
        if (u) usage = { prompt: u.promptTokenCount ?? null, output: u.candidatesTokenCount ?? null, thoughts: u.thoughtsTokenCount ?? null, total: u.totalTokenCount ?? null };
      }
      if (!text.trim()) throw new GeminiError("BAD_RESPONSE", "AI가 빈 응답을 보냈어요. 다시 시도해 주세요.");
      const report = toReport(parseModelJson(text), payload.mode, payload.durationSec, previous);
      return { report, meta: { model, engine: "gemini", paidBy: "own-key", promptVersion: PROMPT_VERSION, mock: false, elapsedMs: Date.now() - started, usage, schemaFallback: false } };
    }

    // 2단계: ① 영상 인식(Gemini 키 또는 OpenRouter의 영상 모델) → ② 고른 엔진이 채점
    const target = await webJudge(engine, keys);
    let perceptionModel = model;
    let perceptionBy: PerceptionBy = "gemini";
    opts.onStatus("① 영상에서 말과 행동을 기록하는 중… (1~3분)");
    const { perception, usage: perceptionUsage } =
      ai && !local
        ? await perceive({ ai, model, baseConfig: { mediaResolution: MediaResolution.MEDIA_RESOLUTION_LOW }, file: payload.file, mode: payload.mode, durationSec: payload.durationSec, signal: opts.signal })
        : await (async () => {
            if (!keys.openrouter || !local) throw new GeminiError("FILE_EXPIRED", "영상을 다시 올려 주세요.");
            perceptionBy = "openrouter";
            const picked = pickPerceptionModel(await openRouterModels());
            if (!picked) throw new GeminiError("SERVER_BUSY", "OpenRouter에서 영상을 읽을 모델을 찾지 못했어요.");
            perceptionModel = picked;
            const r = await openRouterVideoJson({
              key: keys.openrouter,
              model: picked,
              system: buildPerceptionInstruction(payload.mode),
              text: `영상 길이: ${payload.durationSec ? `${Math.round(payload.durationSec)}초` : "알 수 없음"}. 지시대로 기록해 JSON으로 답하세요.`,
              video: { mime: local.type || "video/mp4", base64: await toB64(local) },
              schema: perceptionSchema,
              signal: opts.signal,
            });
            return { perception: r.value, usage: r.usage };
          })();
    opts.onStatus(`② ${target.label}이(가) 채점표로 리포트를 쓰는 중…`);
    const { report, usage } = await judgeToReport({
      judge: target.judge,
      system: judgeSystem(system, payload.mode, previous?.items.map((p) => p.id) ?? []),
      userText: judgeUserText(userPrompt, perception),
      attachments,
      perception,
      mode: payload.mode,
      durationSec: payload.durationSec,
      previous,
      signal: opts.signal,
      onChars: opts.onProgress,
    });
    return {
      report,
      meta: {
        model: target.model,
        engine,
        paidBy: "own-key",
        perception: { model: perceptionModel, usage: perceptionUsage, by: perceptionBy },
        promptVersion: PROMPT_VERSION,
        mock: false,
        elapsedMs: Date.now() - started,
        usage,
        schemaFallback: true,
      },
    };
  } catch (err) {
    throw asClientError(err, model);
  }
}

/* ── 구간 다시 연습 확인 ── */

export async function webPractice(payload: PracticePayload, opts: { signal: AbortSignal; onStatus: (message: string) => void }): Promise<{ result: PracticeResult; meta: PracticeMeta }> {
  const keys = await loadWebKeys();
  const model = payload.model && MODEL_OPTIONS.some((m) => m.id === payload.model) ? payload.model : DEFAULT_MODEL;
  const started = Date.now();
  try {
    const local = memFile(payload.file.uri);
    opts.onStatus("AI가 연습 영상을 보는 중… (30초~1분)");
    let raw: unknown;
    let usage: TokenUsage | null = null;
    let used = model;
    if (keys.gemini && !local) {
      const ai = new GoogleGenAI({ apiKey: keys.gemini });
      const res = await ai.models.generateContent({
        model,
        contents: [createUserContent([createPartFromUri(payload.file.uri, payload.file.mimeType), { text: buildPracticeUser(payload) }])],
        config: { systemInstruction: buildPracticeSystem(payload.mode), responseMimeType: "application/json", responseJsonSchema: toGeminiJsonSchema(practiceResultSchema), mediaResolution: MediaResolution.MEDIA_RESOLUTION_LOW, abortSignal: opts.signal },
      });
      raw = parseModelJson(res.text ?? "");
      const u = res.usageMetadata;
      usage = u ? { prompt: u.promptTokenCount ?? null, output: u.candidatesTokenCount ?? null, thoughts: u.thoughtsTokenCount ?? null, total: u.totalTokenCount ?? null } : null;
    } else if (keys.openrouter && local) {
      used = pickPerceptionModel(await openRouterModels()) ?? "";
      if (!used) throw new GeminiError("SERVER_BUSY", "OpenRouter에서 영상을 읽을 모델을 찾지 못했어요.");
      const r = await openRouterVideoJson({
        key: keys.openrouter,
        model: used,
        system: buildPracticeSystem(payload.mode),
        text: buildPracticeUser(payload),
        video: { mime: local.type || "video/mp4", base64: await toB64(local) },
        schema: practiceResultSchema,
        signal: opts.signal,
      });
      raw = r.value;
      usage = r.usage;
    } else {
      throw new GeminiError("NO_API_KEY", "AI가 연결되지 않았어요. 'AI 연결'에서 연결해 주세요.");
    }
    const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const parsed = practiceResultSchema.safeParse({ ...r, score: typeof r.score === "number" ? Math.max(1, Math.min(5, Math.round(r.score))) : null });
    if (!parsed.success) throw new GeminiError("BAD_RESPONSE", "AI 응답 형식이 맞지 않아요. 다시 시도해 주세요.");
    return { result: parsed.data, meta: { model: used, mock: false, elapsedMs: Date.now() - started, usage } };
  } catch (err) {
    throw asClientError(err, model);
  }
}

/* ── 연결 테스트 (브라우저에서 바로) ── */

export async function webTest(target: "gemini" | "openrouter" | "openai" | "anthropic" | "xai"): Promise<ConnectionTestResult> {
  const keys = await loadWebKeys();
  const plain = (status: number, label: string) =>
    status === 401 || status === 403
      ? `${label} 키가 올바르지 않아요. 복사할 때 앞뒤 빈칸이 들어가지 않았는지 확인하세요.`
      : status === 402
        ? `${label} 크레딧(잔액)이 부족해요.`
        : status === 429
          ? `${label} 사용 한도에 걸렸어요. 잠시 뒤 다시 테스트하세요.`
          : `${label}에 연결하지 못했어요 (HTTP ${status}).`;
  const get = async (url: string, headers: Record<string, string>, label: string): Promise<ConnectionTestResult> => {
    try {
      const r = await fetch(url, { headers, signal: AbortSignal.timeout(15_000) });
      return r.ok ? { ok: true, message: `${label}에 연결됐어요.` } : { ok: false, message: plain(r.status, label) };
    } catch {
      return { ok: false, message: `${label}에 브라우저에서 바로 연결할 수 없었어요(인터넷·브라우저 보안 제한). 분석할 때 다시 확인돼요.` };
    }
  };
  switch (target) {
    case "gemini": {
      if (!keys.gemini) return { ok: false, message: "Gemini 키를 먼저 붙여 넣으세요." };
      try {
        const ai = new GoogleGenAI({ apiKey: keys.gemini });
        await ai.models.generateContent({ model: DEFAULT_MODEL, contents: "[연결 점검] 연결 확인용 요청입니다. 'OK' 두 글자만 답하세요." });
        return { ok: true, message: "Gemini에 연결됐어요. 영상 분석을 바로 쓸 수 있어요." };
      } catch (err) {
        const e = toGeminiError(err, DEFAULT_MODEL, "analyze");
        return { ok: false, message: e.code === "INVALID_KEY" ? plain(401, "Gemini") : e.message };
      }
    }
    case "openrouter": {
      if (!keys.openrouter) return { ok: false, message: "'OpenRouter로 로그인'을 먼저 해 주세요." };
      try {
        const info = await openRouterKeyInfo(keys.openrouter);
        const credit = info.limitRemaining !== null ? ` 남은 한도 $${info.limitRemaining.toFixed(2)}.` : info.usage !== null ? ` 지금까지 $${info.usage.toFixed(2)} 사용.` : "";
        return { ok: true, message: `OpenRouter에 연결됐어요.${credit}`, info };
      } catch (err) {
        return { ok: false, message: err instanceof GeminiError ? err.message : "OpenRouter에 연결하지 못했어요." };
      }
    }
    case "openai":
      return keys.openai ? get("https://api.openai.com/v1/models", { Authorization: `Bearer ${keys.openai}` }, "OpenAI") : { ok: false, message: "OpenAI 키를 먼저 붙여 넣으세요." };
    case "xai":
      return keys.xai ? get("https://api.x.ai/v1/models", { Authorization: `Bearer ${keys.xai}` }, "Grok") : { ok: false, message: "Grok 키를 먼저 붙여 넣으세요." };
    case "anthropic":
      return keys.anthropic
        ? get("https://api.anthropic.com/v1/models", { "x-api-key": keys.anthropic, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" }, "Claude")
        : { ok: false, message: "Claude 키를 먼저 붙여 넣으세요." };
  }
}
