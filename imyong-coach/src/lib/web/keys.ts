import { kvDelete, kvGet, kvSet } from "@/lib/kv";

/**
 * 웹판 AI 키 보관 — 이 브라우저의 IndexedDB에만. 서버로 보내지 않음.
 * 내보낼 수 없는(non-extractable) WebCrypto AES-GCM 키로 암호화해 저장 → 저장소 파일을 복사해 가도 키 문자열은 안 보임.
 */
export interface WebKeys {
  gemini?: string;
  openrouter?: string;
  openrouterModel?: string;
  openai?: string;
  openaiModel?: string;
  anthropic?: string;
  anthropicModel?: string;
  xai?: string;
  xaiModel?: string;
  onboarded?: boolean;
}

const CRYPTO_KEY = "web-keys:crypto";
const DATA_KEY = "web-keys:data";

async function cryptoKey(): Promise<CryptoKey> {
  const saved = await kvGet<CryptoKey>(CRYPTO_KEY).catch(() => undefined);
  if (saved) return saved;
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  await kvSet(CRYPTO_KEY, key);
  return key;
}

let cache: WebKeys | null = null;

export async function loadWebKeys(): Promise<WebKeys> {
  if (cache) return cache;
  const box = await kvGet<{ iv: Uint8Array; data: ArrayBuffer }>(DATA_KEY).catch(() => undefined);
  if (!box) return (cache = {});
  try {
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: box.iv as Uint8Array<ArrayBuffer> }, await cryptoKey(), box.data);
    cache = JSON.parse(new TextDecoder().decode(plain)) as WebKeys;
  } catch {
    cache = {};
  }
  return cache;
}

/** 일부만 바꿔 저장 (빈 문자열 = 지우기) */
export async function saveWebKeys(patch: Partial<WebKeys>): Promise<WebKeys> {
  const next: WebKeys = { ...(await loadWebKeys()) };
  for (const [k, v] of Object.entries(patch) as [keyof WebKeys, unknown][]) {
    if (v === "" || v === undefined || v === null) delete next[k];
    else (next as Record<string, unknown>)[k] = typeof v === "string" ? v.trim() : v;
  }
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await cryptoKey(), new TextEncoder().encode(JSON.stringify(next)));
  await kvSet(DATA_KEY, { iv, data });
  cache = next;
  return next;
}

export async function clearWebKeys() {
  cache = null;
  await kvDelete(DATA_KEY);
}

export const maskKey = (key?: string) => (key ? (key.length <= 8 ? "••••" : `••••${key.slice(-4)}`) : null);
