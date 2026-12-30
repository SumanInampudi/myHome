self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const tasks = [
    self.registration.showNotification(data.title || "My Pocket", {
      body: data.body || "You have new reminders.",
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: data.tag || "mypocket-reminders",
      renotify: Boolean(data.tag),
      data: { url: data.url || "/books/reminders" },
    }),
  ];
  if (typeof data.badge === "number" && self.navigator.setAppBadge) tasks.push(self.navigator.setAppBadge(data.badge).catch(() => undefined));
  event.waitUntil(Promise.all(tasks));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/books/reminders", self.location.origin);
  if (url.origin !== self.location.origin) return;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const open = windows[0];
      if (open) {
        await open.focus();
        if (open.navigate) {
          try {
            await open.navigate(url.href);
            return;
          } catch {
            /* fall through to a new window */
          }
        }
      }
      await self.clients.openWindow(url.href);
    })(),
  );
});
