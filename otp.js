const { randomInt } = require("node:crypto");
const { demo } = require("./db");
const key = process.env.SMS_IR_KEY,
  templateId = Number(process.env.SMS_IR_TEMPLATE);
const enabled =
  !demo && Boolean(key && Number.isSafeInteger(templateId) && templateId > 0);
if (
  !demo &&
  !enabled &&
  (key || process.env.SMS_IR_TEMPLATE || process.env.NODE_ENV === "production")
)
  throw Error(
    "Configure SMS_IR_KEY and SMS_IR_TEMPLATE for phone verification",
  );
async function send(phone, code) {
  const res = await fetch("https://api.sms.ir/v1/send/verify", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": key },
    body: JSON.stringify({
      mobile: phone,
      templateId,
      parameters: [{ name: "CODE", value: code }],
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok || (await res.json()).status !== 1)
    throw Error("SMS delivery failed");
}
// Single server. Challenges expire on restart and are never sent back through the API.
function verification(sender = send) {
  const pending = new Map(),
    history = new Map();
  const id = ({ role, phone, purpose }) => [phone, role, purpose].join("/");
  const fail = (msg, status = 400) => {
    throw { msg, status };
  };
  async function issue(data, now = Date.now()) {
    const { phone } = data;
    for (const [k, v] of pending) if (v.until <= now) pending.delete(k);
    for (const [k, v] of history)
      if (v.at(-1) <= now - 3600000) history.delete(k);
    const times = (history.get(phone) || []).filter((t) => t > now - 3600000);
    if (times.length >= 5 || times.at(-1) > now - 60000 || history.size >= 500)
      fail("کمی بعد برای ارسال دوباره تلاش کنید.", 429);
    history.set(phone, [...times, now]);
    const code = String(randomInt(100000, 1000000));
    pending.delete(id(data));
    try {
      await sender(phone, code);
    } catch {
      fail("ارسال پیامک انجام نشد. دوباره تلاش کنید.", 503);
    }
    pending.set(id(data), { code, until: now + 180000, tries: 5 });
  }
  function consume(data, now = Date.now()) {
    const challenge = pending.get(id(data));
    if (!challenge || challenge.until <= now || challenge.tries <= 0)
      fail("کد منقضی شده است. کد جدید بگیرید.");
    challenge.tries--;
    if (data.otp !== challenge.code) fail("کد پیامک درست نیست.");
    pending.delete(id(data));
  }
  return { issue, consume };
}
module.exports = { enabled, verification, ...verification() };
