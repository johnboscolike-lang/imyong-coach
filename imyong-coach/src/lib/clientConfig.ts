import type { GeminiClientConfig } from "@/lib/gemini/events";
import { IS_WEB } from "@/lib/web/mode";

/** 화면 설정(모델·엔진 목록): PC판은 로컬 서버에서, 웹판은 이 브라우저에 저장한 연결로 계산 */
export async function fetchClientConfig(): Promise<GeminiClientConfig | null> {
  if (IS_WEB) return (await import("@/lib/web/engine")).webClientConfig();
  const res = await fetch("/api/gemini/config", { cache: "no-store" }).catch(() => null);
  return res?.ok ? ((await res.json()) as GeminiClientConfig) : null;
}
