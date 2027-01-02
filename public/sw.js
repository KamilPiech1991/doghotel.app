// Działa w tle i pokazuje powiadomienia także przy zamkniętej aplikacji. Niczego nie zapisuje w pamięci podręcznej.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

const scope = () => self.registration.scope;

self.addEventListener('push', e => {
  let m = {};
  try { m = e.data ? e.data.json() : {}; } catch { /* pusta wiadomość */ }
  e.waitUntil(self.registration.showNotification(m.title || 'Psotelgracja', {
    body: m.body || 'Sprawdź dzisiejsze przyjazdy i odjazdy.',
    data: { strona: m.strona }, tag: m.tag, renotify: !!m.tag, requireInteraction: true, vibrate: [200, 100, 200],
    icon: `${scope()}icon-192.png`, badge: `${scope()}badge-96.png`, lang: 'pl',
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const strona = (e.notification.data && e.notification.data.strona) || 'powiadomienia';
  e.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const app = open.find(c => c.url.startsWith(scope()));
    if (!app) return self.clients.openWindow(`${scope()}${strona}`);
    app.postMessage({ psotel: 'powiadomienia', strona });
    return app.focus();
  })());
});
