// The saved copy loads first, so a weak signal never holds the app up. A new version.js means a new copy,
// which downloads in the background and waits until the user asks for it.
importScripts('js/version.js');
const CACHE = `e6b-${self.VERSION}`;
const FILES = ['./', 'index.html', 'styles.css', 'manifest.webmanifest', 'js/version.js', 'js/app.js', 'js/calculators.js', 'js/draw.js', 'js/e6b.js', 'js/pad.js',
	'fonts/atkinson-hyperlegible-next-latin.woff2', 'icons/icon.svg', 'icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/icon-512.png'];
// While developing, go to the network first so that edits show straight away.
const DEV = ['localhost', '127.0.0.1'].includes(location.hostname);

self.addEventListener('install', (e) => {
	// 'reload' skips the browser's own cache, which could hand back files from the last version.
	e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});
self.addEventListener('message', (e) => {
	if (e.data === 'update') self.skipWaiting();
});
self.addEventListener('activate', (e) => {
	e.waitUntil(caches.keys()
		.then((keys) => Promise.all(keys.filter((k) => k.startsWith('e6b-') && k !== CACHE).map((k) => caches.delete(k))))
		.then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
	if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
	const saved = () => caches.open(CACHE).then((c) => c.match(e.request, { ignoreSearch: true }));
	e.respondWith(DEV
		? fetch(e.request, { cache: 'no-cache' }).catch(saved)
		: saved().then((res) => res || fetch(e.request)));
});
