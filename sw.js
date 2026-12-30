/* mypage service worker
   - 페이지(HTML)는 항상 네트워크를 먼저 확인하고, 오프라인일 때만 저장본을 씁니다.
   - 그 밖의 파일은 저장본을 먼저 보여 주고 뒤에서 새로 받아 둡니다.
   - 배포할 때마다 VERSION을 바꾸면 이전 저장본은 지워집니다. 같은 주소의 다른 앱 저장본은 건드리지 않습니다. */
const VERSION = "mypage-v2026-12-30-2";
const PRECACHE = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/apple-touch-icon.png",
  "./img/logo-mark.webp",
  "./img/logo-full-380.webp",
  "./img/logo-full.webp",
  "./img/shots/wms-sim.webp",
  "./img/shots/devportal-os.webp",
  "./img/shots/draftxi.webp",
  "./img/shots/drive.webp",
  "./img/shots/sky-transit.webp",
  "./img/shots/sejong-apps-v3.webp",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("mypage-") && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // 페이지 이동: 네트워크 우선
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put("./index.html", copy));
          return res;
        })
        .catch(() => caches.match("./index.html"))
    );
    return;
  }

  const sameOrigin = url.origin === self.location.origin;
  const cdn = url.hostname === "cdn.jsdelivr.net";
  if (!sameOrigin && !cdn) return;
  // PDF는 큰 파일이라 저장하지 않습니다
  if (sameOrigin && url.pathname.endsWith(".pdf")) return;

  // 그 밖의 파일: 저장본 먼저, 뒤에서 갱신
  event.respondWith(
    caches.open(VERSION).then((cache) =>
      cache.match(req).then((cached) => {
        const network = fetch(req)
          .then((res) => {
            if (res && (res.ok || res.type === "opaque")) cache.put(req, res.clone());
            return res;
          })
          .catch(() => cached);
        return cached || network;
      })
    )
  );
});
