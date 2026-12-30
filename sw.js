const CACHE = 'kaigiroku-v1';
const FILES = [
    './',
    'index.html',
    'manifest.webmanifest',
    'icon-180.png',
    'icon-192.png',
    'icon-512.png',
];
const NETWORK_TIMEOUT_MS = 3000;

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE)
            .then((cache) => cache.addAll(FILES.map((url) => new Request(url, { cache: 'reload' }))))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(
                keys
                    .filter((key) => key.startsWith('kaigiroku-') && key !== CACHE)
                    .map((key) => caches.delete(key))
            ))
            .then(() => self.clients.claim())
    );
});

async function matchFromCache(request) {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) {
        return cached;
    }
    if (request.mode === 'navigate') {
        return cache.match('index.html', { ignoreSearch: true });
    }
    return undefined;
}

self.addEventListener('fetch', (event) => {
    const { request } = event;
    if (request.method !== 'GET') {
        return;
    }

    const url = new URL(request.url);
    if (url.origin !== self.location.origin) {
        return;
    }

    let cacheUpdate = Promise.resolve();
    const networkPromise = fetch(request).then((response) => {
        if (response.ok) {
            const copy = response.clone();
            cacheUpdate = caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
    });

    event.waitUntil(
        networkPromise
            .then(() => cacheUpdate)
            .catch(() => {})
    );

    const responsePromise = new Promise((resolve, reject) => {
        let settled = false;
        let fallbackStarted = false;

        const fallbackToCache = () => {
            if (fallbackStarted || settled) {
                return;
            }
            fallbackStarted = true;
            matchFromCache(request)
                .catch(() => undefined)
                .then((cached) => {
                    if (settled) {
                        return;
                    }
                    if (cached) {
                        settled = true;
                        resolve(cached);
                    } else {
                        networkPromise.then(
                            (response) => {
                                if (!settled) {
                                    settled = true;
                                    resolve(response);
                                }
                            },
                            (error) => {
                                if (!settled) {
                                    settled = true;
                                    reject(error);
                                }
                            }
                        );
                    }
                });
        };

        const timerId = setTimeout(() => {
            fallbackToCache();
        }, NETWORK_TIMEOUT_MS);

        networkPromise.then(
            (response) => {
                clearTimeout(timerId);
                if (!settled) {
                    settled = true;
                    resolve(response);
                }
            },
            () => {
                clearTimeout(timerId);
                fallbackToCache();
            }
        );
    });

    event.respondWith(responsePromise);
});
