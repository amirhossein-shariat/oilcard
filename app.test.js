const test = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { setTimeout: wait } = require("node:timers/promises");
process.env.DB_FILE = ":memory:";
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
  await shop("cards", card);
  await shop("cards", card, 400);
  const data = await customer("state");
  assert.equal(data.cards[0].due - data.cards[0].created, 60 * day);
  assert.equal(data.cards[0].items, "0,1,3");
  assert.equal(data.alerts.length, 1);
  assert.equal((await other("state")).cards.length, 0);
  await customer("logout", {});
  assert.equal((await customer("state")).user, undefined);
  await customer("login", person);
  assert.equal((await customer("state")).cards.length, 1);
});
