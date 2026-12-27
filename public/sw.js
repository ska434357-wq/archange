/**
 * Service Worker principal de Concours+ (DIGISOLIA)
 * Placé à la racine publique (/sw.js -> public/sw.js).
 *
 * Responsabilités :
 * - Écouter l'événement "push" (payload JSON : { title, body, tag, url?, actions?, renotify?, category?, notifId? })
 *   et afficher la notification système même lorsque l'application est fermée.
 * - Écouter l'événement "notificationclick" : fermer la notification puis ouvrir ou focaliser l'application.
 * - Ne contient aucun intercepteur "fetch" agressif afin d'éviter tout cache bloquant.
 */

self.addEventListener('install', () => {
  // Active immédiatement la nouvelle version du Service Worker sans attendre la fermeture des onglets
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  // Prend immédiatement le contrôle des fenêtres ouvertes de l'application
  event.waitUntil(self.clients.claim());
});

// Réception d'une notification Web Push envoyée par le serveur (même app fermée)
self.addEventListener('push', (event) => {
  let payload = {};

  if (event.data) {
    try {
      payload = event.data.json();
    } catch {
      // Fallback si le payload envoyé n'est pas du JSON valide
      payload = {
        title: 'Concours+ · Rappel',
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
      : 'Un rappel de révision vous attend sur Concours+.';

  const tag =
    typeof payload.tag === 'string' && payload.tag.trim()
      ? payload.tag.trim()
      : 'concours-plus-notif';

  // URL interne sécurisée (empêche les redirections externes non maîtrisées)
  const url =
    typeof payload.url === 'string' && payload.url.startsWith('/')
      ? payload.url
      : '/?open=daily-question';

  // Boutons d'action optionnels (2 max selon les navigateurs mobiles)
  const actions = Array.isArray(payload.actions)
    ? payload.actions
        .filter((a) => a && typeof a.action === 'string' && typeof a.title === 'string')
        .slice(0, 2)
        .map((a) => ({ action: a.action, title: a.title }))
    : [];

  const options = {
    body,
    tag,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    renotify: Boolean(payload.renotify),
    actions,
    data: {
      url,
      category: payload.category || 'rappel',
      notifId: payload.notifId || '',
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

// Clic sur la notification (ou sur un bouton d'action)
self.addEventListener('notificationclick', (event) => {
  // 1. Ferme systématiquement la notification cliquée
  event.notification.close();

  // Action optionnelle "Dans 1 h" : reporte le rappel côté serveur sans ouvrir l'interface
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
            self.registration.showNotification('Rappel reporté · Concours+', {
              body: 'Nous vous rappellerons dans environ 1 heure.',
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

  // 2. Ouvre l'application ou focalise un onglet déjà ouvert sur le même domaine
  const rawUrl =
    event.notification &&
    event.notification.data &&
    typeof event.notification.data.url === 'string' &&
    event.notification.data.url.startsWith('/')
      ? event.notification.data.url
      : '/';

  const targetUrl = new URL(rawUrl, self.location.origin).href;

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((windowClients) => {
        for (const client of windowClients) {
          if ('focus' in client && client.url.startsWith(self.location.origin)) {
            if ('navigate' in client) {
              return client
                .navigate(targetUrl)
                .then((navigated) => (navigated ? navigated.focus() : client.focus()));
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
