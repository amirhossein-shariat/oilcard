const http = require("node:http"),
  fs = require("node:fs"),
  crypto = require("node:crypto");
const { one, all, run, db, day, code, demo } = require("./db");
const { notify, remind, subscribe, publicKey } = require("./notifications");
const derive = require("node:util").promisify(crypto.scrypt);
const random = () => crypto.randomBytes(32).toString("hex");
const digest = (s) => crypto.createHash("sha256").update(s).digest("hex");
const files = {
  "/": "public/index.html",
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
  html: "text/html",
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
    if (!user) return { demo };
    const shop = user.role === "shop";
    const cards = all(
      `SELECT c.*,u.name,u.car,u.plate,s.name shopName,s.address,s.phone shopPhone FROM cards c JOIN users u ON u.id=c.customer JOIN users s ON s.id=c.shop WHERE c.${shop ? "shop" : "customer"}=? ORDER BY created DESC,id DESC`,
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
  let body = "";
  for await (const chunk of req) {
    body += chunk;
    check(body.length < 12000);
  }
  const b = JSON.parse(body);
  const str = (key, min = 1, max = 80) => {
    const v = b[key]?.trim();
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
        (process.env.SECURE_COOKIE === "1" ? "; Secure" : ""),
    );
    return {};
  }
  if (path === "/api/demo" && demo) return session(b.role === "shop" ? 1 : 2);
  if (path === "/api/login" || path === "/api/register") {
    const { role, phone, password } = b;
    check(
      ["customer", "shop"].includes(role) && /^09[0-9]{9}$/.test(phone),
      "شماره موبایل را با ۰۹ وارد کنید",
    );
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
    const salt = row?.hash?.split(":")[0] || random();
    const hash =
      salt + ":" + (await derive(password, salt, 64)).toString("hex");
    if (path === "/api/login") {
      check(
        row?.hash &&
          crypto.timingSafeEqual(Buffer.from(row.hash), Buffer.from(hash)),
        "شماره، نقش یا رمز عبور اشتباه است",
      );
      return session(row.id);
    }
    check(!row, "این شماره قبلاً ثبت شده است");
    const shop = role === "shop";
    const result = run(
      "INSERT INTO users(role,name,phone,hash,address,plate,car,code) VALUES(?,?,?,?,?,?,?,?)",
      role,
      str("name", 2),
      phone,
      hash,
      shop ? str("address", 4, 250) : null,
      shop ? null : str("plate", 5, 30),
      shop ? null : str("car", 2),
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
    run("UPDATE alerts SET seen=1 WHERE uid=?", user.id);
    return {};
  }
  if (path === "/api/push") {
    subscribe(user.id, b);
    return {};
  }
  check(user.role === "shop" && path === "/api/cards", "دسترسی ندارید", 403);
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
      items.every((i) => [0, 1, 2, 3, 4].includes(i)),
  );
  const now = Date.now();
  db.exec("BEGIN");
  try {
    run(
      "INSERT INTO cards(shop,customer,km,next,items,created,due) VALUES(?,?,?,?,?,?,?)",
      user.id,
      client.id,
      km,
      next,
      items.join(","),
      now,
      now + days * day,
    );
    run("UPDATE users SET code=? WHERE id=?", code(), client.id);
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  for (const id of [client.id, user.id])
    notify(id, "کارت سرویس " + client.car + " ثبت شد.");
  return {};
}
http
  .createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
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
remind();
setInterval(() => remind(), 60000);
