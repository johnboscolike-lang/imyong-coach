/**
 * 오류 문구에 섞여 들어올 수 있는 API 키·토큰을 가립니다.
 * (서버 로그 문구를 화면에 보여 주거나 '오류 정보 복사'로 남에게 보낼 때 사용 — 브라우저·서버 공용)
 */
export function redactSecrets(text: string): string {
  return text
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, "[API 키 숨김]")
    // OpenAI·OpenRouter·Anthropic·xAI 키 형식
    .replace(/\b(?:sk-(?:or-v1-|ant-|proj-)?|xai-)[A-Za-z0-9_-]{16,}/g, "[API 키 숨김]")
    .replace(/([?&](?:key|api_key|apikey|access_token|token)=)[^&\s"']+/gi, "$1[숨김]")
    .replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi, "$1[숨김]")
    .replace(/(x-goog-api-key["']?\s*[:=]\s*["']?)[^"'\s,}]+/gi, "$1[숨김]");
}
