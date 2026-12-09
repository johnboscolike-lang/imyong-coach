"use client";

import { Button } from "@astryxdesign/core/Button";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle } from "lucide-react";
import { finishWebOpenRouterLogin } from "@/lib/web/openrouterLogin";

/** 웹판: OpenRouter 로그인에서 돌아오는 곳 — 코드를 키로 바꿔 이 브라우저에만 저장하고 AI 연결 화면으로 */
export function OpenRouterReturn() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    void finishWebOpenRouterLogin(new URLSearchParams(location.search)).then((problem) => {
      if (problem) setError(problem);
      else router.replace("/setup?connected=openrouter");
    });
  }, [router]);
  return (
    <div className="mx-auto max-w-md px-4 py-16 text-center">
      {error ? (
        <>
          <p role="alert" className="text-rose-700">{error}</p>
          <div className="mt-4">
            <Button label="AI 연결로 돌아가기" variant="primary" size="lg" onClick={() => router.replace("/setup")} />
          </div>
        </>
      ) : (
        <p className="flex items-center justify-center gap-2 text-slate-700">
          <LoaderCircle className="size-5 animate-spin" aria-hidden /> OpenRouter 연결을 마무리하는 중…
        </p>
      )}
    </div>
  );
}
