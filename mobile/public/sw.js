// Alibe's service worker: shows web push notifications (the home-screen web
// app on iPhone, and browsers) and opens the right screen when one is tapped.
// The server sends { title, body, data }; data is what the phone app gets.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let message = {};
  try {
    message = event.data ? event.data.json() : {};
  } catch (e) {
    message = { body: event.data ? event.data.text() : "" };
  }
  const data = message.data || {};
  // iOS requires every push to show a notification, so always show one.
  event.waitUntil(
    self.registration.showNotification(message.title || "Alibe", {
      body: message.body || "",
      icon: "/api/brand/icon-192.png",
      badge: "/api/brand/icon-192.png",
      // One notification per chat or order: a newer one replaces the older.
      tag: data.conversationId || data.orderId || data.listingId || undefined,
      data,
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const open = windows[0];
      if (open) {
        // The app is running: bring it forward and let it navigate.
        await open.focus();
        open.postMessage({ type: "alibe-notification-open", data });
        return;
      }
      // Not running: start it with what to open in the address.
      await self.clients.openWindow("/?open=" + encodeURIComponent(JSON.stringify(data)));
    })()
  );
});
