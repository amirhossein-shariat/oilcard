const push = require("web-push");
const { one, all, run } = require("./db");
let keys = one("SELECT value FROM settings WHERE key='vapid'");
if (!keys) {
  keys = { value: JSON.stringify(push.generateVAPIDKeys()) };
  run("INSERT INTO settings VALUES('vapid',?)", keys.value);
}
const { publicKey, privateKey } = JSON.parse(keys.value);
push.setVapidDetails(
  process.env.VAPID_CONTACT || "mailto:admin@example.com",
  publicKey,
  privateKey,
);
function notify(uid, msg) {
  run(
    "INSERT INTO alerts(uid,msg,created) VALUES(?,?,?)",
    uid,
    msg,
    Date.now(),
  );
  for (const device of all("SELECT * FROM devices WHERE uid=?", uid)) {
    push.sendNotification(JSON.parse(device.sub), msg).catch((e) => {
      if ([404, 410].includes(e.statusCode))
        run("DELETE FROM devices WHERE endpoint=?", device.endpoint);
      else console.error("Push delivery failed", e.statusCode);
    });
  }
}
function subscribe(uid, sub) {
  const url = new URL(sub.endpoint);
  if (
    url.protocol !== "https:" ||
    url.port ||
    url.username ||
    url.password ||
    !/^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9.-]+\.notify\.windows\.com|web\.push\.apple\.com)$/.test(
      url.hostname,
    ) ||
    !sub.keys?.auth ||
    !sub.keys?.p256dh
  )
    throw Error("push");
  run(
    "INSERT OR REPLACE INTO devices VALUES(?,?,?)",
    sub.endpoint,
    uid,
    JSON.stringify(sub),
  );
}
function remind(now = Date.now()) {
  for (const card of all(
    `SELECT c.*,u.car FROM cards c JOIN users u ON u.id=c.customer
WHERE reminded=0 AND due<=? AND NOT EXISTS(SELECT 1 FROM cards n WHERE n.customer=c.customer AND n.id>c.id)`,
    now,
  )) {
    if (
      run("UPDATE cards SET reminded=1 WHERE id=? AND reminded=0", card.id)
        .changes
    ) {
      notify(
        card.customer,
        "زمان بررسی روغن " +
          card.car +
          " رسیده است. کیلومتر تعویض بعدی " +
          card.next.toLocaleString("fa-IR"),
      );
      notify(card.shop, "موعد سرویس " + card.car + " رسیده است.");
    }
  }
}
module.exports = { notify, remind, subscribe, publicKey };
