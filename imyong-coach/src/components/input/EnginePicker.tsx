"use client";

import { useCallback, useEffect, useState } from "react";
import clsx from "clsx";
import { ExternalLink, Scale } from "lucide-react";
import { CHATGPT_USAGE_URL, paidByLabel, type ChatgptStatus, type EngineId } from "@/lib/ai/types";
import { loadSavedEngine, saveEngine } from "@/lib/modelChoice";
import { useSessionStore } from "@/lib/store";

/**
 * 채점 엔진 고르기 + ChatGPT 플랜 연결.
 * 기본은 Gemini(영상 직접 분석). 다른 엔진은 2단계(Gemini가 영상에서 말·행동 기록 → 고른 엔진이 채점).
 * 어떤 계정·키가 비용을 내는지 항상 보여 줍니다.
 */
export function EnginePicker() {
  const config = useSessionStore((s) => s.serverConfig);
  const engine = useSessionStore((s) => s.engine);
  const setEngine = useSessionStore((s) => s.setEngine);
  const engines = config?.engines;
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const choose = useCallback(
    (id: EngineId) => {
      setEngine(id);
      saveEngine(id);
    },
    [setEngine],
  );

  // 처음: 저장해 둔 엔진이 지금 쓸 수 있으면 그것으로
  useEffect(() => {
    if (!engines) return;
    const saved = loadSavedEngine();
    const usable = engines.find((e) => e.id === saved && e.available);
    if (usable && usable.id !== useSessionStore.getState().engine) setEngine(usable.id);
    if (!engines.find((e) => e.id === useSessionStore.getState().engine)?.available) setEngine("gemini");
  }, [engines, setEngine]);

  // ChatGPT 로그인에서 돌아온 경우 (/?chatgpt=connected|error&message=…)
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const result = q.get("chatgpt");
    if (!result) return;
    const text = result === "connected" ? { ok: true, text: "ChatGPT를 연결했어요." } : { ok: false, text: q.get("message") ?? "ChatGPT 연결에 실패했어요." };
    window.history.replaceState(null, "", window.location.pathname);
    if (result === "connected") saveEngine("chatgpt");
    void reloadServerConfig().then(() => setNotice(text)); // 엔진 목록 다시 받기
  }, []);

  if (!engines) return null;
  const visible = engines.filter((e) => e.id === "gemini" || e.id === "chatgpt" || e.available);
  const current = engines.find((e) => e.id === engine) ?? engines[0];

  return (
    <div className="space-y-2">
      <p className="flex items-center gap-1.5 text-sm font-medium text-slate-700">
        <Scale className="size-4 text-indigo-600" aria-hidden /> 채점 엔진
      </p>
      <fieldset className="grid gap-2 sm:grid-cols-2">
        <legend className="sr-only">채점 엔진 선택</legend>
        {visible.map((e) => {
          const selected = engine === e.id;
          return (
            <label
              key={e.id}
              className={clsx(
                "flex items-start gap-2.5 rounded-xl border px-3 py-2.5 transition-colors",
                "has-focus-visible:ring-2 has-focus-visible:ring-indigo-500",
                !e.available ? "cursor-not-allowed border-slate-200 bg-slate-50" : selected ? "cursor-pointer border-indigo-600 bg-indigo-50/60" : "cursor-pointer border-slate-200 bg-white hover:border-slate-300",
              )}
            >
              <input
                type="radio"
                name="analysis-engine"
                value={e.id}
                checked={selected}
                disabled={!e.available}
                onChange={() => choose(e.id)}
                className="mt-1 size-4 accent-indigo-600"
              />
              <span className="min-w-0">
                <span className="font-semibold">{e.label}</span>
                {e.model && <span className="ml-1.5 text-xs text-slate-600">{e.model}</span>}
                <span className="mt-0.5 block text-xs text-slate-600">
                  {e.available ? (e.twoStage ? "영상 인식은 Gemini, 채점은 이 엔진 (2단계)" : "영상을 직접 보고 한 번에 분석 · 가장 정확") : e.reason}
                </span>
              </span>
            </label>
          );
        })}
      </fieldset>
      {current && <p className="text-xs text-slate-600">이번 분석 비용: {paidByLabel(current.paidBy, current.id)}</p>}
      {current?.twoStage && (
        <p className="text-xs text-slate-500">
          2단계 분석은 채점 엔진이 영상을 직접 보지 않고 Gemini가 적은 발화 기록·행동 관찰로 채점해요. 자세·시선 같은 비언어 평가는 Gemini 직접 분석보다 덜 정확할 수 있어요.
        </p>
      )}
      {notice && (
        <p role={notice.ok ? "status" : "alert"} className={clsx("rounded-lg px-3 py-2 text-xs", notice.ok ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-700")}>
          {notice.text}
        </p>
      )}
      {engines.some((e) => e.id === "chatgpt") && <ChatgptCard onChanged={() => void reloadServerConfig()} />}
    </div>
  );
}

/** 엔진 목록(연결 상태 포함) 다시 받기 */
async function reloadServerConfig() {
  const res = await fetch("/api/gemini/config", { cache: "no-store" }).catch(() => null);
  if (res?.ok) useSessionStore.getState().setServerConfig(await res.json());
}

function ChatgptCard({ onChanged }: { onChanged: () => void }) {
  const [status, setStatus] = useState<ChatgptStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    fetch("/api/ai/chatgpt", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<ChatgptStatus>) : null))
      .then(setStatus)
      .catch(() => setStatus(null));
  }, []);
  useEffect(load, [load]);

  const post = async (body: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/ai/chatgpt", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string; revoked?: boolean };
      if (!res.ok) throw new Error(data.error ?? "요청이 실패했어요.");
      return data;
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      return null;
    } finally {
      setBusy(false);
    }
  };

  if (!status) return null;
  if (!status.enabled) return status.reason ? <p className="text-xs text-slate-500">ChatGPT 플랜: {status.reason}</p> : null;

  return (
    <div className="rounded-xl border border-slate-200 px-3 py-3 text-sm">
      {!status.connected ? (
        <div className="space-y-2">
          <p className="font-medium text-slate-800">내 ChatGPT 플랜으로 채점하기</p>
          <p className="text-xs text-slate-600">
            ChatGPT Plus·Pro 플랜에 포함된 사용량으로 채점해요(이 앱의 요금과 별개). OpenAI 공식 &lsquo;Sign in with ChatGPT&rsquo; 방식이고, 토큰은 이 컴퓨터에만 암호화해 저장해요. 영상·음성은 ChatGPT로 보낼 수 없어(OpenAI 제한) 영상 인식에는 Gemini 키가 필요해요.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              const r = await post({ action: "connect" });
              if (r?.url) window.location.href = r.url;
            }}
            className="h-9 rounded-lg bg-black px-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
          >
            ChatGPT로 계속하기
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          {!status.welcomed && (
            <div className="rounded-lg bg-slate-900 px-3 py-2.5 text-white">
              <p className="font-semibold">ChatGPT 플랜을 사용하고 있어요</p>
              <p className="mt-0.5 text-xs text-slate-200">
                이 앱에서 ChatGPT 엔진으로 채점하면 ChatGPT 플랜 사용량에서 차감돼요. 사용량과 이 앱의 한도는 ChatGPT 설정에서 관리할 수 있어요.
              </p>
              <button
                type="button"
                onClick={async () => {
                  await post({ action: "welcomed" });
                  load();
                }}
                className="mt-2 rounded-md bg-white px-2.5 py-1 text-xs font-semibold text-slate-900"
              >
                확인
              </button>
            </div>
          )}
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-medium text-slate-800">ChatGPT 플랜 사용 중</span>
            {status.email && <span className="text-xs text-slate-600">{status.email}</span>}
            <a href={CHATGPT_USAGE_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-xs font-medium text-indigo-700 underline">
              사용량 관리 <ExternalLink className="size-3" aria-hidden />
            </a>
          </p>
          {!status.planEnabled && <p className="text-xs text-rose-700">플랜 사용이 허용되지 않았어요. 연결을 해제하고 다시 연결하면서 허용해 주세요.</p>}
          {status.models.length > 0 && (
            <label className="flex items-center gap-2 text-xs text-slate-700">
              채점 모델
              <select
                value={status.model ?? ""}
                disabled={busy}
                onChange={async (e) => {
                  await post({ action: "model", model: e.target.value });
                  load();
                  onChanged();
                }}
                className="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs"
              >
                {status.models.map((m) => (
                  <option key={m.slug} value={m.slug}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              const r = await post({ action: "disconnect" });
              if (r && !r.revoked) setError("이 컴퓨터의 연결은 지웠지만 OpenAI 쪽 해제는 확인하지 못했어요. ChatGPT 설정에서 이 앱 연결을 끊을 수 있어요.");
              load();
              onChanged();
            }}
            className="text-xs text-slate-600 underline"
          >
            연결 해제
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-2 text-xs text-rose-700">
          {error}
        </p>
      )}
    </div>
  );
}
