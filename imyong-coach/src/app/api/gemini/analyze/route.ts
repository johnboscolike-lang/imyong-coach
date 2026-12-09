import {
  FinishReason,
  createPartFromBase64,
  createPartFromUri,
  createUserContent,
  type GenerateContentConfig,
  type GenerateContentResponseUsageMetadata,
  type Part,
} from "@google/genai";
import { analyzePayloadSchema, type AnalyzeEvent, type AnalyzePayload, type TokenUsage } from "@/lib/gemini/events";
import { createGeminiClient, getGeminiConfig, resolveModel } from "@/lib/gemini/server/config";
import {
  GeminiError,
  isMediaResolutionRejection,
  isSchemaRejection,
  toGeminiError,
  transientRetryDelay,
} from "@/lib/gemini/server/errors";
import { recordJobEvent, startJob } from "@/lib/gemini/server/jobs";
import { ndjsonResponse } from "@/lib/gemini/server/ndjson";
import { parseModelJson, toReport } from "@/lib/gemini/server/normalize";
import { PROMPT_VERSION, buildPerceptionInstruction, buildSystemInstruction, buildUserPrompt } from "@/lib/gemini/server/prompt";
import { lintReport, summarizeIssues } from "@/lib/quality/reportLint";
import { toGeminiJsonSchema } from "@/lib/gemini/server/schema";
import { NO_KEY_MESSAGE, sleep, withRetry, withTimeout } from "@/lib/gemini/server/util";
import { resolveJudge } from "@/lib/ai/engines";
import { openRouterApi } from "@/lib/ai/engines";
import { judgeRetryDelay } from "@/lib/ai/judges";
import { openRouterModels, openRouterVideoJson, pickPerceptionModel } from "@/lib/ai/openrouter";
import { judgeSystem, judgeToReport, judgeUserText, perceive, perceptionSchema } from "@/lib/ai/twoStage";
import { isLocalUpload, readLocalUpload } from "@/lib/server/localUploads";
import { getEnv } from "@/lib/server/env";
import { guardFailNdjson, guardRequest, isSpentError, meterAi } from "@/lib/server/guard";
import { log } from "@/lib/server/log";
import {
  MAX_ATTACHMENTS,
  MAX_ATTACHMENT_TOTAL,
  MAX_IMAGE_BYTES,
  MAX_PDF_BYTES,
  attachmentKind,
  attachmentMime,
} from "@/lib/attachments";
import { formatBytes } from "@/lib/format";
import { SAMPLE_REPORTS } from "@/lib/mock/sampleReport";
import { getRubric } from "@/lib/rubrics";
import { buildResponseSchema, type AnalysisReport } from "@/lib/schema/report";
import { mergeRuns } from "@/lib/consistency";

/**
 * POST /api/gemini/analyze  (multipart: payload(JSON), image?(문제지))
 * 업로드된 영상 + 문제지 + 채점표 지시문으로 Gemini 멀티모달 분석을 요청하고,
 * 채점표 스키마로 구조화된 JSON(Structured Output)을 받아 검증한 뒤 리포트로 돌려줍니다.
 */

export async function POST(request: Request) {
  const guard = await guardRequest(request);
  if (!guard.ok) return guardFailNdjson(guard);
  const caller = guard.caller;
  const config = getGeminiConfig();
  let payload: AnalyzePayload | null = null;
  let files: File[] = [];
  let badRequest = "분석 요청 형식이 올바르지 않습니다.";
  try {
    const form = await request.formData();
    payload = analyzePayloadSchema.parse(JSON.parse(String(form.get("payload"))));
    // 문제지 첨부 (예전 화면의 단일 'image'도 받음)
    files = [...form.getAll("files"), ...form.getAll("image")].filter((v): v is File => v instanceof File && v.size > 0);
    const problem = checkAttachments(files);
    if (problem) {
      badRequest = problem;
      payload = null;
    }
  } catch {
    payload = null;
  }

  // 화면에서 고른 모델 (허용 목록에 없으면 기본 모델)
  const model = resolveModel(config, payload?.model);
  // 채점 엔진: gemini(영상 직접) 또는 2단계(Gemini 인식 → 고른 엔진 채점)
  const engine = payload?.engine ?? "gemini";
  const metered =
    payload && !config.mock
      ? await meterAi(caller, { kind: "analyze", engine, paidBy: engine === "chatgpt" ? "user-plan" : "server", model })
      : null;
  if (metered && !metered.ok) return guardFailNdjson(metered);
  const ticket = metered?.ticket;
  // 작업 번호가 있으면 창이 닫혀(연결이 끊겨)도 분석을 계속하고 결과를 보관. 사용자가 '취소'할 때만 멈춤
  let jobId = payload?.jobId ?? null;
  const jobSignal = jobId ? startJob(jobId, caller.id) : null;
  if (jobId && !jobSignal) jobId = null; // 다른 사용자의 작업 번호 → 복구 없이 진행

  return ndjsonResponse<AnalyzeEvent>(request, async (sendToClient, clientSignal) => {
    // 사용자 취소(또는 창 닫힘) + 전체 제한 시간
    const { signal, timedOut } = withTimeout(jobSignal ?? clientSignal, getEnv().AI_TIMEOUT_MS);
    const send = (event: AnalyzeEvent) => {
      sendToClient(event);
      if (jobId) recordJobEvent(jobId, event);
      // ponytail: 2단계는 인식(Gemini) 비용만 가격표로 셈. OpenAI·Claude·Grok 서버 키 비용은 가격표에 넣으면 같이 셈
      if (event.type === "done") ticket?.finish({ ok: true, model: event.meta.perception?.model ?? event.meta.model, usage: event.meta.perception?.usage ?? event.meta.usage });
      if (event.type === "error") ticket?.finish({ ok: false, spent: isSpentError(event.code), model, usage: null });
    };
    const started = Date.now();
    try {
      if (!payload) throw new GeminiError("BAD_REQUEST", badRequest);
      const previous = payload.previous ?? null;
      if (config.mock) return await runMock(payload, send, signal, started);
      // Gemini 키 없이 OpenRouter로 올린 영상(local://)은 2단계 분석의 인식을 OpenRouter가 맡음
      const localFile = isLocalUpload(payload.file.uri);
      if (!config.apiKey && (engine === "gemini" || !localFile)) throw new GeminiError("NO_API_KEY", NO_KEY_MESSAGE);
      const ai = config.apiKey ? createGeminiClient({ ...config, apiKey: config.apiKey }) : null;
      const attachments = await Promise.all(
        files.map(async (f) => ({ mime: attachmentMime(f), name: f.name, base64: Buffer.from(await f.arrayBuffer()).toString("base64") })),
      );
      const userPrompt = buildUserPrompt({
        mode: payload.mode,
        promptText: payload.promptText,
        attachments: {
          images: files.filter((f) => attachmentKind(f) === "image").length,
          pdfs: files.filter((f) => attachmentKind(f) === "pdf").length,
        },
        durationSec: payload.durationSec,
        timeLimits: payload.timeLimits,
        previous,
        requests: payload.customInstructions ?? "",
        exemplars: payload.exemplars,
      });
      const parts: Part[] = [
        createPartFromUri(payload.file.uri, payload.file.mimeType),
        ...attachments.map((a) => createPartFromBase64(a.base64, a.mime)),
        { text: userPrompt },
      ];

      const systemInstruction = buildSystemInstruction(payload.mode, { followUp: previous !== null });
      const jsonSchema = toGeminiJsonSchema(
        buildResponseSchema(getRubric(payload.mode), previous?.items.map((p) => p.id) ?? []),
      );
      const baseConfig: GenerateContentConfig = {
        systemInstruction,
        responseMimeType: "application/json",
        mediaResolution: config.mediaResolution,
        maxOutputTokens: 65536,
        abortSignal: signal,
        // 2.5 계열은 낮은 temperature로 채점 일관성↑ (3·4 계열은 temperature를 무시하므로 지정하지 않음)
        ...(model.startsWith("gemini-2") ? { temperature: 0.4 } : {}),
        // 3·4 계열: 추론 깊이 (설정한 경우만)
        ...(config.thinkingLevel && !model.startsWith("gemini-2")
          ? { thinkingConfig: { thinkingLevel: config.thinkingLevel } }
          : {}),
      };
      const baseRequest = { model, contents: [createUserContent(parts)] };

      if (engine !== "gemini") {
        // 2단계: ① Gemini가 영상에서 발화·비언어 행동만 기록 → ② 고른 엔진이 같은 채점표·지시문으로 채점
        const target = await resolveJudge(engine, getEnv());
        const retryStatus = (attempt: number, delayMs: number) =>
          send({ type: "status", message: `서버가 혼잡해 ${Math.round(delayMs / 1000)}초 뒤 자동으로 다시 요청합니다 (${attempt}/2)` });
        send({ type: "status", message: `① ${ai && !localFile ? "Gemini" : "OpenRouter의 영상 모델"}이(가) 영상에서 말과 행동을 기록하는 중… (1~3분)` });
        const env = getEnv();
        let perceptionModel = model;
        const { perception, usage: perceptionUsage } =
          ai && !localFile
            ? await perceive({
                ai,
                model,
                baseConfig: { mediaResolution: baseConfig.mediaResolution, thinkingConfig: baseConfig.thinkingConfig },
                file: payload.file,
                mode: payload.mode,
                durationSec: payload.durationSec,
                signal,
                onRetry: retryStatus,
              })
            : await (async () => {
                const video = await readLocalUpload(payload.file.uri);
                if (!video) throw new GeminiError("FILE_EXPIRED", "보관한 분석용 영상이 만료되었어요. 다시 업로드합니다.");
                if (!env.OPENROUTER_API_KEY) throw new GeminiError("NO_API_KEY", NO_KEY_MESSAGE);
                const picked = env.OPENROUTER_PERCEPTION_MODEL ?? pickPerceptionModel(await openRouterModels({ base: openRouterApi(env) }));
                if (!picked) throw new GeminiError("SERVER_BUSY", "OpenRouter에서 영상을 읽을 모델을 찾지 못했어요. 잠시 뒤 다시 시도하세요.");
                perceptionModel = picked;
                const r = await withRetry(
                  () =>
                    openRouterVideoJson({
                      key: env.OPENROUTER_API_KEY!,
                      model: picked,
                      system: buildPerceptionInstruction(payload.mode),
                      text: `영상 길이: ${payload.durationSec ? `${Math.round(payload.durationSec)}초` : "알 수 없음"}. 지시대로 기록해 JSON으로 답하세요.`,
                      video: { mime: payload.file.mimeType, base64: video.toString("base64") },
                      schema: perceptionSchema,
                      signal,
                      base: openRouterApi(env),
                    }),
                  { signal, retryDelay: judgeRetryDelay, onRetry: retryStatus },
                );
                return { perception: r.value, usage: r.usage };
              })();
        send({ type: "status", message: `② ${target.label}이(가) 채점표로 리포트를 쓰는 중… (${target.paidBy === "user-plan" ? "ChatGPT 플랜 사용" : "API 키 사용"})` });
        let lastProgress = 0;
        const { report, usage } = await judgeToReport({
          judge: target.judge,
          system: judgeSystem(systemInstruction, payload.mode, previous?.items.map((p) => p.id) ?? []),
          userText: judgeUserText(userPrompt, perception),
          attachments,
          perception,
          mode: payload.mode,
          durationSec: payload.durationSec,
          previous,
          signal,
          onChars: (chars) => {
            if (Date.now() - lastProgress < 400) return;
            lastProgress = Date.now();
            send({ type: "progress", chars });
          },
          onRetry: retryStatus,
        });
        log.info("analyze.done", {
          user: caller.id,
          engine,
          model: target.model,
          mode: payload.mode,
          promptVersion: PROMPT_VERSION,
          elapsedMs: Date.now() - started,
          quality: summarizeIssues(lintReport(report, { durationSec: payload.durationSec })),
        });
        send({
          type: "done",
          report,
          meta: {
            model: target.model,
            engine,
            paidBy: target.paidBy,
            perception: { model: perceptionModel, usage: perceptionUsage, by: ai && !localFile ? "gemini" : "openrouter" },
            promptVersion: PROMPT_VERSION,
            mock: false,
            elapsedMs: Date.now() - started,
            usage,
            schemaFallback: true,
          },
        });
        return;
      }

      // 아래는 영상 직접 분석 (Gemini 키 필요)
      if (!ai) throw new GeminiError("NO_API_KEY", NO_KEY_MESSAGE);
      const repeat = payload.repeat === 2 ? 2 : 1;
      const pl = payload;
      const waitingMessage =
        repeat === 2
          ? "AI가 영상을 두 번 채점하는 중… (점수 안정화 · 영상 길이·모델에 따라 1~5분)"
          : "AI가 영상을 보고 채점하는 중… (영상 길이·모델에 따라 1~5분)";
      send({ type: "status", message: waitingMessage });
      /** 서버 혼잡(5xx)·분당 한도(429)·연결 끊김이면 잠시 뒤 자동으로 다시 요청 */
      const retrying = <T,>(fn: () => Promise<T>) =>
        withRetry(fn, {
          signal,
          retryDelay: transientRetryDelay,
          onRetry: (attempt, delayMs, err) => {
            console.warn(`[api/gemini/analyze] transient error, retry ${attempt} in ${delayMs}ms:`, err);
            send({
              type: "status",
              message: `Gemini가 혼잡해 ${Math.round(delayMs / 1000)}초 뒤 자동으로 다시 요청합니다 (${attempt}/2)`,
            });
          },
        }).then((result) => {
          send({ type: "status", message: waitingMessage });
          return result;
        });
      let schemaFallback = false;
      /** 모델이 영상 해상도 설정을 거부하면 그 설정만 빼고 한 번 더 요청 */
      const openStream = async (cfg: GenerateContentConfig) => {
        try {
          return await ai.models.generateContentStream({ ...baseRequest, config: cfg });
        } catch (err) {
          if (!cfg.mediaResolution || !isMediaResolutionRejection(err)) throw err;
          console.warn("[api/gemini/analyze] mediaResolution rejected, retrying without it:", err);
          const { mediaResolution: _drop, ...rest } = cfg;
          void _drop;
          return await ai.models.generateContentStream({ ...baseRequest, config: rest });
        }
      };

      // 진행률: 채점을 두 번 하면 두 결과의 평균 글자 수
      const charsByRun = Array.from({ length: repeat }, () => 0);
      let lastProgress = 0;
      const reportProgress = (run: number, chars: number, force = false) => {
        charsByRun[run] = chars;
        if (!force && Date.now() - lastProgress <= 400) return;
        send({ type: "progress", chars: Math.round(charsByRun.reduce((a, b) => a + b, 0) / repeat) });
        lastProgress = Date.now();
      };

      /** 한 번 채점 (스트리밍으로 받아 검증된 리포트로) */
      const runOnce = async (run: number) => {
        let stream;
        try {
          stream = await retrying(() => openStream({ ...baseConfig, responseJsonSchema: jsonSchema }));
        } catch (err) {
          if (!isSchemaRejection(err)) throw err;
          // 스키마가 너무 복잡하다고 거부되면, 스키마를 지시문에 넣고 JSON 모드로 다시 요청 (응답은 동일하게 검증)
          console.warn("[api/gemini/analyze] responseJsonSchema rejected, falling back:", err);
          schemaFallback = true;
          send({ type: "status", message: "응답 형식을 지시문으로 전달해 다시 요청하는 중…" });
          stream = await retrying(() =>
            openStream({
              ...baseConfig,
              systemInstruction: `${systemInstruction}\n\n[응답 JSON 스키마 — 이 구조를 정확히 따르세요]\n${JSON.stringify(jsonSchema)}`,
            }),
          );
        }

        let text = "";
        let usage: GenerateContentResponseUsageMetadata | undefined;
        let finishReason: FinishReason | undefined;
        let blockReason: string | undefined;
        for await (const chunk of stream) {
          if (signal.aborted) throw new DOMException("취소됨", "AbortError");
          const piece = chunk.text;
          if (piece) {
            text += piece;
            reportProgress(run, text.length);
          }
          if (chunk.usageMetadata) usage = chunk.usageMetadata;
          const reason = chunk.candidates?.[0]?.finishReason;
          if (reason) finishReason = reason;
          if (chunk.promptFeedback?.blockReason) blockReason = String(chunk.promptFeedback.blockReason);
        }
        reportProgress(run, text.length, true);

        if (blockReason) throw new GeminiError("BLOCKED", `Gemini가 요청을 차단했습니다 (${blockReason}).`);
        if (finishReason === FinishReason.MAX_TOKENS) {
          throw new GeminiError("TRUNCATED", "AI 응답이 너무 길어 중간에 잘렸습니다. 다시 시도해 주세요.");
        }
        if (!text.trim()) {
          throw new GeminiError("BAD_RESPONSE", `AI가 빈 응답을 보냈습니다${finishReason ? ` (${finishReason})` : ""}. 다시 시도해 주세요.`);
        }
        return { report: toReport(parseModelJson(text), pl.mode, pl.durationSec, previous), usage: toUsage(usage) };
      };

      let report: AnalysisReport;
      let usage: TokenUsage | null;
      let runs = 1;
      if (repeat === 1) {
        ({ report, usage } = await runOnce(0));
      } else {
        // 점수 안정화: 같은 요청을 두 번 동시에 보내 점수를 평균 (한쪽이 실패하면 성공한 결과만)
        const settled = await Promise.allSettled([runOnce(0), runOnce(1)]);
        if (signal.aborted) return;
        const ok = settled.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
        if (ok.length === 0) throw (settled[0] as PromiseRejectedResult).reason;
        if (ok.length < settled.length) console.warn("[api/gemini/analyze] one of two runs failed:", settled.find((r) => r.status === "rejected"));
        report = mergeRuns(
          ok.map((o) => o.report),
          getRubric(pl.mode),
        );
        usage = sumUsage(ok.map((o) => o.usage));
        runs = ok.length;
      }

      log.info("analyze.done", {
        user: caller.id,
        model,
        mode: pl.mode,
        promptVersion: PROMPT_VERSION,
        elapsedMs: Date.now() - started,
        quality: summarizeIssues(lintReport(report, { durationSec: pl.durationSec })),
      });
      send({
        type: "done",
        report,
        meta: {
          model,
          engine: "gemini",
          paidBy: getEnv().hosted ? "server" : "own-key",
          promptVersion: PROMPT_VERSION,
          mock: false,
          elapsedMs: Date.now() - started,
          usage,
          schemaFallback,
          ...(repeat === 2 ? { runs } : {}),
        },
      });
    } catch (err) {
      if (timedOut()) {
        send({ type: "error", code: "SERVER_BUSY", message: "AI 응답이 제한 시간 안에 끝나지 않았어요. 잠시 뒤 다시 분석해 주세요." });
        return;
      }
      if (signal.aborted) {
        ticket?.finish({ ok: false, spent: true, model, usage: null });
        return;
      }
      const e = toGeminiError(err, model, "analyze");
      log.error("analyze.failed", { user: caller.id, code: e.code, model, err });
      send({ type: "error", code: e.code, message: e.message, detail: e.detail });
    }
  });
}

/** 문제지 첨부 검사 (문제가 있으면 안내 문구) */
function checkAttachments(files: File[]): string | null {
  if (files.length > MAX_ATTACHMENTS) return `문제지는 ${MAX_ATTACHMENTS}개까지 첨부할 수 있어요.`;
  for (const f of files) {
    const kind = attachmentKind(f);
    if (!kind) return `'${f.name}'은(는) 첨부할 수 없는 형식이에요. 사진(JPG·PNG 등)이나 PDF만 올려 주세요.`;
    if (kind === "image" && f.size > MAX_IMAGE_BYTES) return `'${f.name}' 사진이 너무 커요(${formatBytes(MAX_IMAGE_BYTES)} 이하).`;
    if (kind === "pdf" && f.size > MAX_PDF_BYTES) return `'${f.name}' PDF가 너무 커요(${formatBytes(MAX_PDF_BYTES)} 이하).`;
  }
  const total = files.reduce((sum, f) => sum + f.size, 0);
  if (total > MAX_ATTACHMENT_TOTAL) {
    return `첨부한 문제지가 모두 ${formatBytes(total)}로 너무 커요(합계 ${formatBytes(MAX_ATTACHMENT_TOTAL)} 이하). 일부를 빼거나 PDF 대신 필요한 쪽만 캡처해 올려 주세요.`;
  }
  return null;
}

/** 여러 번 채점한 토큰 사용량 합계 (비용 계산용) */
function sumUsage(list: (TokenUsage | null)[]): TokenUsage | null {
  const present = list.filter((u): u is TokenUsage => u !== null);
  if (present.length === 0) return null;
  const add = (k: keyof TokenUsage) => (present.some((u) => u[k] !== null) ? present.reduce((sum, u) => sum + (u[k] ?? 0), 0) : null);
  return { prompt: add("prompt"), output: add("output"), thoughts: add("thoughts"), total: add("total") };
}

function toUsage(u: GenerateContentResponseUsageMetadata | undefined): TokenUsage | null {
  if (!u) return null;
  return {
    prompt: u.promptTokenCount ?? null,
    output: u.candidatesTokenCount ?? null,
    thoughts: u.thoughtsTokenCount ?? null,
    total: u.totalTokenCount ?? null,
  };
}

/** GEMINI_MOCK=1: API 호출 없이 샘플 리포트를 같은 검증 경로로 돌려줌 (화면 흐름 테스트용) */
async function runMock(payload: AnalyzePayload, send: (e: AnalyzeEvent) => void, signal: AbortSignal, started: number) {
  send({ type: "status", message: "모의 분석 중 (GEMINI_MOCK=1 — 실제 AI 분석이 아닙니다)" });
  const { mode: _mode, followUp: _fu, ...body } = structuredClone(SAMPLE_REPORTS[payload.mode]);
  void _mode;
  void _fu;
  const previous = payload.previous ?? null;
  // 지난 기록과 비교하는 경우: 판정을 돌아가며 채운 샘플
  const statuses = ["improved", "partly", "not_yet", "not_observed"] as const;
  const sample = previous
    ? {
        ...body,
        followUp: {
          items: previous.items.map((p, i) => ({
            id: p.id,
            status: statuses[i % statuses.length],
            evidence: "모의 판정입니다 (실제 AI 분석이 아닙니다).",
            at: "",
          })),
          summary: "모의 분석이라 판정은 예시입니다.",
        },
      }
    : body;
  const text = JSON.stringify(sample);
  for (let i = 1; i <= 8; i++) {
    await sleep(300, signal);
    if (signal.aborted) return;
    send({ type: "progress", chars: Math.round((text.length * i) / 8) });
  }
  const report = toReport(parseModelJson(text), payload.mode, null, previous);
  send({
    type: "done",
    report,
    meta: { model: "mock", mock: true, elapsedMs: Date.now() - started, usage: null, schemaFallback: false, promptVersion: PROMPT_VERSION },
  });
}
