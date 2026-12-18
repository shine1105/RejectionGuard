self.addEventListener('push', (event) => {
  let message;
  try {
    message = event.data?.json();
  } catch {
    return;
  }
  if (
    !message ||
    typeof message.title !== 'string' ||
    typeof message.body !== 'string' ||
    !/^[A-Za-z0-9_-]{32}$/u.test(message.id)
  )
    return;
  event.waitUntil(
    self.registration.showNotification(message.title, {
      body: message.body,
      tag: message.id,
      renotify: false,
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.openWindow(new URL('#alerts', self.registration.scope).href),
  );
});
