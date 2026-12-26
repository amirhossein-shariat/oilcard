const sms = require("./otp");
const production = process.env.NODE_ENV === "production";
if (
  production &&
  (process.argv.includes("--demo") || !process.env.VAPID_CONTACT)
)
  throw Error("Production requires VAPID_CONTACT and demo mode disabled");
const http = require("node:http"),
  fs = require("node:fs"),
  crypto = require("node:crypto");
const { one, all, run, transaction, day, code, demo } = require("./db");
const {
  notify,
  remind,
  subscribe,
  deliver,
  publicKey,
} = require("./notifications");
const derive = require("node:util").promisify(crypto.scrypt);
const random = () => crypto.randomBytes(32).toString("hex");
const digest = (s) => crypto.createHash("sha256").update(s).digest("hex");
const files = {
  "/": "public/index.html",
  "/app.webmanifest": "public/app.webmanifest",
  "/icon-192.png": "public/icon-192.png",
  "/icon-512.png": "public/icon-512.png",
  "/style.css": "public/style.css",
  "/app.js": "public/app.js",
  "/sw.js": "public/sw.js",
  "/road.svg": "public/road.svg",
  "/icons.js": "node_modules/lucide/dist/umd/lucide.min.js",
  "/font.woff2":
    "node_modules/@fontsource-variable/vazirmatn/files/vazirmatn-arabic-wght-normal.woff2",
};
// Keep licensed files outside the public repository. Only expose the selected faces.
const faces = [
  ["IRANSans", 400, "IRANSans(FaNum).ttf"],
  ["IRANSans", 500, "IRANSans(FaNum)_Medium.ttf"],
  ["IRANSans", 700, "IRANSans(FaNum)_Bold.ttf"],
  ["Kalameh", 800, "KalamehFaNum-ExtraBold.ttf"],
  ["Kalameh", 900, "KalamehFaNum-Black.ttf"],
];
let fontStyles = "";
for (const [family, weight, name] of faces) {
  const file = "fonts/" + name;
  if (!fs.existsSync(file)) continue;
  const url = `/fonts/${family}-${weight}.ttf`;
  files[url] = file;
  fontStyles += `@font-face{font-family:${family};font-weight:${weight};src:url("${url}") format("truetype");font-display:swap;}\n`;
}
const types = {
  ttf: "font/ttf",
  html: "text/html; charset=utf-8",
  png: "image/png",
  webmanifest: "application/manifest+json",
  css: "text/css",
  js: "application/javascript",
  svg: "image/svg+xml",
  woff2: "font/woff2",
};
const attempts = new Map();
setInterval(() => {
  attempts.clear();
  run("DELETE FROM sessions WHERE expires<?", Date.now());
}, 600000);
function check(ok, msg = "اطلاعات واردشده را بررسی کنید", status = 400) {
  if (!ok) throw { msg, status };
}
const fields = "id,name,role,phone,car,plate,address,code,sample";
async function api(req, res) {
  const path = req.url;
  const token = digest(
    req.headers.cookie?.match(/(?:^|; *)oil=([a-f0-9]+)/)?.[1] || "",
  );
  let user = one(
    "SELECT " +
      fields +
      " FROM users JOIN sessions ON uid=id WHERE token=? AND expires>?",
    token,
    Date.now(),
  );
  if (path === "/api/state") {
    if (!user) return { demo, sms: sms.enabled };
    const shop = user.role === "shop";
    const cards = all(
      `SELECT c.*, NOT EXISTS(SELECT 1 FROM cards n WHERE n.customer=c.customer AND n.id>c.id) AS current,u.name,u.car,u.plate,s.name shopName,s.address,s.phone shopPhone FROM cards c JOIN users u ON u.id=c.customer JOIN users s ON s.id=c.shop WHERE c.${shop ? "shop" : "customer"}=? ORDER BY created DESC,id DESC`,
      user.id,
    );
    if (user.sample && shop)
      for (const card of cards)
        if (card.customer === 2)
          card.sampleCode = one("SELECT code FROM users WHERE id=2").code;
    return {
      user,
      cards,
      alerts: all(
        "SELECT * FROM alerts WHERE uid=? ORDER BY id DESC LIMIT 50",
        user.id,
      ),
      demo,
      publicKey,
    };
  }
  check(
    req.method === "POST" &&
      req.headers["content-type"] === "application/json" &&
      req.headers["sec-fetch-site"] !== "cross-site",
  );
  req.setEncoding("utf8");
  let body = "";
  for await (const chunk of req) {
    body += chunk;
    check(body.length < 12000);
  }
  const b = JSON.parse(body);
  check(b && typeof b === "object" && !Array.isArray(b));
  const str = (key, min = 1, max = 80) => {
    check(typeof b[key] === "string");
    const v = b[key].trim();
    check(v?.length >= min && v.length <= max);
    return v;
  };
  function session(uid) {
    const key = random();
    run("DELETE FROM sessions WHERE token=?", token);
    run(
      "INSERT INTO sessions VALUES(?,?,?)",
      digest(key),
      uid,
      Date.now() + day * 30,
    );
    res.setHeader(
      "Set-Cookie",
      "oil=" +
        key +
        "; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000" +
        (production || process.env.SECURE_COOKIE === "1" ? "; Secure" : ""),
    );
    return {};
  }
  if (path === "/api/demo" && demo) return session(b.role === "shop" ? 1 : 2);
  if (
    ["/api/login", "/api/register", "/api/otp", "/api/reset"].includes(path)
  ) {
    const { role, phone, password } = b;
    check(
      ["customer", "shop"].includes(role) &&
        typeof phone === "string" &&
        /^09[0-9]{9}$/.test(phone),
      "شماره موبایل را با ۰۹ وارد کنید",
    );
    if (path === "/api/otp") {
      check(sms.enabled && ["register", "reset"].includes(b.purpose));
      await sms.issue(b);
      return {};
    }
    check(
      typeof password === "string" &&
        password.length >= 8 &&
        password.length <= 128,
      "رمز باید بین ۸ تا ۱۲۸ کاراکتر باشد",
    );
    attempts.set(phone, (attempts.get(phone) || 0) + 1);
    check(attempts.get(phone) <= 15, "کمی بعد دوباره تلاش کنید", 429);
    const row = one(
      "SELECT * FROM users WHERE phone=? AND role=?",
      phone,
      role,
    );
    const salt =
      path === "/api/login" && row?.hash ? row.hash.split(":")[0] : random();
    const hash =
      salt + ":" + (await derive(password, salt, 64)).toString("hex");
    if (path === "/api/login") {
      check(
        row?.hash &&
          one("SELECT 1 FROM users WHERE id=? AND hash=?", row.id, row.hash) &&
          crypto.timingSafeEqual(Buffer.from(row.hash), Buffer.from(hash)),
        "شماره، نقش یا رمز عبور اشتباه است",
      );
      return session(row.id);
    }
    if (path === "/api/reset") {
      check(sms.enabled);
      sms.consume({ ...b, purpose: "reset" });
      check(row?.hash, "حساب با این شماره و نقش پیدا نشد.");
      transaction(() => {
        run("UPDATE users SET hash=? WHERE id=?", hash, row.id);
        run("DELETE FROM sessions WHERE uid=?", row.id);
        run("DELETE FROM devices WHERE uid=?", row.id);
      });
      return session(row.id);
    }
    check(
      !row && !one("SELECT 1 FROM users WHERE phone=? AND role=?", phone, role),
      "این شماره قبلاً ثبت شده است",
    );
    const shop = role === "shop";
    const name = str("name", 2),
      address = shop ? str("address", 4, 250) : null,
      plate = shop ? null : str("plate", 5, 30),
      car = shop ? null : str("car", 2);
    if (sms.enabled) sms.consume({ ...b, purpose: "register" });
    const result = run(
      "INSERT INTO users(role,name,phone,hash,address,plate,car,code) VALUES(?,?,?,?,?,?,?,?)",
      role,
      name,
      phone,
      hash,
      address,
      plate,
      car,
      shop ? null : code(),
    );
    return session(result.lastInsertRowid);
  }
  check(user, "دوباره وارد شوید", 401);
  if (path === "/api/logout") {
    run("DELETE FROM sessions WHERE token=?", token);
    run(
      "DELETE FROM devices WHERE uid=? AND endpoint=?",
      user.id,
      b.endpoint || "",
    );
    res.setHeader(
      "Set-Cookie",
      "oil=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax",
    );
    return {};
  }
  if (path === "/api/seen") {
    check(Number.isSafeInteger(b.through));
    run("UPDATE alerts SET seen=1 WHERE uid=? AND id<=?", user.id, b.through);
    return {};
  }
  if (path === "/api/push-status")
    return {
      active: !!one(
        "SELECT 1 FROM devices WHERE uid=? AND endpoint=?",
        user.id,
        str("endpoint", 1, 4096),
      ),
    };
  if (path === "/api/unsubscribe") {
    run(
      "DELETE FROM devices WHERE uid=? AND endpoint=?",
      user.id,
      str("endpoint", 1, 4096),
    );
    return {};
  }
  if (path === "/api/push") {
    subscribe(user.id, b);
    return {};
  }
  check(user.role === "shop" && path === "/api/cards", "دسترسی ندارید", 403);
  if (b.request !== undefined) {
    check(typeof b.request === "string" && /^[a-f0-9-]{36}$/.test(b.request));
    const saved = one(
      "SELECT card FROM receipts WHERE shop=? AND request=?",
      user.id,
      b.request,
    );
    if (saved) {
      const previous = one(
        "SELECT c.*,u.phone FROM cards c JOIN users u ON c.customer=u.id WHERE c.id=?",
        saved.card,
      );
      check(
        previous &&
          previous.phone === b.phone &&
          previous.km === b.km &&
          previous.next === b.next &&
          previous.due - previous.created === b.days * day &&
          Array.isArray(b.items) &&
          previous.items === b.items.join(","),
        "کارت قبلاً ثبت شده است. سوابق سرویس را بررسی کنید.",
        409,
      );
      return saved;
    }
  }
  attempts.set(user.id, (attempts.get(user.id) || 0) + 1);
  check(attempts.get(user.id) <= 50, "کمی بعد دوباره تلاش کنید");
  const client = one(
    "SELECT * FROM users WHERE role='customer' AND phone=? AND code=? AND sample=?",
    str("phone"),
    str("code"),
    user.sample,
  );
  check(client, "کد اتصال یا شماره مشتری اشتباه است");
  const { km, next, days, items } = b;
  check(
    [km, next, days].every(Number.isInteger) &&
      km >= 0 &&
      next > km &&
      next <= 9999999 &&
      days >= 1 &&
      days <= 365,
    "کیلومتر بعدی باید بیشتر باشد و فاصله یادآوری بین ۱ تا ۳۶۵ روز باشد",
  );
  check(
    Array.isArray(items) &&
      items.includes(0) &&
      items.length === new Set(items).size &&
      items.every((i) => [0, 1, 2, 3, 4].includes(i)),
  );
  const now = Date.now();
  const card = transaction(() => {
    const id = run(
      "INSERT INTO cards(shop,customer,km,next,items,created,due) VALUES(?,?,?,?,?,?,?)",
      user.id,
      client.id,
      km,
      next,
      items.join(","),
      now,
      now + days * day,
    ).lastInsertRowid;
    run("UPDATE users SET code=? WHERE id=?", code(), client.id);
    if (b.request)
      run("INSERT INTO receipts VALUES(?,?,?)", user.id, b.request, id);
    notify(
      client.id,
      "کارت سرویس " + client.car + " در " + user.name + " ثبت شد.",
    );
    notify(
      user.id,
      "کارت سرویس " + client.car + " با پلاک " + client.plate + " ثبت شد.",
    );
    return id;
  });
  flush();
  return { card };
}
function flush() {
  deliver().catch((e) => console.error("Delivery failed", e.message));
}
http
  .createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "same-origin");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; frame-ancestors 'self'; base-uri 'none'",
    );
    if (req.url === "/fonts.css") {
      res.setHeader("Content-Type", "text/css");
      return res.end(fontStyles);
    }
    const file = Object.hasOwn(files, req.url) && files[req.url];
    if (file && fs.existsSync(file)) {
      res.setHeader("Content-Type", types[file.split(".").pop()]);
      return res.end(fs.readFileSync(file));
    }
    if (!req.url.startsWith("/api/")) {
      res.writeHead(404);
      return res.end();
    }
    res.setHeader("Content-Type", "application/json");
    try {
      res.end(JSON.stringify(await api(req, res)));
    } catch (e) {
      if (!e.status) console.error(e.message);
      res.statusCode = e.status || 400;
      res.end(JSON.stringify({ error: e.msg || "درخواست انجام نشد" }));
    }
  })
  .listen(process.env.PORT || 3000, "0.0.0.0");
function tick() {
  try {
    remind();
    flush();
  } catch (e) {
    console.error("Reminder check failed", e.message);
  }
}
tick();
setInterval(tick, 60000);
