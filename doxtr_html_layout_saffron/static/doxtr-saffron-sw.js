/* Doxtr Saffron Kitchen Timers Service Worker (notification relay, zero cache interference). */
"use strict";

const scheduledHandles = new Map();

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

function clearAllScheduled() {
  scheduledHandles.forEach((handle) => clearTimeout(handle));
  scheduledHandles.clear();
}

self.addEventListener("message", (event) => {
  const data = event.data || {};
  if (data.type !== "SYNC_TIMERS") return;
  clearAllScheduled();
  const timers = Array.isArray(data.timers) ? data.timers : [];
  const rootUrl = data.rootUrl || self.registration.scope;
  const now = Date.now();
  timers.forEach((timer) => {
    if (!timer || timer.state !== "running" || typeof timer.endAtMs !== "number") return;
    const delayMs = timer.endAtMs - now;
    if (delayMs > 6 * 60 * 60 * 1000) return;
    const handle = setTimeout(() => {
      scheduledHandles.delete(timer.id);
      const title =
        "Timer Done: " +
        (timer.recipeTitle ? timer.recipeTitle + " — " : "") +
        (timer.label || "Kitchen Timer");
      self.registration.showNotification(title, {
        body: timer.recipeTitle
          ? "Tap to return to " + timer.recipeTitle
          : "Your kitchen timer finished.",
        tag: timer.id,
        requireInteraction: true,
        silent: false,
        data: { url: timer.recipeUrl || rootUrl },
      });
      self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
        clients.forEach((client) => {
          try {
            client.postMessage({ type: "TIMER_EXPIRED", timerId: timer.id });
          } catch (_) {}
        });
      }).catch(() => {});
    }, Math.max(0, delayMs));
    scheduledHandles.set(timer.id, handle);
  });
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl =
    (event.notification.data && event.notification.data.url) || self.registration.scope;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (let i = 0; i < clients.length; i += 1) {
        const client = clients[i];
        if (client.url === targetUrl && "focus" in client) {
          return client.focus();
        }
      }
      if (clients.length > 0 && "focus" in clients[0]) {
        clients[0].navigate(targetUrl).catch(() => {});
        return clients[0].focus();
      }
      return self.clients.openWindow(targetUrl);
    })
  );
});
