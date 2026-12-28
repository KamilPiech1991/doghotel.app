// Działa w tle i pokazuje powiadomienia także przy zamkniętej aplikacji. Niczego nie zapisuje w pamięci podręcznej.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

const scope = () => self.registration.scope;

self.addEventListener('push', e => {
  let m = {};
  try { m = e.data ? e.data.json() : {}; } catch { /* pusta wiadomość */ }
  e.waitUntil(self.registration.showNotification(m.title || 'Psotelgracja', {
    body: m.body || 'Sprawdź dzisiejsze przyjazdy i odjazdy.',
    tag: m.tag, renotify: !!m.tag, requireInteraction: true, vibrate: [200, 100, 200],
    icon: `${scope()}icon-192.png`, badge: `${scope()}icon-192.png`, lang: 'pl',
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const app = open.find(c => c.url.startsWith(scope()));
    if (!app) return self.clients.openWindow(`${scope()}powiadomienia`);
    app.postMessage({ psotel: 'powiadomienia' });
    return app.focus();
  })());
});
