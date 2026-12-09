"use client";

import { Button } from "@astryxdesign/core/Button";
import { useRef, useState } from "react";
import clsx from "clsx";
import { Check, Circle, CircleAlert, CircleCheck, CircleMinus, CircleX, ClipboardCopy, Loader2, PlugZap } from "lucide-react";
import { useLastCheck, saveLastCheck } from "@/lib/check/last";
import { CHECK_STEPS, type CheckEvent, type CheckStepId, type CheckStepStatus } from "@/lib/check/types";
import { copyText, currentEnvironment } from "@/lib/errorReport";
import { GeminiClientError, checkConnection } from "@/lib/gemini/api";
import { formatUsd, modelLabel } from "@/lib/models";
import { redactSecrets } from "@/lib/redact";
import { useSessionStore } from "@/lib/store";

type StepState = { status: CheckStepStatus; message: string; detail?: string; code?: string };
type Done = Extract<CheckEvent, { type: "done" }>;

const ICON: Record<CheckStepStatus | "pending", { Icon: typeof Circle; className: string; label: string }> = {
  pending: { Icon: Circle, className: "text-slate-300", label: "대기" },
  running: { Icon: Loader2, className: "animate-spin text-indigo-600", label: "확인 중" },
  ok: { Icon: CircleCheck, className: "text-emerald-600", label: "정상" },
  warn: { Icon: CircleAlert, className: "text-amber-600", label: "참고" },
  fail: { Icon: CircleX, className: "text-rose-600", label: "문제" },
  skip: { Icon: CircleMinus, className: "text-slate-500", label: "건너뜀" },
};

const pad = (n: number) => String(n).padStart(2, "0");
const when = (iso: string) => {
  const d = new Date(iso);
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const tierText = (tier: Done["tier"]) => (tier === "paid" ? "유료 등급" : tier === "free" ? "무료 등급" : null);

/** 연결 점검 — 키·모델·결제 등급·영상 처리를 몇 초 만에 확인 (실제 분석 전에) */
export function ConnectionCheck() {
  const model = useSessionStore((s) => s.modelChoice);
  const last = useLastCheck();
  const [steps, setSteps] = useState<Partial<Record<CheckStepId, StepState>> | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [error, setError] = useState<{ message: string; detail?: string } | null>(null);
  const [running, setRunning] = useState(false);
  const [copied, setCopied] = useState(false);
  const startedAt = useRef<Date | null>(null);

  const run = async () => {
    const ctrl = new AbortController();
    setRunning(true);
    setSteps({});
    setDone(null);
    setError(null);
    setCopied(false);
    startedAt.current = new Date();
    try {
      await checkConnection(
        { model },
        {
          signal: ctrl.signal,
          onEvent: (e) => {
            if (e.type === "step") {
              setSteps((prev) => ({ ...prev, [e.id]: { status: e.status, message: e.message, detail: e.detail, code: e.code } }));
            } else {
              setDone(e);
              saveLastCheck({ at: new Date().toISOString(), ok: e.ok, model: e.model, tier: e.tier, mock: e.mock });
            }
          },
        },
      );
    } catch (err) {
      setError(
        err instanceof GeminiClientError
          ? { message: err.message, detail: err.detail }
          : { message: "점검 중 연결이 끊겼어요. 프로그램(검은 창)이 켜져 있는지 확인하고 다시 눌러 보세요.", detail: String(err) },
      );
    } finally {
      setRunning(false);
    }
  };

  const copyReport = async () => {
    const env = currentEnvironment();
    const lines = ["[임용 2차 AI 코치 연결 점검]"];
    if (startedAt.current) lines.push(`- 시각: ${when(startedAt.current.toISOString())}`);
    lines.push(`- 모델: ${done ? `${modelLabel(done.model)} (${done.model})` : model ? `${modelLabel(model)} (${model})` : "서버 기본값"}`);
    for (const { id, label } of CHECK_STEPS) {
      const s = steps?.[id];
      if (!s) continue;
      lines.push(`- ${label}: ${ICON[s.status].label} · ${redactSecrets(s.message)}${s.code ? ` [${s.code}]` : ""}`);
      if (s.detail) lines.push(`  원래 오류 문구: ${redactSecrets(s.detail)}`);
    }
    if (error) lines.push(`- 오류: ${redactSecrets(error.message)}${error.detail ? ` (${redactSecrets(error.detail)})` : ""}`);
    lines.push(`- 실행 환경: ${[env.runMode, env.browser, env.origin, env.builtAt && `준비한 시각 ${env.builtAt}`].filter(Boolean).join(" · ")}`);
    setCopied(await copyText(lines.join("\n")));
  };

  const failed = Boolean(error) || (done !== null && !done.ok);

  return (
    <section aria-label="연결 점검" className="rounded-lg border border-slate-200 bg-white px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <Button label={running ? "점검 중…" : "연결 점검"} isLoading={running} icon={<PlugZap className="size-4" aria-hidden />} onClick={run} />
        <span className="text-xs text-slate-500">
          키·모델·영상 처리가 되는지 몇 초 만에 확인해요 (비용 1원 남짓). 처음 켰거나 분석이 안 될 때 눌러 보세요.
        </span>
      </div>

      {!steps && last && (
        <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-500" data-testid="last-check">
          {last.ok ? <Check className="size-3.5 text-emerald-600" aria-hidden /> : <CircleX className="size-3.5 text-rose-600" aria-hidden />}
          마지막 점검 {when(last.at)} · {modelLabel(last.model)} · {last.mock ? "모의 모드" : last.ok ? "정상" : "문제 있음"}
          {tierText(last.tier) && ` · ${tierText(last.tier)}`}
        </p>
      )}

      {steps && (
        <ol className="mt-2.5 space-y-1.5" aria-live="polite">
          {CHECK_STEPS.map(({ id, label }) => {
            const s = steps[id];
            const { Icon, className, label: statusLabel } = ICON[s?.status ?? "pending"];
            return (
              <li key={id} data-step={id} data-status={s?.status ?? "pending"} className="flex items-start gap-2 text-sm">
                <Icon className={clsx("mt-0.5 size-4 shrink-0", className)} aria-hidden />
                <span className="min-w-0">
                  <span className="font-medium text-slate-800">{label}</span>
                  <span className="sr-only"> ({statusLabel})</span>
                  {s && (
                    <span className={clsx("ml-1.5", s.status === "fail" ? "text-rose-700" : s.status === "warn" ? "text-amber-800" : "text-slate-600")}>
                      {s.message}
                    </span>
                  )}
                </span>
              </li>
            );
          })}
        </ol>
      )}

      {error && (
        <p role="alert" className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {error.message}
        </p>
      )}

      {done && (
        <p
          role="status"
          className={clsx(
            "mt-2.5 rounded-lg px-3 py-2 text-sm font-medium",
            done.mock ? "bg-slate-50 text-slate-600" : done.ok ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-800",
          )}
        >
          {done.mock
            ? "모의 모드라 실제 연결은 확인하지 않았어요."
            : done.ok
              ? "모두 정상이에요. 바로 분석할 수 있어요."
              : "문제가 있는 단계가 있어요. 위 안내대로 고친 뒤 다시 점검해 보세요."}
          {done.costUsd !== null && (
            <span className="ml-1.5 font-normal opacity-80">
              점검 비용 {formatUsd(done.costUsd)} (무료 등급이면 청구 없음) · {(done.elapsedMs / 1000).toFixed(1)}초
            </span>
          )}
        </p>
      )}

      {failed && !running && (
        <div className="mt-2">
          <Button label={copied ? "복사했어요" : "점검 결과 복사"} size="sm" icon={<ClipboardCopy className="size-3.5" aria-hidden />} onClick={copyReport} />
        </div>
      )}
    </section>
  );
}
