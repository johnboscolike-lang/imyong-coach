"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { Check, Cpu, Download, ExternalLink, KeyRound, LoaderCircle, LogIn, ShieldCheck, Sparkles } from "lucide-react";
import { openRouterKeyInfo, openRouterModels, pickJudgeModel, type OpenRouterKeyInfo, type OpenRouterModel } from "@/lib/ai/openrouterApi";
import { CLAUDE_SUBSCRIPTION_NOTE, type ConnectionTestResult, type EngineId } from "@/lib/ai/types";
import { fetchClientConfig } from "@/lib/clientConfig";
import { saveEngine } from "@/lib/modelChoice";
import { loadSampleQuestion } from "@/lib/sample";
import { useSessionStore } from "@/lib/store";
import { loadWebKeys, maskKey, saveWebKeys, type WebKeys } from "@/lib/web/keys";
import { startWebOpenRouterLogin } from "@/lib/web/openrouterLogin";

/**
 * 웹판(휴대폰·브라우저) AI 연결 — 키는 이 브라우저에만 암호화해 저장하고, AI 요금은 내 계정이 냅니다.
 * OpenRouter 로그인(키 복사 없음)이 휴대폰에서 가장 쉬운 길. ChatGPT 구독·내 PC 모델은 PC 앱에서만.
 */
type Choice = "openrouter" | "apikey" | "chatgpt" | "local";
const RELEASES = "https://github.com/johnboscolike-lang/imyong-coach/releases/latest";

export function WebSetupWizard() {
  const router = useRouter();
  const [keys, setKeys] = useState<WebKeys | null>(null);
  const [choice, setChoice] = useState<Choice | null>(null);
  const [connected, setConnected] = useState<EngineId | null>(null);

  const reload = useCallback(async () => {
    const k = await loadWebKeys();
    setKeys({ ...k });
    const c = await fetchClientConfig();
    if (c) useSessionStore.getState().setServerConfig(c);
  }, []);
  useEffect(() => {
    queueMicrotask(() => {
      void reload();
      // OpenRouter 로그인에서 돌아온 경우 (/setup?connected=openrouter)
      if (new URLSearchParams(location.search).get("connected") === "openrouter") {
        setChoice("openrouter");
        setConnected("openrouter");
        history.replaceState(null, "", location.pathname);
      }
    });
  }, [reload]);

  const finish = async (withSample: boolean) => {
    await saveWebKeys({ onboarded: true });
    if (connected) {
      useSessionStore.getState().setEngine(connected);
      saveEngine(connected);
    }
    if (withSample) loadSampleQuestion();
    router.push("/");
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
      <header className="space-y-2">
        <p className="text-sm font-semibold text-indigo-700">처음 한 번만 · 1분</p>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">AI를 어떻게 연결할까요?</h1>
        <p className="text-slate-600">휴대폰이나 브라우저에서 바로 연습해요. AI 요금은 내가 연결한 계정이 내고, 키는 이 브라우저에만 암호화해 저장돼요(서버로 보내지 않음).</p>
      </header>

      <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="AI 연결 방법">
        <Card id="openrouter" choice={choice} onPick={setChoice} icon={Sparkles} title="OpenRouter로 로그인 (Claude 등)" badge="휴대폰 추천 · 키 복사 없음">
          로그인 한 번으로 Claude·Gemini·GPT를 내 OpenRouter 크레딧으로 써요. 영상 인식까지 이것 하나로 돼요.
        </Card>
        <Card id="apikey" choice={choice} onPick={setChoice} icon={KeyRound} title="API 키 붙여넣기" badge="추천: Gemini 무료 키">
          Gemini(무료 발급, 가장 정확)·OpenAI·Claude·Grok 키를 붙여 넣어요.
        </Card>
        <Card id="chatgpt" choice={choice} onPick={setChoice} icon={LogIn} title="ChatGPT 구독으로 로그인" badge="PC 앱에서">
          OpenAI 정책상 웹에서는 아직 쓸 수 없어요. PC 앱에서 로그인하세요.
        </Card>
        <Card id="local" choice={choice} onPick={setChoice} icon={Cpu} title="내 PC의 무료 모델" badge="PC 앱에서">
          Ollama·LM Studio는 PC 앱에서 연결해요.
        </Card>
      </div>
      <p className="text-xs text-slate-500">{CLAUDE_SUBSCRIPTION_NOTE}</p>

      {choice === "openrouter" && <OpenRouterPanel keys={keys} onConnected={() => (setConnected("openrouter"), void reload())} />}
      {choice === "apikey" && <ApiKeyPanel keys={keys} onSaved={(id) => (setConnected(id), void reload())} />}
      {(choice === "chatgpt" || choice === "local") && (
        <Panel title={choice === "chatgpt" ? "ChatGPT 구독으로 로그인" : "내 PC의 무료 모델"}>
          <p className="text-sm text-slate-700">이 연결은 PC 앱(Windows·Mac)에서 쓸 수 있어요. 휴대폰에서는 OpenRouter 로그인이나 API 키로 연결하세요.</p>
          <a href={RELEASES} target="_blank" rel="noreferrer" className="inline-flex h-11 items-center gap-2 rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white">
            <Download className="size-4" aria-hidden /> PC 앱 받기
          </a>
        </Panel>
      )}

      <p className="flex items-start gap-2 text-xs text-slate-500">
        <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden /> 분석 요청은 이 브라우저에서 고른 AI 회사로 바로 가요. 연습 영상·기록은 이 기기에만 남고, 이 사이트 서버에는 저장되지 않아요.
      </p>

      <footer className="flex flex-col gap-3 border-t border-slate-200 pt-5 sm:flex-row sm:items-center">
        <button
          type="button"
          onClick={() => void finish(true)}
          disabled={!connected}
          className="h-12 rounded-xl bg-indigo-600 px-5 text-base font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
        >
          샘플 문제로 바로 연습하기
        </button>
        <button type="button" onClick={() => void finish(false)} className="h-11 rounded-xl px-4 text-sm font-medium text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50">
          {connected ? "내 문제로 시작하기" : "나중에 연결하기"}
        </button>
      </footer>
    </div>
  );
}

function Card(props: { id: Choice; choice: Choice | null; onPick: (c: Choice) => void; icon: typeof LogIn; title: string; badge: string; children: ReactNode }) {
  const Icon = props.icon;
  const selected = props.choice === props.id;
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={() => props.onPick(props.id)}
      className={clsx(
        "flex min-h-28 flex-col items-start gap-1.5 rounded-2xl border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500",
        selected ? "border-indigo-600 bg-indigo-50/70" : "border-slate-200 bg-white hover:border-slate-300",
      )}
    >
      <span className="flex items-center gap-2 font-semibold text-slate-900">
        <Icon className="size-5 text-indigo-600" aria-hidden /> {props.title}
      </span>
      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">{props.badge}</span>
      <span className="text-sm text-slate-600">{props.children}</span>
    </button>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="font-semibold text-slate-900">{title}</h2>
      {children}
    </section>
  );
}

function TestButton({ target, onOk }: { target: "gemini" | "openrouter" | "openai" | "anthropic" | "xai"; onOk?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ConnectionTestResult | null>(null);
  return (
    <div className="space-y-2">
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const r = await (await import("@/lib/web/engine")).webTest(target);
          setResult(r);
          setBusy(false);
          if (r.ok) onOk?.();
        }}
        className="inline-flex h-10 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-slate-800 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-60"
      >
        {busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <Check className="size-4" aria-hidden />} 연결 테스트
      </button>
      {result && (
        <p role={result.ok ? "status" : "alert"} className={clsx("rounded-lg px-3 py-2 text-sm", result.ok ? "bg-emerald-50 text-emerald-900" : "bg-rose-50 text-rose-800")}>
          {result.ok ? "✓ " : ""}
          {result.message}
        </p>
      )}
    </div>
  );
}

function OpenRouterPanel({ keys, onConnected }: { keys: WebKeys | null; onConnected: () => void }) {
  const [models, setModels] = useState<OpenRouterModel[]>([]);
  const [credits, setCredits] = useState<OpenRouterKeyInfo | null>(null);
  const key = keys?.openrouter;
  useEffect(() => {
    if (!key) return;
    void openRouterModels().then(setModels);
    void openRouterKeyInfo(key).then(setCredits).catch(() => setCredits(null));
  }, [key]);
  const judgeModels = models.filter((m) => /^(anthropic|openai|google|x-ai|deepseek|qwen)\//.test(m.id));
  return (
    <Panel title="OpenRouter로 로그인 (Claude 등)">
      <p className="text-sm text-slate-600">OpenRouter 로그인 화면으로 갔다가 돌아오면 키가 자동으로 연결돼요. 채점은 고른 모델(기본 Claude), 영상 인식은 영상을 읽는 Gemini 모델이 내 OpenRouter 크레딧으로 해요.</p>
      {key ? (
        <div className="space-y-2 text-sm">
          <p className="text-emerald-800">
            ✓ OpenRouter 연결됨 ({maskKey(key)})
            {credits?.limitRemaining != null && ` · 남은 한도 $${credits.limitRemaining.toFixed(2)}`}
            {credits?.usage != null && ` · 사용 $${credits.usage.toFixed(2)}`}
          </p>
          {judgeModels.length > 0 && (
            <label className="flex flex-wrap items-center gap-2 text-slate-700">
              채점 모델
              <select
                value={keys?.openrouterModel ?? pickJudgeModel(models) ?? ""}
                onChange={async (e) => {
                  await saveWebKeys({ openrouterModel: e.target.value });
                  onConnected();
                }}
                className="h-10 max-w-full rounded-md border border-slate-300 bg-white px-2"
              >
                {judgeModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button type="button" onClick={async () => (await saveWebKeys({ openrouter: "", openrouterModel: "" }), onConnected())} className="text-xs text-slate-600 underline">
            연결 해제(이 브라우저에서 키 지우기)
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => void startWebOpenRouterLogin()} className="inline-flex h-11 items-center gap-2 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700">
          OpenRouter로 로그인
        </button>
      )}
      {key && <TestButton target="openrouter" onOk={onConnected} />}
    </Panel>
  );
}

const PROVIDERS = [
  { id: "gemini", label: "Gemini (추천·무료)", key: "gemini", model: null, get: "https://aistudio.google.com/apikey" },
  { id: "openai", label: "OpenAI", key: "openai", model: "openaiModel", get: "https://platform.openai.com/api-keys" },
  { id: "anthropic", label: "Claude", key: "anthropic", model: "anthropicModel", get: "https://console.anthropic.com/settings/keys" },
  { id: "xai", label: "Grok", key: "xai", model: "xaiModel", get: "https://console.x.ai" },
] as const;

function ApiKeyPanel({ keys, onSaved }: { keys: WebKeys | null; onSaved: (id: EngineId) => void }) {
  const [p, setP] = useState<(typeof PROVIDERS)[number]>(PROVIDERS[0]);
  const [key, setKey] = useState("");
  const [model, setModel] = useState("");
  const [error, setError] = useState<string | null>(null);
  const current = keys?.[p.key];
  return (
    <Panel title="API 키 붙여넣기">
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="키 종류">
        {PROVIDERS.map((x) => (
          <button
            key={x.id}
            type="button"
            role="radio"
            aria-checked={p.id === x.id}
            onClick={() => (setP(x), setError(null))}
            className={clsx("h-10 rounded-full px-3 text-sm ring-1", p.id === x.id ? "bg-indigo-600 font-semibold text-white ring-indigo-600" : "bg-white text-slate-700 ring-slate-300")}
          >
            {x.label}
          </button>
        ))}
      </div>
      <p className="text-sm text-slate-600">
        <a href={p.get} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-indigo-700 underline">
          키 받는 곳 <ExternalLink className="size-3.5" aria-hidden />
        </a>
        {current && ` · 지금 저장된 키: ${maskKey(current)}`}
      </p>
      <label className="block text-sm font-medium text-slate-800">
        키
        <input type="password" autoComplete="off" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} placeholder="여기에 붙여 넣기" className="mt-1 block h-11 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm" />
      </label>
      {p.model && (
        <label className="block text-sm font-medium text-slate-800">
          모델 이름
          <input value={model} onChange={(e) => setModel(e.target.value)} placeholder={keys?.[p.model] ?? "콘솔의 모델 목록에 있는 이름"} className="mt-1 block h-11 w-full rounded-lg border border-slate-300 px-3 text-sm" />
        </label>
      )}
      <button
        type="button"
        disabled={!key.trim()}
        onClick={async () => {
          if (!/^[\x21-\x7e]+$/.test(key.trim())) return setError("키에 빈칸·한글이 들어 있어요. 다시 복사해 주세요.");
          await saveWebKeys({ [p.key]: key.trim(), ...(p.model && model.trim() ? { [p.model]: model.trim() } : {}) });
          setKey("");
          setError(null);
          onSaved(p.id);
        }}
        className="h-11 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700 disabled:bg-slate-300 disabled:text-slate-600"
      >
        저장
      </button>
      {error && (
        <p role="alert" className="text-sm text-rose-700">
          {error}
        </p>
      )}
      {current && <TestButton target={p.id} onOk={() => onSaved(p.id)} />}
    </Panel>
  );
}
