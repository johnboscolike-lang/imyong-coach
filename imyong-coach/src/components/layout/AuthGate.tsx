"use client";

import { useEffect, useState, type ReactNode } from "react";
import { GraduationCap } from "lucide-react";
import { PROVIDER_LABEL, loadSession, signIn, signOut, type LoginProvider, type SessionInfo } from "@/lib/session";

/**
 * hosted 모드에서 로그인하지 않았으면 본문 대신 로그인 화면을 보여 줍니다.
 * local 모드(시작하기.bat)는 아무것도 바꾸지 않습니다 — 확인하는 동안에도 본문을 그대로 보여 줌.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SessionInfo | null>(null);
  useEffect(() => {
    let alive = true;
    void loadSession().then((s) => alive && setSession(s));
    return () => {
      alive = false;
    };
  }, []);
  if (session?.mode === "hosted" && !session.user) return <LoginScreen providers={session.providers} />;
  return <>{children}</>;
}

const BUTTON_STYLE: Record<LoginProvider, string> = {
  google: "border border-slate-300 bg-white text-slate-800 hover:bg-slate-50",
  kakao: "bg-[#FEE500] text-black/85 hover:brightness-95",
  naver: "bg-[#03C75A] text-white hover:brightness-95",
};

function LoginScreen({ providers }: { providers: LoginProvider[] }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<LoginProvider | null>(null);
  const start = async (p: LoginProvider) => {
    setBusy(p);
    setError(null);
    try {
      await signIn(p);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(null);
    }
  };
  return (
    <div className="mx-auto flex max-w-sm flex-col items-center gap-6 px-4 py-16 text-center">
      <span className="grid size-12 place-items-center rounded-xl bg-indigo-600 text-white">
        <GraduationCap className="size-7" aria-hidden />
      </span>
      <div className="space-y-2">
        <h1 className="text-xl font-semibold text-slate-900">임용 2차 AI 코치</h1>
        <p className="text-sm text-slate-600">
          심층면접·수업실연 연습 영상을 AI가 채점표로 분석해요. 계속하려면 로그인하세요.
        </p>
      </div>
      <div className="flex w-full flex-col gap-2.5">
        {providers.map((p) => (
          <button
            key={p}
            type="button"
            disabled={busy !== null}
            onClick={() => void start(p)}
            className={`h-11 rounded-lg px-4 text-sm font-semibold transition disabled:opacity-60 ${BUTTON_STYLE[p]}`}
          >
            {busy === p ? "이동하는 중…" : `${PROVIDER_LABEL[p]}로 계속하기`}
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className="text-sm text-rose-700">
          {error}
        </p>
      )}
      <p className="text-xs leading-relaxed text-slate-500">
        분석 기록은 이 브라우저에 저장돼요. 공용 컴퓨터에서는 다 쓴 뒤 로그아웃하고 기록 화면에서 백업하세요.
      </p>
    </div>
  );
}

/** 머리글: hosted 모드에서 로그인한 사용자와 로그아웃 버튼 */
export function AccountMenu() {
  const [session, setSession] = useState<SessionInfo | null>(null);
  useEffect(() => {
    let alive = true;
    void loadSession().then((s) => alive && setSession(s));
    return () => {
      alive = false;
    };
  }, []);
  if (session?.mode !== "hosted" || !session.user) return null;
  const who = session.user.name || session.user.email || "로그인됨";
  return (
    <button
      type="button"
      onClick={() => void signOut()}
      title={`${who} — 로그아웃`}
      className="min-h-8 rounded-lg px-2 text-xs text-slate-600 hover:bg-slate-100"
    >
      <span className="hidden max-w-32 truncate align-middle sm:inline-block">{who}</span> 로그아웃
    </button>
  );
}
