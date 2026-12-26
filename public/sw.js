self.addEventListener("push", (e) =>
  e.waitUntil(
    self.registration.showNotification("روغن‌یار", {
      body: e.data
        .text()
        .replace(/[0-9٠-٩]/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[d.charCodeAt(0) & 15]),
      dir: "rtl",
      lang: "fa",
    }),
  ),
);
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(clients.openWindow("/"));
});
