const CACHE_NAME = 'taskflow-v1';
const STATIC_ASSETS = [
    '/agent/',
    '/agent/index.html',
    '/agent/css/styles.css',
    '/agent/js/app.js',
    '/agent/manifest.json'
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => {
            // Кешуємо поштучно, щоб одна помилка не зламала все
            return Promise.all(
                STATIC_ASSETS.map(url => 
                    fetch(url).then(response => {
                        if (response.ok) {
                            return cache.put(url, response);
                        }
                        console.warn('Не вдалося закешувати:', url);
                    }).catch(err => {
                        console.warn('Помилка кешування:', url, err);
                    })
                )
            );
        }).then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((cacheNames) => {
            return Promise.all(
                cacheNames
                    .filter((name) => name !== CACHE_NAME)
                    .map((name) => caches.delete(name))
            );
        }).then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    event.respondWith(
        caches.match(event.request).then((response) => {
            return response || fetch(event.request).catch(() => {
                if (event.request.destination === 'document') {
                    return caches.match('/agent/index.html');
                }
            });
        })
    );
});

// Обробка push-сповіщень
self.addEventListener('push', (event) => {
    const data = event.data.json();
    event.waitUntil(
        self.registration.showNotification(data.title, {
            body: data.body,
            icon: 'icons/icon-192.png',
            badge: 'icons/icon-72.png',
            tag: data.tag || 'taskflow-reminder',
            requireInteraction: true,
            actions: [
                {
                    action: 'open',
                    title: 'Відкрити'
                },
                {
                    action: 'dismiss',
                    title: 'Відкласти'
                }
            ]
        })
    );
});

// Обробка кліків по сповіщеннях
self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    
    if (event.action === 'open' || event.action === '') {
        event.waitUntil(
            clients.openWindow('/')
        );
    }
});