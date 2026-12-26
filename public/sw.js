self.addEventListener("push", (e) =>
  e.waitUntil(
    self.registration.showNotification("روغن‌یار", {
      body: e.data
        .text()
        .replace(/[0-9٠-٩]/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[d.charCodeAt(0) & 15]),
      dir: "rtl",
      icon: "/icon-192.png",
      lang: "fa",
    }),
  ),
);
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(clients.openWindow("/"));
});
// Never cache account information. Provide a way back when started offline.
self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;
  event.respondWith(
    fetch(event.request).catch(
      () =>
        new Response(
          '<html dir="rtl" lang="fa"><meta name="viewport" content="width=device-width, initial-scale=1"><h2>اینترنت در دسترس نیست</h2><p>برای دیدن کارت‌ها به اینترنت وصل شوید.</p><a href="/">تلاش دوباره</a></html>',
          { headers: { "Content-Type": "text/html;charset=utf-8" } },
        ),
    ),
  );
});
