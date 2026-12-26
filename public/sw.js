self.addEventListener("push", (e) =>
  e.waitUntil(
    self.registration.showNotification("روغن‌یار", {
      body: e.data.text(),
      dir: "rtl",
      lang: "fa",
    }),
  ),
);
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(clients.openWindow("/"));
});
