const push = require("web-push");
const { one, all, run, transaction } = require("./db");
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
// Save alerts and pending deliveries in the caller's card transaction.
function notify(uid, msg, card = null) {
  const now = Date.now();
  const id = run(
    "INSERT INTO alerts(uid,msg,created) VALUES(?,?,?)",
    uid,
    msg,
    now,
  ).lastInsertRowid;
  run(
    "INSERT INTO deliveries(alert,endpoint,card,after) SELECT ?,endpoint,?,? FROM devices WHERE uid=?",
    id,
    card,
    now,
    uid,
  );
}
let sending = false;
async function deliver(now = Date.now(), send = push.sendNotification) {
  if (sending) return;
  sending = true;
  try {
    const jobs = all(
      "SELECT alert,endpoint FROM deliveries WHERE after<=? ORDER BY after LIMIT 50",
      now,
    );
    for (const { alert, endpoint } of jobs) {
      const job = one(
        `SELECT d.*,s.sub,a.msg,a.created FROM deliveries d JOIN devices s ON d.endpoint=s.endpoint
 JOIN alerts a ON a.id=d.alert AND a.uid=s.uid WHERE alert=? AND d.endpoint=?`,
        alert,
        endpoint,
      );
      if (!job) continue;
      const drop = () =>
        run(
          "DELETE FROM deliveries WHERE alert=? AND endpoint=?",
          alert,
          endpoint,
        );
      if (
        now - job.created >= 86400000 ||
        (job.card &&
          one(
            "SELECT 1 FROM cards WHERE customer=(SELECT customer FROM cards WHERE id=?) AND id>?",
            job.card,
            job.card,
          ))
      ) {
        drop();
        continue;
      }
      try {
        await send(JSON.parse(job.sub), job.msg, { timeout: 10000, TTL: 3600 });
        drop();
      } catch (e) {
        if ([404, 410].includes(e.statusCode))
          run(
            "DELETE FROM devices WHERE endpoint=? AND sub=?",
            endpoint,
            job.sub,
          );
        else if (job.retry >= 5 || [400, 413].includes(e.statusCode)) drop();
        else
          run(
            "UPDATE deliveries SET retry=retry+1,after=? WHERE alert=? AND endpoint=?",
            now + 60000 * 3 ** job.retry,
            alert,
            endpoint,
          );
      }
    }
  } finally {
    sending = false;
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
  push.generateRequestDetails(sub, "test");
  if (
    one(
      "SELECT 1 FROM devices WHERE endpoint=? AND uid=? AND sub=?",
      sub.endpoint,
      uid,
      JSON.stringify(sub),
    )
  )
    return;
  run(
    "INSERT OR REPLACE INTO devices VALUES(?,?,?)",
    sub.endpoint,
    uid,
    JSON.stringify(sub),
  );
}
function remind(now = Date.now()) {
  for (const card of all(
    `SELECT c.*,u.car,u.plate,s.name shopName FROM cards c JOIN users u ON u.id=c.customer JOIN users s ON s.id=c.shop
WHERE reminded=0 AND due<=? AND NOT EXISTS(SELECT 1 FROM cards n WHERE n.customer=c.customer AND n.id>c.id)`,
    now,
  )) {
    transaction(() => {
      if (
        run("UPDATE cards SET reminded=1 WHERE id=? AND reminded=0", card.id)
          .changes
      ) {
        notify(
          card.customer,
          "زمان بررسی روغن " +
            card.car +
            " رسیده است. کیلومتر تعویض بعدی " +
            card.next.toLocaleString("fa-IR") +
            " · " +
            card.shopName,
          card.id,
        );
        notify(
          card.shop,
          "موعد سرویس " + card.car + " با پلاک " + card.plate + " رسیده است.",
          card.id,
        );
      }
    });
  }
}
module.exports = { notify, remind, subscribe, publicKey, deliver };
