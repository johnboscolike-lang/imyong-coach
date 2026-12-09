import fs from "node:fs/promises";
import path from "node:path";
import {
  FileState,
  createPartFromUri,
  createUserContent,
  type GenerateContentConfig,
  type GenerateContentResponse,
} from "@google/genai";
import { z } from "zod";
import type { CheckEvent, CheckPayload, CheckStepId, CheckStepStatus, CheckTier } from "@/lib/check/types";
import type { GeminiErrorCode } from "@/lib/gemini/events";
import { createGeminiClient, getGeminiConfig, resolveModel } from "@/lib/gemini/server/config";
import { GeminiError, isMediaResolutionRejection, toGeminiError, transientRetryDelay } from "@/lib/gemini/server/errors";
import { ndjsonResponse } from "@/lib/gemini/server/ndjson";
import { parseModelJson } from "@/lib/gemini/server/normalize";
import { toGeminiJsonSchema } from "@/lib/gemini/server/schema";
import { NO_KEY_MESSAGE, sleep, withRetry } from "@/lib/gemini/server/util";
import { guardFailNdjson, guardRequest, meterAi } from "@/lib/server/guard";
import { MODEL_OPTIONS, estimateCostUsd, modelLabel } from "@/lib/models";

/**
 * POST /api/gemini/check  (JSON: { model })
 * 연결 점검: ① 키가 있는지 ② 고른 모델에 짧은 글을 보내 키·모델 확인 ③ 유료 전용 모델로 결제 등급 확인
 * ④ 3초짜리 점검용 영상(파란 화면 + 신호음)을 올려 AI가 보게 하기 → 바로 지움.
 * 실제 분석과 같은 경로(Files API 업로드, JSON 스키마 응답)를 쓰고, 비용은 1원 남짓입니다.
 */

const CHECK_VIDEO = path.join(process.cwd(), "assets", "connection-check.mp4");
/** 점검 요청 표시 — 테스트용 가짜 서버가 알아보는 데도 씀 */
const MARK = "[연결 점검]";
const TEXT_PROMPT = `${MARK} 연결 확인용 요청입니다. 'OK' 두 글자만 답하세요.`;
const VIDEO_SYSTEM = `${MARK} 연결 확인용 요청입니다. 영상을 보고 묻는 것만 짧게 JSON으로 답하세요.`;
const VIDEO_PROMPT = "이 영상의 화면 전체를 채운 색(한국어 한 단어), 신호음(삐 소리)이 들리는지, 영상 길이(초)를 알려 주세요.";

const videoAnswerSchema = z.object({
  color: z.string().max(40).describe("화면을 채운 색 (한국어 한 단어)"),
  hasSound: z.boolean().describe("신호음이 들리면 true"),
  seconds: z.number().min(0).max(600).describe("영상 길이(초)"),
});

const secs = (t0: number) => ((Date.now() - t0) / 1000).toFixed(1);

export async function POST(request: Request) {
  const guard = await guardRequest(request);
  if (!guard.ok) return guardFailNdjson(guard);
  const config = getGeminiConfig();
  let payload: CheckPayload = { model: null };
  try {
    const body = (await request.json()) as Partial<CheckPayload>;
    payload = { model: typeof body?.model === "string" ? body.model.slice(0, 100) : null };
  } catch {
    /* 기본 모델로 점검 */
  }
  const model = resolveModel(config, payload.model);
  const label = modelLabel(model);
  const probe = MODEL_OPTIONS.find((m) => m.paidOnly);
  const freeModel = MODEL_OPTIONS.find((m) => !m.paidOnly);
  const metered = config.mock ? null : await meterAi(guard.caller, { kind: "check", engine: "gemini", paidBy: "server", model });
  if (metered && !metered.ok) return guardFailNdjson(metered);

  return ndjsonResponse<CheckEvent>(request, async (send, signal) => {
    const started = Date.now();
    let failed = false;
    let tier: CheckTier = null;
    let cost = 0;
    let costKnown = false;

    const step = (id: CheckStepId, status: CheckStepStatus, message: string, extra?: { code?: GeminiErrorCode; detail?: string }) => {
      if (status === "fail") failed = true;
      send({ type: "step", id, status, message, ...(extra ?? {}) });
    };
    const fail = (id: CheckStepId, err: unknown, m: string, context: "upload" | "analyze" = "analyze") => {
      const e = toGeminiError(err, m, context);
      console.error("[api/gemini/check]", id, e.code, err);
      step(id, "fail", e.message, { code: e.code, detail: e.detail });
      return e;
    };
    const finish = () => {
      metered?.ticket.finish({ ok: !failed, model, usage: null });
      send({ type: "done", ok: !failed, model, tier, mock: config.mock, elapsedMs: Date.now() - started, costUsd: costKnown ? cost : null });
    };
    const addUsage = (m: string, res: GenerateContentResponse) => {
      const u = res.usageMetadata;
      const c = estimateCostUsd(
        m,
        u
          ? { prompt: u.promptTokenCount ?? null, output: u.candidatesTokenCount ?? null, thoughts: u.thoughtsTokenCount ?? null, total: u.totalTokenCount ?? null }
          : null,
      );
      if (c !== null) {
        cost += c;
        costKnown = true;
      }
    };
    const retry = (id: CheckStepId) => ({
      signal,
      retryDelay: transientRetryDelay,
      maxRetries: 1,
      onRetry: (_attempt: number, delayMs: number) =>
        step(id, "running", `Gemini가 혼잡해 ${Math.round(delayMs / 1000)}초 뒤 다시 시도해요…`),
    });

    if (config.mock) {
      step("key", "ok", "모의 모드(GEMINI_MOCK=1)라 실제 AI에는 연결하지 않아요.");
      for (const id of ["model", "tier", "video"] as const) step(id, "skip", "모의 모드에서는 확인하지 않아요.");
      return finish();
    }
    if (!config.apiKey) {
      step("key", "fail", NO_KEY_MESSAGE, { code: "NO_API_KEY" });
      for (const id of ["model", "tier", "video"] as const) step(id, "skip", "키를 넣은 뒤 확인할 수 있어요.");
      return finish();
    }
    step("key", "ok", "API 키가 설정되어 있어요.");

    const ai = createGeminiClient({ ...config, apiKey: config.apiKey });
    const ask = async (m: string, id: CheckStepId) => {
      const res = await withRetry(
        () => ai.models.generateContent({ model: m, contents: TEXT_PROMPT, config: { abortSignal: signal } }),
        retry(id),
      );
      if (!res.text?.trim()) throw new GeminiError("BAD_RESPONSE", "AI가 빈 응답을 보냈어요. 잠시 뒤 다시 점검해 보세요.");
      addUsage(m, res);
      return res;
    };

    /* ② 키·모델 */
    step("model", "running", `${label}에 짧은 질문을 보내는 중…`);
    let modelOk = false;
    let modelErr: GeminiError | null = null;
    try {
      const t0 = Date.now();
      await ask(model, "model");
      modelOk = true;
      step("model", "ok", `키가 맞고 ${label} 모델을 쓸 수 있어요 (${secs(t0)}초).`);
    } catch (err) {
      if (signal.aborted) return;
      modelErr = fail("model", err, model);
    }
    if (modelErr?.code === "INVALID_KEY") {
      for (const id of ["tier", "video"] as const) step(id, "skip", "키 문제를 먼저 해결해야 확인할 수 있어요.");
      return finish();
    }

    /* ③ 결제 등급: 유료 전용 모델을 쓸 수 있는지로 판단 */
    const paidMessage = `유료 등급(결제 연결됨)이에요. ${probe?.label ?? "모든 모델"}도 쓸 수 있고, 올린 영상과 응답이 서비스 개선에 쓰이지 않아요.`;
    const freeMessage = `무료 등급이에요. ${freeModel?.label ?? "기본 모델"}로 분석할 수 있어요(${probe?.label ?? "유료 모델"}은 결제 연결 후). 무료 등급은 Google이 영상과 응답을 서비스 개선에 활용할 수 있어요.`;
    if (!probe) {
      step("tier", "skip", "등급을 알아볼 유료 전용 모델이 목록에 없어요.");
    } else if (probe.id === model && modelOk) {
      tier = "paid";
      step("tier", "ok", paidMessage);
    } else if (probe.id === model && modelErr?.code === "PAID_ONLY") {
      tier = "free";
      step("tier", "warn", freeMessage);
    } else if (modelErr) {
      step("tier", "skip", "모델 문제를 먼저 해결해야 확인할 수 있어요.");
    } else {
      step("tier", "running", "결제 등급 확인 중…");
      try {
        await ask(probe.id, "tier");
        tier = "paid";
        step("tier", "ok", paidMessage);
      } catch (err) {
        if (signal.aborted) return;
        const e = toGeminiError(err, probe.id, "analyze");
        if (e.code === "PAID_ONLY") {
          tier = "free";
          step("tier", "warn", freeMessage);
        } else {
          step("tier", "warn", `등급은 확인하지 못했어요 — ${e.message}`, { code: e.code, detail: e.detail });
        }
      }
    }

    /* ④ 영상 올리기 → 처리 → AI가 보기 (실제 분석과 같은 경로) */
    if (!modelOk) {
      step(
        "video",
        "skip",
        modelErr?.code === "PAID_ONLY" && freeModel
          ? `무료 등급에서는 ${label}을(를) 쓸 수 없어 건너뛰었어요. ${freeModel.label}을(를) 고르고 다시 점검해 보세요.`
          : "모델 문제를 먼저 해결해야 확인할 수 있어요.",
      );
      return finish();
    }
    let video: Buffer;
    try {
      video = await fs.readFile(CHECK_VIDEO);
    } catch {
      step("video", "skip", "점검용 영상 파일(assets/connection-check.mp4)이 없어 건너뛰었어요. 업데이트로 프로그램을 다시 받아 보세요.");
      return finish();
    }
    step("video", "running", "점검용 영상(3초)을 올리는 중…");
    let fileName: string | undefined;
    let phase: "upload" | "analyze" = "upload";
    try {
      const t0 = Date.now();
      let file = await withRetry(
        () =>
          ai.files.upload({
            file: new Blob([new Uint8Array(video)], { type: "video/mp4" }),
            config: { mimeType: "video/mp4", displayName: "imyong-connection-check", abortSignal: signal },
          }),
        retry("video"),
      );
      fileName = file.name;
      if (!fileName) throw new GeminiError("UPLOAD_FAILED", "Gemini 업로드 응답에 파일 이름이 없어요.");
      step("video", "running", "Gemini가 영상을 처리하는 중…");
      const deadline = Date.now() + 90_000;
      while (file.state !== FileState.ACTIVE) {
        if (signal.aborted) return;
        if (file.state === FileState.FAILED) throw new GeminiError("UPLOAD_FAILED", "Gemini가 점검용 영상을 처리하지 못했어요.");
        if (Date.now() > deadline) throw new GeminiError("UPLOAD_FAILED", "Gemini의 영상 처리가 너무 오래 걸려요. 잠시 뒤 다시 점검해 보세요.");
        await sleep(1500, signal);
        const name = fileName;
        file = await withRetry(() => ai.files.get({ name, config: { abortSignal: signal } }), retry("video"));
      }
      if (!file.uri) throw new GeminiError("UPLOAD_FAILED", "Gemini 업로드 응답에 파일 주소가 없어요.");

      phase = "analyze";
      step("video", "running", "AI가 영상을 보는 중…");
      const contents = [createUserContent([createPartFromUri(file.uri, file.mimeType ?? "video/mp4"), { text: VIDEO_PROMPT }])];
      const cfg: GenerateContentConfig = {
        systemInstruction: VIDEO_SYSTEM,
        responseMimeType: "application/json",
        responseJsonSchema: toGeminiJsonSchema(videoAnswerSchema),
        mediaResolution: config.mediaResolution,
        abortSignal: signal,
      };
      const call = (c: GenerateContentConfig) => withRetry(() => ai.models.generateContent({ model, contents, config: c }), retry("video"));
      let res: GenerateContentResponse;
      try {
        res = await call(cfg);
      } catch (err) {
        if (!isMediaResolutionRejection(err)) throw err;
        const { mediaResolution: _drop, ...rest } = cfg;
        void _drop;
        res = await call(rest);
      }
      addUsage(model, res);
      const parsed = videoAnswerSchema.safeParse(parseModelJson(res.text ?? ""));
      if (!parsed.success) throw new GeminiError("BAD_RESPONSE", "AI가 영상은 받았지만 답 형식이 맞지 않았어요. 다시 점검해 보세요.");
      const a = parsed.data;
      const sawBlue = /파랑|파란|남색|청색|blue|navy/i.test(a.color);
      step(
        "video",
        "ok",
        `영상 올리기부터 AI 분석까지 돼요 (${secs(t0)}초). AI가 본 내용: ${a.color.trim() || "색 모름"} 화면 · 신호음 ${a.hasSound ? "들림" : "못 들음"} · 약 ${Math.round(a.seconds)}초` +
          (sawBlue ? "" : " (실제는 파란 화면이에요. 색은 다르게 봤지만 연결에는 문제없어요)"),
      );
    } catch (err) {
      if (signal.aborted) return;
      fail("video", err, model, phase);
    } finally {
      if (fileName) {
        const name = fileName;
        ai.files.delete({ name }).catch(() => {});
      }
    }
    finish();
  });
}
