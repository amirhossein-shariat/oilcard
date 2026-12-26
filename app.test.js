const test = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { setTimeout: wait } = require("node:timers/promises");
process.env.DB_FILE = ":memory:";
delete process.env.SMS_IR_KEY;
delete process.env.SMS_IR_TEMPLATE;
process.env.NODE_ENV = "test";
const { run, all, day } = require("./db");
const { remind } = require("./notifications");

test("Only the newest card triggers one alert per role, including after downtime", () => {
  run("INSERT INTO users(role) VALUES('shop'),('customer')");
  run(
    "INSERT INTO cards(shop,customer,due,next) VALUES(1,2,100,5000),(1,2,200,10000)",
  );
  remind(150);
  assert.equal(all("SELECT * FROM alerts").length, 0);
  remind(210);
  remind(300);
  assert.deepEqual(
    all("SELECT uid FROM alerts ORDER BY uid").map((a) => a.uid),
    [1, 2],
  );
});

test("Two accounts, isolation, card validation, pairing and logout", async (t) => {
  const child = spawn(process.execPath, ["server.js"], {
    env: { ...process.env, PORT: "34378" },
    stdio: "inherit",
  });
  t.after(() => child.kill());
  function browser() {
    let cookie = "";
    return async (path, body, status = 200) => {
      const response = await fetch("http://127.0.0.1:34378/api/" + path, {
        method: body ? "POST" : "GET",
        headers: { cookie, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      cookie = response.headers.get("set-cookie")?.split(";")[0] ?? cookie;
      const result = await response.json();
      assert.equal(response.status, status, JSON.stringify(result));
      return result;
    };
  }
  const customer = browser(),
    shop = browser(),
    other = browser();
  for (let i = 0; i < 50; i++) {
    try {
      await customer("state");
      break;
    } catch {
      await wait(50);
    }
  }
  assert.equal(child.exitCode, null);
  await customer("demo", { role: "shop" }, 401);
  const person = {
    role: "customer",
    name: "کاربر",
    phone: "09000000010",
    car: "پژو",
    plate: "۱۲ الف ۴۵۶",
    password: "test-password",
  };
  await customer("register", person);
  await shop("register", { ...person, role: "shop", address: "آدرس تست" });
  await other("register", { ...person, phone: "09000000011" });
  const { user } = await customer("state");
  const card = {
    phone: person.phone,
    code: user.code,
    items: [0, 1, 3],
    km: 15000,
    next: 20000,
    days: 60,
  };
  await customer("cards", card, 403);
  await shop("cards", { ...card, next: 10000 }, 400);
  const request = crypto.randomUUID();
  const receipt = await shop("cards", { ...card, request });
  assert.deepEqual(await shop("cards", { ...card, request }), receipt);
  await shop("cards", { ...card, request, next: 26000 }, 409);
  assert.equal((await shop("state")).cards.length, 1);
  await shop("cards", card, 400);
  const data = await customer("state");
  assert.equal(data.cards[0].due - data.cards[0].created, 60 * day);
  assert.equal(data.cards[0].items, "0,1,3");
  assert.equal(data.alerts.length, 1);
  assert.equal((await other("state")).cards.length, 0);
  await customer("seen", { through: data.alerts[0].id });
  assert.equal((await customer("state")).alerts[0].seen, 1);
  await customer("reset", person, 400);
  await customer("logout", {});
  assert.equal((await customer("state")).user, undefined);
  await customer("login", person);
  assert.equal((await customer("state")).cards.length, 1);
  const second = browser();
  await second("register", {
    ...person,
    role: "shop",
    phone: "09000000019",
    address: "آدرس دوم",
  });
  assert.equal((await second("state")).cards.length, 0);
  await second("cards", {
    ...card,
    code: data.user.code,
    km: 20000,
    next: 25000,
  });
  const first = (await shop("state")).cards;
  assert.equal(first.length, 1);
  assert.equal(first[0].current, 0);
  assert.equal((await second("state")).cards[0].current, 1);
  assert.equal((await customer("state")).cards.length, 2);
});

test("OTP is scoped to phone, role and purpose, rate limited and single use", async () => {
  const { verification } = require("./otp");
  let otp;
  const sms = verification(async (_, value) => (otp = value));
  const user = { role: "customer", purpose: "register", phone: "09000000077" };
  await sms.issue(user, 0);
  await assert.rejects(sms.issue(user, 1), (e) => e.status === 429);
  for (const change of [
    { role: "shop" },
    { purpose: "reset" },
    { phone: "09000000088" },
    { otp: "000000" },
  ]) {
    assert.throws(() => sms.consume({ ...user, otp, ...change }, 2));
  }
  sms.consume({ ...user, otp }, 3);
  assert.throws(() => sms.consume({ ...user, otp }, 4));
  await sms.issue(user, 61000);
  assert.throws(() => sms.consume({ ...user, otp }, 241001));
});
test("Push retries a temporary failure and removes expired subscriptions", async () => {
  const { subscribe, notify, deliver } = require("./notifications");
  const crypto = require("node:crypto");
  const key = crypto.createECDH("prime256v1");
  const sub = {
    endpoint: "https://fcm.googleapis.com/fcm/send/test-only",
    keys: {
      auth: crypto.randomBytes(16).toString("base64url"),
      p256dh: key.generateKeys().toString("base64url"),
    },
  };
  const uid = run("INSERT INTO users(role) VALUES('shop')").lastInsertRowid;
  subscribe(uid, sub);
  notify(uid, "تست");
  const now = Date.now();
  await deliver(now, async () => {
    throw { statusCode: 503 };
  });
  assert.equal(all("SELECT retry FROM deliveries")[0].retry, 1);
  let sent = 0;
  await deliver(now + 59999, async () => sent++);
  assert.equal(sent, 0);
  await deliver(now + 60000, async () => sent++);
  assert.equal(sent, 1);
  notify(uid, "تست دوم");
  await deliver(now + 61000, async () => {
    throw { statusCode: 410 };
  });
  assert.equal(all("SELECT * FROM devices").length, 0);
  assert.equal(all("SELECT * FROM deliveries").length, 0);
});
