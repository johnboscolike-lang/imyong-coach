"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Cpu, Download, ExternalLink, KeyRound, LogIn, ShieldCheck, Sparkles } from "lucide-react";
import { Button } from "@astryxdesign/core/Button";
import { Heading } from "@astryxdesign/core/Heading";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { SelectableCardGroup } from "@astryxdesign/core/SelectableCardGroup";
import { Selector } from "@astryxdesign/core/Selector";
import { TextInput } from "@astryxdesign/core/TextInput";
import { ChoiceCard, Panel, TestResult } from "@/components/setup/parts";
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
        <Heading level={1} type="display-3">
          AI를 어떻게 연결할까요?
        </Heading>
        <p className="text-slate-600">휴대폰이나 브라우저에서 바로 연습해요. AI 요금은 내가 연결한 계정이 내고, 키는 이 브라우저에만 암호화해 저장돼요(서버로 보내지 않음).</p>
      </header>

      <SelectableCardGroup
        label="AI 연결 방법"
        isLabelHidden
        value={choice}
        onChange={(v: string) => setChoice(v as Choice)}
        controlClassName="grid! gap-3 sm:grid-cols-2"
      >
        <ChoiceCard id="openrouter" icon={Sparkles} title="OpenRouter로 로그인 (Claude 등)" badge="휴대폰 추천 · 키 복사 없음">
          로그인 한 번으로 Claude·Gemini·GPT를 내 OpenRouter 크레딧으로 써요. 영상 인식까지 이것 하나로 돼요.
        </ChoiceCard>
        <ChoiceCard id="apikey" icon={KeyRound} title="API 키 붙여넣기" badge="추천: Gemini 무료 키">
          Gemini(무료 발급, 가장 정확)·OpenAI·Claude·Grok 키를 붙여 넣어요.
        </ChoiceCard>
        <ChoiceCard id="chatgpt" icon={LogIn} title="ChatGPT 구독으로 로그인" badge="PC 앱에서">
          OpenAI 정책상 웹에서는 아직 쓸 수 없어요. PC 앱에서 로그인하세요.
        </ChoiceCard>
        <ChoiceCard id="local" icon={Cpu} title="내 PC의 무료 모델" badge="PC 앱에서">
          Ollama·LM Studio는 PC 앱에서 연결해요.
        </ChoiceCard>
      </SelectableCardGroup>
      <p className="text-xs text-slate-500">{CLAUDE_SUBSCRIPTION_NOTE}</p>

      {choice === "openrouter" && <OpenRouterPanel keys={keys} onConnected={() => (setConnected("openrouter"), void reload())} />}
      {choice === "apikey" && <ApiKeyPanel keys={keys} onSaved={(id) => (setConnected(id), void reload())} />}
      {(choice === "chatgpt" || choice === "local") && (
        <Panel title={choice === "chatgpt" ? "ChatGPT 구독으로 로그인" : "내 PC의 무료 모델"}>
          <p className="text-sm text-slate-700">이 연결은 PC 앱(Windows·Mac)에서 쓸 수 있어요. 휴대폰에서는 OpenRouter 로그인이나 API 키로 연결하세요.</p>
          <Button label="PC 앱 받기" variant="primary" size="lg" href={RELEASES} target="_blank" rel="noreferrer" icon={<Download className="size-4" aria-hidden />} />
        </Panel>
      )}

      <p className="flex items-start gap-2 text-xs text-slate-500">
        <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden /> 분석 요청은 이 브라우저에서 고른 AI 회사로 바로 가요. 연습 영상·기록은 이 기기에만 남고, 이 사이트 서버에는 저장되지 않아요.
      </p>

      <footer className="flex flex-col gap-3 border-t border-slate-200 pt-5 sm:flex-row sm:items-center">
        <Button label="샘플 문제로 바로 연습하기" variant="primary" size="lg" isDisabled={!connected} clickAction={() => finish(true)} />
        <Button label={connected ? "내 문제로 시작하기" : "나중에 연결하기"} size="lg" clickAction={() => finish(false)} />
      </footer>
    </div>
  );
}

function TestButton({ target, onOk }: { target: "gemini" | "openrouter" | "openai" | "anthropic" | "xai"; onOk?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ConnectionTestResult | null>(null);
  return (
    <div className="space-y-3">
      <Button
        label="연결 테스트"
        icon={<Check className="size-4" aria-hidden />}
        isLoading={busy}
        clickAction={async () => {
          setBusy(true);
          const r = await (await import("@/lib/web/engine")).webTest(target);
          setResult(r);
          setBusy(false);
          if (r.ok) onOk?.();
        }}
      />
      <TestResult result={result} />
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
            <Selector
              label="채점 모델"
              value={keys?.openrouterModel || pickJudgeModel(models) || undefined}
              options={judgeModels.map((m) => ({ value: m.id, label: m.name }))}
              hasSearch
              changeAction={async (v) => {
                if (!v) return;
                await saveWebKeys({ openrouterModel: v });
                onConnected();
              }}
            />
          )}
          <Button
            label="연결 해제(이 브라우저에서 키 지우기)"
            variant="ghost"
            size="sm"
            clickAction={async () => {
              await saveWebKeys({ openrouter: "", openrouterModel: "" });
              onConnected();
            }}
          />
        </div>
      ) : (
        <Button label="OpenRouter로 로그인" variant="primary" size="lg" icon={<Sparkles className="size-4" aria-hidden />} clickAction={() => startWebOpenRouterLogin()} />
      )}
      {key && <TestButton target="openrouter" onOk={onConnected} />}
    </Panel>
  );
}

const PROVIDERS = [
  { id: "gemini", label: "Gemini 추천", key: "gemini", model: null, get: "https://aistudio.google.com/apikey" },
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
      <SegmentedControl
        label="키 종류"
        value={p.id}
        layout="fill"
        onChange={(id) => {
          const x = PROVIDERS.find((y) => y.id === id);
          if (!x) return;
          setP(x);
          setError(null);
        }}
      >
        {PROVIDERS.map((x) => (
          <SegmentedControlItem key={x.id} value={x.id} label={x.label} />
        ))}
      </SegmentedControl>
      <p className="text-sm text-slate-600">
        <a href={p.get} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-indigo-700 underline">
          키 받는 곳 <ExternalLink className="size-3.5" aria-hidden />
        </a>
        {current && ` · 지금 저장된 키: ${maskKey(current)}`}
      </p>
      <TextInput
        type="password"
        label="키"
        size="lg"
        autoComplete="off"
        value={key}
        onChange={setKey}
        placeholder="여기에 붙여 넣기"
        status={error ? { type: "error", message: error } : undefined}
      />
      {p.model && <TextInput label="모델 이름" size="lg" value={model} onChange={setModel} placeholder={keys?.[p.model] || "콘솔의 모델 목록에 있는 이름"} />}
      <Button
        label="저장"
        variant="primary"
        size="lg"
        isDisabled={!key.trim()}
        clickAction={async () => {
          if (!/^[\x21-\x7e]+$/.test(key.trim())) return setError("키에 빈칸·한글이 들어 있어요. 다시 복사해 주세요.");
          await saveWebKeys({ [p.key]: key.trim(), ...(p.model && model.trim() ? { [p.model]: model.trim() } : {}) });
          setKey("");
          setError(null);
          onSaved(p.id);
        }}
      />
      {current && <TestButton target={p.id} onOk={() => onSaved(p.id)} />}
    </Panel>
  );
}
