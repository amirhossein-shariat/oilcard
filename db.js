const { DatabaseSync } = require("node:sqlite");
const { mkdirSync } = require("node:fs");
const { randomInt } = require("node:crypto");
const demo = process.argv.includes("--demo");
mkdirSync("data", { recursive: true });
const db = new DatabaseSync(
  process.env.DB_FILE || (demo ? "data/demo.sqlite" : "data/app.sqlite"),
);
db.exec(`PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,role TEXT,name TEXT,phone TEXT,hash TEXT,address TEXT,plate TEXT,car TEXT,code TEXT UNIQUE, sample INTEGER DEFAULT 0, UNIQUE(phone,role));
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,uid INTEGER REFERENCES users, expires INTEGER);
CREATE TABLE IF NOT EXISTS cards(id INTEGER PRIMARY KEY,shop INTEGER REFERENCES users,customer INTEGER REFERENCES users,km INTEGER,next INTEGER,items TEXT,created INTEGER,due INTEGER,reminded INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS alerts(id INTEGER PRIMARY KEY,uid INTEGER REFERENCES users,msg TEXT,created INTEGER,seen INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS devices(endpoint TEXT PRIMARY KEY,uid INTEGER REFERENCES users,sub TEXT);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT);`);
const one = (sql, ...args) => db.prepare(sql).get(...args);
const all = (sql, ...args) => db.prepare(sql).all(...args);
const run = (sql, ...args) => db.prepare(sql).run(...args);
function code() {
  let value;
  do {
    value = String(randomInt(10000000, 100000000));
  } while (one("SELECT 1 FROM users WHERE code=?", value));
  return value;
}
const day = 86400000;
if (demo && !one("SELECT id FROM users LIMIT 1")) {
  db.exec("BEGIN");
  run(
    "INSERT INTO users(role,name,phone,address,sample) VALUES('shop',?,?,?,1)",
    "تعویض روغن پارس",
    "09000000000",
    "تهران، خیابان آزادی، پلاک ۲۴",
  );
  const rows = [
    ["امیر رضایی", "پژو ۲۰۶", "۱۲ ب ۳۴۵ ایران ۶۷", 82400, 0, 90],
    ["سارا کریمی", "تارا", "۴۵ ج ۲۱۸ ایران ۱۱", 36100, 0, 60],
    ["مهدی محمدی", "سمند LX", "۳۲ د ۵۹۱ ایران ۲۲", 112000, 1, 90],
    ["نیما مرادی", "دنا پلاس", "۲۱ س ۷۸۲ ایران ۴۴", 54000, 29, 30],
    ["نسیم احمدی", "پژو ۲۰۷", "۶۳ ن ۹۴۱ ایران ۸۸", 68700, 62, 60],
    ["علی حسینی", "تیبا", "۷۵ م ۴۲۳ ایران ۳۳", 92700, 15, 60],
  ];
  for (let [i, [name, car, plate, km, ago, interval]] of rows.entries()) {
    run(
      "INSERT INTO users(role,name,phone,car,plate,code,sample) VALUES('customer',?,?,?,?,?,1)",
      name,
      "0900000000" + (i + 1),
      car,
      plate,
      "1234567" + (8 - i),
    );
    const time = Date.now() - ago * day - i * 60000;
    run(
      "INSERT INTO cards(shop,customer,km,next,items,created,due) VALUES(1,?,?,?,?,?,?)",
      i + 2,
      km,
      km + 5000,
      i % 2 ? "0,1" : "0,1,2",
      time,
      time + interval * day,
    );
  }
  for (const uid of [1, 2])
    run(
      "INSERT INTO alerts(uid,msg,created) VALUES(?,?,?)",
      uid,
      "کارت سرویس پژو ۲۰۶ ثبت شد.",
      Date.now(),
    );
  db.exec("COMMIT");
}
module.exports = { one, all, run, db, code, day, demo };

// Additive migrations preserve existing accounts, cards and subscriptions.
db.exec(`
PRAGMA busy_timeout=5000;
CREATE INDEX IF NOT EXISTS by_customer ON cards(customer,id);
CREATE INDEX IF NOT EXISTS by_shop ON cards(shop,created);
CREATE INDEX IF NOT EXISTS by_due ON cards(due) WHERE reminded=0;
CREATE INDEX IF NOT EXISTS by_owner ON alerts(uid,id);
CREATE TABLE IF NOT EXISTS receipts(
 shop INTEGER REFERENCES users, request TEXT, card INTEGER REFERENCES cards,
 PRIMARY KEY(shop, request)
);
CREATE TABLE IF NOT EXISTS deliveries(
 alert INTEGER REFERENCES alerts, endpoint TEXT REFERENCES devices ON DELETE CASCADE,
 card INTEGER REFERENCES cards, retry INTEGER DEFAULT 0, after INTEGER,
 PRIMARY KEY(alert,endpoint)
);
CREATE INDEX IF NOT EXISTS ready ON deliveries(after);
`);
function transaction(fn) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
module.exports.transaction = transaction;
