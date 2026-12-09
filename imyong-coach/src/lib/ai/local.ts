import "server-only";

/**
 * 내 PC의 무료 모델 — OpenAI 호환 서버(Ollama·LM Studio 등)를 찾아 채점에 씁니다.
 *  - Ollama: http://localhost:11434/v1 (https://docs.ollama.com/api/openai-compatibility)
 *  - LM Studio: http://localhost:1234/v1 (앱의 로컬 서버 기본 포트)
 * 영상·음성은 받지 못하므로 2단계 채점만 하고, 작은 모델은 채점표 형식·근거 품질이 떨어진다고 알립니다.
 */

export const LOCAL_CANDIDATES = [
  { name: "Ollama", baseUrl: "http://127.0.0.1:11434/v1" },
  { name: "LM Studio", baseUrl: "http://127.0.0.1:1234/v1" },
] as const;

export interface LocalServer {
  name: string;
  baseUrl: string;
  models: string[];
}

/** 이 주소에 OpenAI 호환 서버가 있으면 모델 목록, 없으면 null (짧게 기다림) */
export async function probeLocal(baseUrl: string, opts: { fetch?: typeof fetch; timeoutMs?: number } = {}): Promise<string[] | null> {
  try {
    const res = await (opts.fetch ?? fetch)(`${baseUrl.replace(/\/$/, "")}/models`, { signal: AbortSignal.timeout(opts.timeoutMs ?? 800) });
    if (!res.ok) return null;
    const body = (await res.json()) as { data?: { id?: string }[] };
    return (body.data ?? []).map((m) => String(m.id ?? "")).filter(Boolean);
  } catch {
    return null;
  }
}

/** 기본 포트에서 Ollama·LM Studio 찾기 */
export async function detectLocal(opts: { fetch?: typeof fetch } = {}): Promise<LocalServer[]> {
  const found = await Promise.all(
    LOCAL_CANDIDATES.map(async (c): Promise<LocalServer | null> => {
      const models = await probeLocal(c.baseUrl, opts);
      return models ? { name: c.name, baseUrl: c.baseUrl, models } : null;
    }),
  );
  return found.filter((x): x is LocalServer => x !== null);
}

/** 모델 이름에서 크기(B 단위 매개변수 수) 추정: 'llama3.2:3b' → 3, 'qwen2.5-14b-instruct' → 14 */
export function modelSizeB(model: string): number | null {
  const m = model.toLowerCase().match(/(?:^|[^a-z0-9.])(\d+(?:\.\d+)?)\s*b(?![a-z])/);
  return m ? Number(m[1]) : null;
}

/**
 * 작은 모델 품질 경고. ponytail: 이름으로 크기를 짐작 — 이름에 크기가 없으면 경고 대신 '확인 불가' 안내.
 */
export function localQualityWarning(model: string): string {
  const size = modelSizeB(model);
  if (size === null) return "모델 크기를 알 수 없어요. 30B보다 작은 모델은 채점표 형식을 자주 틀리고 근거가 약할 수 있어요.";
  if (size < 30) return `${size}B 모델은 작아서 채점표 형식을 자주 틀리고 근거·점수가 부정확할 수 있어요. 연습용 참고로만 쓰세요.`;
  return "내 PC 모델은 클라우드 모델보다 느리고 피드백이 짧을 수 있어요.";
}
