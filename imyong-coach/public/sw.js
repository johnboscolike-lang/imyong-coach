// 웹판 오프라인 화면 (홈 화면에 추가했을 때): 한 번 연 화면·정적 파일을 기억해 두고, 인터넷이 끊겨도 앱 틀이 열리게.
// 연습 기록은 원래 이 기기(IndexedDB)에 있으므로 끊겨도 남습니다. AI 요청·키는 기억하지 않음(다른 주소라 이 캐시와 무관).
const CACHE = "imyong-coach-v2";
const SHELL = ["/", "/setup", "/history", "/exam", "/prep", "/report", "/manifest.webmanifest", "/icons/icon-192.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/")) return;
  if (e.request.mode === "navigate") {
    // 화면: 인터넷 먼저, 안 되면 기억한 화면
    e.respondWith(
      fetch(e.request)
        .then((res) => {
          const copy = res.clone();
          void caches.open(CACHE).then((c) => c.put(e.request, copy));
          return res;
        })
        .catch(() => caches.match(e.request).then((r) => r || caches.match("/"))),
    );
    return;
  }
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/") || url.pathname.startsWith("/ffmpeg/")) {
    // 바뀌지 않는 파일: 기억한 것 먼저
    e.respondWith(
      caches.match(e.request).then(
        (hit) =>
          hit ||
          fetch(e.request).then((res) => {
            const copy = res.clone();
            void caches.open(CACHE).then((c) => c.put(e.request, copy));
            return res;
          }),
      ),
    );
  }
});
