/* Concours+ Web Push Service Worker extension imported by Workbox sw.js */

self.addEventListener('push', (event) => {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json();
    } catch {
      payload = {
        title: 'Concours+ · DIGISOLIA',
        body: event.data.text(),
      };
    }
  }

  const title =
    typeof payload.title === 'string' && payload.title.trim()
      ? payload.title.trim()
      : 'Concours+ · Notification';

  const body =
    typeof payload.body === 'string' && payload.body.trim()
      ? payload.body.trim()
      : 'Une nouvelle révision vous attend sur Concours+.';

  const url =
    typeof payload.url === 'string' && payload.url.startsWith('/')
      ? payload.url
      : '/?open=daily-question';

  const tag =
    typeof payload.tag === 'string' && payload.tag.trim()
      ? payload.tag.trim()
      : 'concours-plus-notif';

  const actions = Array.isArray(payload.actions)
    ? payload.actions
        .filter((a) => a && typeof a.action === 'string' && typeof a.title === 'string')
        .slice(0, 2)
        .map((a) => ({ action: a.action, title: a.title }))
    : [];

  const options = {
    body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag,
    renotify: Boolean(payload.renotify),
    actions,
    data: {
      url,
      category: payload.category || 'actualite',
      notifId: payload.notifId || '',
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  if (event.action === 'snooze') {
    event.waitUntil(
      self.registration.pushManager
        .getSubscription()
        .then((sub) => {
          if (!sub || !sub.endpoint) return undefined;
          return fetch('/api/notifications/subscribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'snooze',
              endpoint: sub.endpoint,
              minutes: 60,
            }),
          }).then(() =>
            self.registration.showNotification('Rappel programmé · Concours+', {
              body: 'Nous vous rappellerons la Question du jour dans environ 1 heure.',
              icon: '/pwa-192x192.png',
              badge: '/pwa-192x192.png',
              tag: 'cp-snooze-ack',
            })
          );
        })
        .catch(() => undefined)
    );
    return;
  }

  const rawUrl =
    event.notification && event.notification.data && typeof event.notification.data.url === 'string'
      ? event.notification.data.url
      : '/';

  const targetUrl = new URL(rawUrl, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ('focus' in client && client.url.startsWith(self.location.origin)) {
          if ('navigate' in client) {
            return client.navigate(targetUrl).then((navigated) => (navigated ? navigated.focus() : client.focus()));
          }
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
