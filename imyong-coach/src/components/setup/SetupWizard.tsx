"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { Check, CircleAlert, Cpu, ExternalLink, KeyRound, LoaderCircle, LogIn, Sparkles } from "lucide-react";
import {
  CHATGPT_USAGE_URL,
  CLAUDE_SUBSCRIPTION_NOTE,
  type ChatgptStatus,
  type ConnectionTarget,
  type ConnectionTestResult,
  type EngineId,
  type SettingsStatus,
} from "@/lib/ai/types";
import { saveEngine } from "@/lib/modelChoice";
import { loadSampleQuestion } from "@/lib/sample";
import { useSessionStore } from "@/lib/store";

/**
 * 처음 연결 마법사 (/setup) — 개발자가 아니어도 1~2분 안에 AI를 연결하고 바로 연습하도록.
 * 네 가지 길: ChatGPT 구독 로그인 · OpenRouter 로그인(Claude 등) · API 키 붙여넣기 · 내 PC의 무료 모델.
 * 키는 서버(내 컴퓨터)의 암호화 파일에만 저장되고, 화면에는 끝 4자리만 보여요.
 */

type Choice = "chatgpt" | "openrouter" | "apikey" | "local";

async function api<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, body === undefined ? { cache: "no-store" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok && !(data as { message?: string }).message) throw new Error(data.error ?? `요청이 실패했어요 (HTTP ${res.status}).`);
  return data;
}

/** 새 창(데스크톱 앱은 기본 브라우저)으로 로그인 페이지를 열고, 연결될 때까지 몇 초마다 확인 */
function useLoginPoll(check: () => Promise<boolean>, onDone: () => void) {
  const [waiting, setWaiting] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => () => void (timer.current && clearInterval(timer.current)), []);
  const start = (url: string) => {
    window.open(url, "_blank", "noopener");
    setWaiting(true);
    const started = Date.now();
    timer.current = setInterval(async () => {
      if (Date.now() - started > 5 * 60_000) {
        clearInterval(timer.current!);
        setWaiting(false);
        return;
      }
      if (await check().catch(() => false)) {
        clearInterval(timer.current!);
        setWaiting(false);
        onDone();
      }
    }, 2000);
  };
  return { waiting, start };
}

export function SetupWizard() {
  const router = useRouter();
  const [settings, setSettings] = useState<SettingsStatus | null>(null);
  const [choice, setChoice] = useState<Choice | null>(null);
  const [connected, setConnected] = useState<EngineId | null>(null);

  const reload = useCallback(() => {
    void api<SettingsStatus>("/api/settings").then(setSettings).catch(() => setSettings(null));
    useSessionStore.getState().setServerConfig(null); // 엔진 목록 다시 받기
    void fetch("/api/gemini/config", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((c) => c && useSessionStore.getState().setServerConfig(c));
  }, []);
  useEffect(reload, [reload]);

  const finish = async (withSample: boolean) => {
    await api("/api/settings", { onboarded: true }).catch(() => undefined);
    if (connected) {
      useSessionStore.getState().setEngine(connected);
      saveEngine(connected);
    }
    if (withSample) loadSampleQuestion();
    router.push("/");
  };

  if (settings && !settings.editable) {
    return <p className="p-6 text-sm text-slate-600">이 서버의 AI 연결은 운영자가 설정해요. 바로 연습을 시작하세요.</p>;
  }

  const hasPerception = Boolean(settings?.keys.gemini || settings?.keys.openrouter);

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
      <header className="space-y-2">
        <p className="text-sm font-semibold text-indigo-700">처음 한 번만 · 1~2분</p>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">AI를 어떻게 연결할까요?</h1>
        <p className="text-slate-600">
          연습 영상을 채점할 AI를 고르세요. 이미 쓰는 구독이나 계정이 있으면 그걸로 로그인하면 돼요. 나중에 머리글의 &lsquo;AI 연결&rsquo;에서 언제든 바꿀 수 있어요.
        </p>
      </header>

      <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="AI 연결 방법">
        <ChoiceCard id="chatgpt" choice={choice} onPick={setChoice} icon={LogIn} title="ChatGPT 구독으로 로그인" badge="Plus·Pro 사용 중이면">
          이미 내는 ChatGPT 구독 사용량으로 채점해요. 추가 요금 없음.
        </ChoiceCard>
        <ChoiceCard id="openrouter" choice={choice} onPick={setChoice} icon={Sparkles} title="OpenRouter로 로그인 (Claude 등)" badge="키 복사 없이 한 번에">
          로그인 한 번으로 Claude·Gemini·GPT를 OpenRouter 크레딧으로 써요. 영상 인식까지 이것 하나로 돼요.
        </ChoiceCard>
        <ChoiceCard id="apikey" choice={choice} onPick={setChoice} icon={KeyRound} title="API 키 붙여넣기" badge="추천: Gemini 무료 키">
          Gemini(무료 발급, 가장 정확)·OpenAI·Claude·Grok 키를 붙여 넣어요.
        </ChoiceCard>
        <ChoiceCard id="local" choice={choice} onPick={setChoice} icon={Cpu} title="내 PC의 무료 모델" badge="인터넷 없이·무료">
          Ollama·LM Studio에 받아 둔 모델로 채점해요. 작은 모델은 정확도가 낮아요.
        </ChoiceCard>
      </div>
      <p className="text-xs text-slate-500">{CLAUDE_SUBSCRIPTION_NOTE}</p>

      {choice === "chatgpt" && <ChatgptPanel onConnected={() => (setConnected("chatgpt"), reload())} />}
      {choice === "openrouter" && <OpenRouterPanel onConnected={() => (setConnected("openrouter"), reload())} />}
      {choice === "apikey" && <ApiKeyPanel settings={settings} onSaved={(id) => (setConnected(id), reload())} />}
      {choice === "local" && <LocalPanel onSaved={() => (setConnected("local"), reload())} />}

      {choice && choice !== "openrouter" && !(choice === "apikey" && settings?.keys.gemini) && (
        <PerceptionNote ok={hasPerception} onSaved={reload} />
      )}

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
        {!connected && <p className="text-xs text-slate-500">연결 테스트가 성공하면 바로 연습할 수 있어요.</p>}
      </footer>
    </div>
  );
}

function ChoiceCard(props: { id: Choice; choice: Choice | null; onPick: (c: Choice) => void; icon: typeof LogIn; title: string; badge: string; children: ReactNode }) {
  const selected = props.choice === props.id;
  const Icon = props.icon;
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

/** 저장된 연결로 '연결 테스트' + 쉬운 말 결과 */
function TestButton({ target, onOk }: { target: ConnectionTarget; onOk?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ConnectionTestResult | null>(null);
  return (
    <div className="space-y-2">
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const r = await api<ConnectionTestResult>("/api/ai/test", { target }).catch((err: Error) => ({ ok: false, message: err.message }));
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

function ChatgptPanel({ onConnected }: { onConnected: () => void }) {
  const [status, setStatus] = useState<ChatgptStatus | null>(null);
  const load = useCallback(async () => {
    const s = await api<ChatgptStatus>("/api/ai/chatgpt");
    setStatus(s);
    return s.connected && s.planEnabled;
  }, []);
  useEffect(() => queueMicrotask(() => void load().catch(() => undefined)), [load]);
  const { waiting, start } = useLoginPoll(load, onConnected);
  if (!status) return <Panel title="ChatGPT 구독으로 로그인"><p className="text-sm text-slate-500">확인하는 중…</p></Panel>;
  if (!status.enabled) return <Panel title="ChatGPT 구독으로 로그인"><p className="text-sm text-slate-700">{status.reason}</p></Panel>;
  return (
    <Panel title="ChatGPT 구독으로 로그인">
      <p className="text-sm text-slate-600">
        OpenAI 공식 &lsquo;Sign in with ChatGPT&rsquo;예요. 새 창에서 로그인하고 이 앱에 플랜 사용을 허용하면 돼요. 영상·음성은 ChatGPT로 보낼 수 없어서(OpenAI 제한) 영상 인식은 아래 Gemini 키나 OpenRouter가 맡아요.
      </p>
      {status.connected ? (
        <p className="text-sm text-emerald-800">
          ✓ ChatGPT 플랜 사용 중{status.email ? ` · ${status.email}` : ""} ·{" "}
          <a className="underline" href={CHATGPT_USAGE_URL} target="_blank" rel="noreferrer">
            사용량 관리
          </a>
        </p>
      ) : (
        <button
          type="button"
          disabled={waiting}
          onClick={async () => {
            const r = await api<{ url?: string }>("/api/ai/chatgpt", { action: "connect" });
            if (r.url) start(r.url);
          }}
          className="inline-flex h-11 items-center gap-2 rounded-lg bg-black px-4 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-70"
        >
          {waiting && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
          {waiting ? "새 창에서 로그인을 마쳐 주세요…" : "ChatGPT로 계속하기"}
        </button>
      )}
      <TestButton target="chatgpt" onOk={onConnected} />
    </Panel>
  );
}

interface OpenRouterStatus {
  connected: boolean;
  credits: { usage: number | null; limitRemaining: number | null } | null;
  model: string | null;
  judgeModels: { id: string; name: string }[];
}

function OpenRouterPanel({ onConnected }: { onConnected: () => void }) {
  const [status, setStatus] = useState<OpenRouterStatus | null>(null);
  const load = useCallback(async () => {
    const s = await api<OpenRouterStatus>("/api/ai/openrouter");
    setStatus(s);
    return s.connected;
  }, []);
  useEffect(() => queueMicrotask(() => void load().catch(() => undefined)), [load]);
  const { waiting, start } = useLoginPoll(load, onConnected);
  return (
    <Panel title="OpenRouter로 로그인 (Claude 등)">
      <p className="text-sm text-slate-600">
        새 창에서 OpenRouter에 로그인하면 키가 자동으로 연결돼요(복사·붙여넣기 없음). 채점은 고른 모델(기본: Claude), 영상 인식은 영상을 읽는 Gemini 모델이 OpenRouter 크레딧으로 해요.
      </p>
      {status?.connected ? (
        <div className="space-y-2 text-sm">
          <p className="text-emerald-800">
            ✓ OpenRouter 연결됨
            {status.credits?.limitRemaining != null && ` · 남은 한도 $${status.credits.limitRemaining.toFixed(2)}`}
            {status.credits?.usage != null && ` · 사용 $${status.credits.usage.toFixed(2)}`}
          </p>
          {status.judgeModels.length > 0 && (
            <label className="flex flex-wrap items-center gap-2 text-slate-700">
              채점 모델
              <select
                value={status.model ?? ""}
                onChange={async (e) => {
                  await api("/api/ai/openrouter", { action: "model", model: e.target.value });
                  await load();
                }}
                className="h-10 max-w-full rounded-md border border-slate-300 bg-white px-2"
              >
                {status.judgeModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      ) : (
        <button
          type="button"
          disabled={waiting}
          onClick={async () => {
            const r = await api<{ url?: string }>("/api/ai/openrouter", { action: "connect" });
            if (r.url) start(r.url);
          }}
          className="inline-flex h-11 items-center gap-2 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-70"
        >
          {waiting && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
          {waiting ? "새 창에서 로그인을 마쳐 주세요…" : "OpenRouter로 로그인"}
        </button>
      )}
      <TestButton target="openrouter" onOk={onConnected} />
    </Panel>
  );
}

const KEY_PROVIDERS = [
  { id: "gemini", label: "Gemini (추천·무료)", keyField: "geminiApiKey", get: "https://aistudio.google.com/apikey", model: null },
  { id: "openai", label: "OpenAI", keyField: "openaiApiKey", get: "https://platform.openai.com/api-keys", model: "openaiModel" },
  { id: "anthropic", label: "Claude", keyField: "anthropicApiKey", get: "https://console.anthropic.com/settings/keys", model: "anthropicModel" },
  { id: "xai", label: "Grok", keyField: "xaiApiKey", get: "https://console.x.ai", model: "xaiModel" },
] as const;

function ApiKeyPanel({ settings, onSaved }: { settings: SettingsStatus | null; onSaved: (engine: EngineId) => void }) {
  const [provider, setProvider] = useState<(typeof KEY_PROVIDERS)[number]>(KEY_PROVIDERS[0]);
  const [key, setKey] = useState("");
  const [model, setModel] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const current = settings?.keys[provider.id];
  return (
    <Panel title="API 키 붙여넣기">
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="키 종류">
        {KEY_PROVIDERS.map((p) => (
          <button
            key={p.id}
            type="button"
            role="radio"
            aria-checked={provider.id === p.id}
            onClick={() => (setProvider(p), setSaved(false), setError(null))}
            className={clsx("h-10 rounded-full px-3 text-sm ring-1", provider.id === p.id ? "bg-indigo-600 font-semibold text-white ring-indigo-600" : "bg-white text-slate-700 ring-slate-300")}
          >
            {p.label}
          </button>
        ))}
      </div>
      <p className="text-sm text-slate-600">
        <a href={provider.get} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-indigo-700 underline">
          {provider.label.replace(" (추천·무료)", "")} 키 받는 곳 <ExternalLink className="size-3.5" aria-hidden />
        </a>
        {provider.id === "gemini" && " — Google 계정으로 로그인 → 'API 키 만들기' → 복사. 무료 등급으로도 연습할 수 있어요."}
        {current && ` · 지금 저장된 키: ${current}`}
      </p>
      <label className="block text-sm font-medium text-slate-800">
        키
        <input
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={key}
          onChange={(e) => setKey(e.target.value)}
          placeholder="여기에 붙여 넣기 (Ctrl+V / ⌘V)"
          className="mt-1 block h-11 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm"
        />
      </label>
      {provider.model && (
        <label className="block text-sm font-medium text-slate-800">
          모델 이름
          <input
            value={model}
            onChange={(e) => setModel(e.target.value)}
            placeholder={settings?.models[provider.id as "openai" | "anthropic" | "xai"] ?? "예: 콘솔의 모델 목록에 있는 이름"}
            className="mt-1 block h-11 w-full rounded-lg border border-slate-300 px-3 text-sm"
          />
        </label>
      )}
      <button
        type="button"
        disabled={!key.trim() || Boolean(provider.model && !model.trim() && !settings?.models[provider.id as "openai"])}
        onClick={async () => {
          setError(null);
          try {
            await api("/api/settings", { [provider.keyField]: key.trim(), ...(provider.model && model.trim() ? { [provider.model]: model.trim() } : {}) });
            setKey("");
            setSaved(true);
          } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
          }
        }}
        className="h-11 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700 disabled:bg-slate-300 disabled:text-slate-600"
      >
        저장
      </button>
      {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
      {(saved || current) && <TestButton target={provider.id} onOk={() => onSaved(provider.id)} />}
    </Panel>
  );
}

interface LocalServers {
  servers: { name: string; baseUrl: string; models: { id: string; warning: string }[] }[];
}

function LocalPanel({ onSaved }: { onSaved: () => void }) {
  const [found, setFound] = useState<LocalServers | null>(null);
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<{ baseUrl: string; model: string; warning: string } | null>(null);
  const scan = async () => {
    setBusy(true);
    setFound(await api<LocalServers>("/api/ai/local").catch(() => ({ servers: [] })));
    setBusy(false);
  };
  useEffect(() => queueMicrotask(() => void scan()), []);
  return (
    <Panel title="내 PC의 무료 모델">
      <p className="text-sm text-slate-600">
        이 컴퓨터에서 켜 둔 Ollama(11434번)·LM Studio(1234번)를 찾아요. 없다면{" "}
        <a className="underline" href="https://ollama.com/download" target="_blank" rel="noreferrer">
          Ollama
        </a>
        를 설치하고 모델을 내려받은 뒤 다시 찾기를 누르세요. 30B 이상 큰 모델을 권장해요.
      </p>
      <button type="button" onClick={() => void scan()} disabled={busy} className="h-10 rounded-lg px-3 text-sm font-medium ring-1 ring-slate-300 hover:bg-slate-50">
        {busy ? "찾는 중…" : "다시 찾기"}
      </button>
      {found && found.servers.length === 0 && !busy && <p className="text-sm text-amber-800">켜져 있는 모델 서버를 찾지 못했어요.</p>}
      {found?.servers.map((s) => (
        <fieldset key={s.baseUrl} className="space-y-1.5">
          <legend className="text-sm font-semibold text-slate-800">{s.name}</legend>
          {s.models.map((m) => (
            <label key={m.id} className="flex items-start gap-2 text-sm">
              <input
                type="radio"
                name="local-model"
                className="mt-1 size-4 accent-indigo-600"
                checked={picked?.model === m.id && picked.baseUrl === s.baseUrl}
                onChange={() => setPicked({ baseUrl: s.baseUrl, model: m.id, warning: m.warning })}
              />
              <span>
                <span className="font-mono">{m.id}</span>
                <span className="block text-xs text-amber-800">{m.warning}</span>
              </span>
            </label>
          ))}
        </fieldset>
      ))}
      {picked && (
        <>
          <button
            type="button"
            onClick={async () => {
              await api("/api/settings", { localBaseUrl: picked.baseUrl, localModel: picked.model });
              onSaved();
            }}
            className="h-11 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            이 모델로 저장
          </button>
          <TestButton target="local" onOk={onSaved} />
        </>
      )}
    </Panel>
  );
}

/** 2단계 채점(ChatGPT·키·내 PC 모델)은 영상을 읽을 수단이 따로 필요 — Gemini 무료 키 또는 OpenRouter */
function PerceptionNote({ ok, onSaved }: { ok: boolean; onSaved: () => void }) {
  const [key, setKey] = useState("");
  if (ok) return null;
  return (
    <section className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-sm">
      <p className="flex items-start gap-2 font-medium text-amber-950">
        <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> 영상에서 말·행동을 읽을 수단이 하나 더 필요해요
      </p>
      <p className="text-amber-950/90">
        이 연결은 영상·음성을 직접 받지 못해요. <b>Gemini 무료 키</b>를 넣거나 <b>OpenRouter로 로그인</b>하면 영상 인식을 맡겨요.{" "}
        <a className="underline" href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">
          Gemini 키 받기
        </a>
      </p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          type="password"
          autoComplete="off"
          aria-label="Gemini 키"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          placeholder="Gemini 키 붙여 넣기"
          className="h-11 flex-1 rounded-lg border border-amber-300 bg-white px-3 font-mono"
        />
        <button
          type="button"
          disabled={!key.trim()}
          onClick={async () => {
            await api("/api/settings", { geminiApiKey: key.trim() });
            setKey("");
            onSaved();
          }}
          className="h-11 rounded-lg bg-amber-700 px-4 font-semibold text-white disabled:opacity-50"
        >
          저장
        </button>
      </div>
    </section>
  );
}
