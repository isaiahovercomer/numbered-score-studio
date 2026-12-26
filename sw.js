const prefix = 'numbered-score-studio:' + self.registration.scope + ':';
const cacheName = prefix + 'e51132aa01a627b40dc7';
const scope = self.registration.scope;
const index = new URL('index.html', scope).href;
const assets = new Set(["LAME-LICENSE","analysis-worker.js","app.js","audio-analysis.js","audio-infer.js","audio-review.js","audio.js","auth-admin.css","auth-admin.js","bar-audition.js","bar-listening.js","cello-41.mp3","cello-43.mp3","cello-45.mp3","cello-46.mp3","cello-48.mp3","cello-50.mp3","config.json","credits.txt","dom.js","encode-worker.js","example.json","flute-72.mp3","flute-76.mp3","flute-81.mp3","font-metrics.js","i18n-dict.js","i18n.js","index.html","lame.min.js","lyrics-diagnose.js","mandarin.js","manifest.webmanifest","mixer.js","mobile-workspace.js","music.js","musicxml.js","pdf-export.js","pdf-import.js","piano-42.mp3","piano-45.mp3","piano-48.mp3","piano-51.mp3","piano-54.mp3","piano-57.mp3","piano-60.mp3","piano-63.mp3","piano-66.mp3","piano-69.mp3","piano-72.mp3","piano-75.mp3","preview-notes.js","preview-score.js","project-history.js","project-session.js","review-list.js","samples.json","score-bridge.js","score-edit.js","sheet-preview.js","singing.js","studio-192.png","studio-512.png","studio-analysis.js","studio-chords.js","studio-lyrics.js","studio-word.js","studio.js","style.css","suno-preset.js","tour-steps.js","tour.js","vendor/pdfjs/LICENSE","vendor/pdfjs/pdf.min.mjs","vendor/pdfjs/pdf.worker.min.mjs","violin-55.mp3","violin-60.mp3","violin-64.mp3","violin-69.mp3","violin-72.mp3","voice-dsp.js","webmcp.js","word-chords.js","word-docx.js","word-export.js","word-notation.js","word-options.js","wording-rules.js","wording.js"].map(f => new URL(f, scope).href));
self.addEventListener('install', event => {
  // Cloudflare Pages 會把 index.html 轉址到 /，轉址過的回應不能拿來回應頁面導覽，所以重新包成一般回應。
  event.waitUntil(caches.open(cacheName).then(cache => Promise.all([...assets].map(async url => {
    const req = new Request(url, {cache: 'reload'});
    const res = await fetch(req);
    if (!res.ok) throw new Error('precache failed: ' + url + ' ' + res.status);
    const cached = res.redirected
      ? new Response(await res.blob(), {status: 200, statusText: 'OK', headers: res.headers}) : res;
    await cache.put(req, cached);
  }))));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(prefix) && key !== cacheName) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const req = event.request;
  const url = new URL(req.url);
  if (url.pathname.startsWith('/api/')) return;
  if (req.method !== 'GET' || req.headers.has('Range')) return;
  const path = url.origin + url.pathname;
  const navigation = req.mode === 'navigate' && (path === scope || path === index);
  const key = navigation ? index : url.href;
  if (!assets.has(key)) return;
  event.respondWith(caches.open(cacheName).then(async cache => (await cache.match(key)) || fetch(req)));
});
