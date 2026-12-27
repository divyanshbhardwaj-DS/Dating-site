self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = {};
  }

  const title = typeof payload.title === 'string' ? payload.title : 'Mingloo';
  const body = typeof payload.body === 'string' ? payload.body : 'You have a new notification.';
  const tag = typeof payload.tag === 'string' ? payload.tag : 'mingloo-notification';
  let url = '/';
  try {
    const requested = new URL(typeof payload.url === 'string' ? payload.url : '/', self.location.origin);
    if (requested.origin === self.location.origin) url = `${requested.pathname}${requested.search}${requested.hash}`;
  } catch {
    url = '/';
  }

  event.waitUntil(self.registration.showNotification(title, {
    body,
    icon: '/logo.png',
    badge: '/icons.svg',
    tag,
    data: { url },
    renotify: false,
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const requested = new URL(event.notification.data?.url || '/', self.location.origin);
  const targetUrl = requested.origin === self.location.origin ? requested.href : `${self.location.origin}/`;

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if ('focus' in client) {
        await client.focus();
        if ('navigate' in client) await client.navigate(targetUrl);
        return;
      }
    }
    await self.clients.openWindow(targetUrl);
  })());
});
