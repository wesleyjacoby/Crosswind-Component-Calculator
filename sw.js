// Network first, so updates arrive; the saved copy is used offline.
const CACHE = 'e6b-v1';
const FILES = ['./', 'index.html', 'styles.css', 'manifest.webmanifest', 'js/app.js', 'js/calculators.js', 'js/draw.js', 'js/e6b.js', 'js/pad.js',
	'fonts/atkinson-hyperlegible-next-latin.woff2', 'icons/icon.svg', 'icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', (e) => {
	e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
	e.waitUntil(caches.keys()
		.then((keys) => Promise.all(keys.filter((k) => k.startsWith('e6b-') && k !== CACHE).map((k) => caches.delete(k))))
		.then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
	if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
	e.respondWith(fetch(e.request, { cache: 'no-cache' })
		.then((res) => {
			if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy))); }
			return res;
		})
		.catch(() => caches.match(e.request, { ignoreSearch: true })));
});
