const $ = (s) => document.querySelector(s),
  root = $("#root"),
  modal = $("dialog");
let state = {},
  view = "home",
  role = "shop",
  signup = false,
  recovering = false,
  query = "",
  filter = "all";
const services = [
  "روغن موتور",
  "فیلتر روغن",
  "فیلتر هوا",
  "فیلتر کابین",
  "فیلتر سوخت",
];
const icon = (name) => '<i data-lucide="' + name + '"></i>';
const esc = (v) =>
  fa(v ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const fa = (v) =>
  String(v).replace(/[0-9٠-٩]/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[d.charCodeAt(0) & 15]);
const en = (v) => v.replace(/[۰-۹٠-٩]/g, (d) => d.charCodeAt(0) & 15);
const num = (v) => v.toLocaleString("fa-IR");
const date = (v, long = false) =>
  new Date(v).toLocaleDateString("fa-IR", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: long ? "long" : undefined,
  });
const shop = () => state.user.role === "shop";
const btn = (action, label, symbol = "", cls = "") => {
  const compact = cls.includes("square");
  return `<button type="button" class="${cls}" data-action="${action}" ${compact ? 'aria-label="' + label + '" title="' + label + '"' : ""}>${symbol ? icon(symbol) : ""}${compact ? "" : label}</button>`;
};
const brand = `<strong class="brand"><svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#172337" d="M25 1C20 9 6 19 6 29a18 18 0 1 0 36 0C42 21 32 10 25 1Z"/><path fill="white" d="M7 39Q13 23 32 18Q18 27 19 47L7 48Z"/><path fill="#ffb400" d="M32 22Q27 29 23 47C39 47 44 31 32 22Z"/></svg>روغن‌یار</strong>`;
const field = (label, key, opts = "") =>
  `<label>${label}<input required name="${key}" ${opts}></label>`;
const phone = field(
  "شماره موبایل",
  "phone",
  'inputmode="tel" placeholder="۰۹۱۲۱۲۳۴۵۶۷" maxlength="11"',
);
const submit = (label) =>
  '<p class="err" role="alert"></p><button class="primary">' +
  label +
  "</button>";
async function api(path, data) {
  let r, json;
  try {
    r = await fetch(
      "/api/" + path,
      data
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(data),
          }
        : {},
    );
    json = await r.json();
  } catch {
    throw Error(
      "ارتباط با سرور برقرار نشد. اینترنت را بررسی و دوباره تلاش کنید.",
    );
  }
  if (r.status === 401) {
    reset();
    state = await api("state");
    render();
  }
  if (!r.ok) throw Error(json.error);
  return json;
}
function show(title, html) {
  modal.innerHTML =
    "<header><h2>" +
    title +
    "</h2>" +
    btn("close", "بستن", "x", "square") +
    "</header>" +
    html;
  lucide.createIcons();
  modal.showModal();
  modal.scrollTop = 0;
}
async function load(initial = false) {
  state = await api("state");
  if (initial && state.demo && !state.user && !localStorage.loggedOut)
    return demo("shop");
  render();
}
async function device() {
  try {
    return await (
      await navigator.serviceWorker?.getRegistration()
    )?.pushManager?.getSubscription();
  } catch {
    return null;
  }
}
async function demo(role) {
  if (state.user) await disconnectPush();

  await api("demo", { role });
  localStorage.removeItem("loggedOut");
  reset();
  await load();
}
function reset() {
  modal.close();
  view = "home";
  filter = "all";
  query = "";
}
async function disconnectPush() {
  const sub = await device();
  if (sub) {
    await api("unsubscribe", { endpoint: sub.endpoint });
    await sub.unsubscribe().catch(() => {});
  }
}
function auth() {
  root.innerHTML = `<main class="auth">${brand}<section><h1>${recovering ? "بازیابی رمز" : signup ? "ساخت حساب" : "ورود به حساب"}</h1>
<div class="tabs">${["shop", "customer"].map((r, i) => btn("role:" + r, i ? "مشتری" : "تعویض روغنی", "", role === r ? "active" : "")).join("")}</div>
<form>${signup ? field(role === "shop" ? "نام تعویض روغنی" : "نام و نام خانوادگی", "name") + (role === "shop" ? field("آدرس", "address") : field("مدل خودرو", "car") + field("پلاک خودرو", "plate", 'placeholder="۱۲ ب ۳۴۵ ایران ۶۷"')) : ""}
${phone}${field(recovering ? "رمز جدید" : "رمز عبور", "password", 'type="password" minlength="8" maxlength="128" placeholder="حداقل ۸ کاراکتر"')}${state.sms && (signup || recovering) ? '<div id="verify">' + btn("otp", "دریافت کد پیامک", "", "request-code") + '<p role="status"></p>' + field("کد تأیید پیامک", "otp", 'inputmode="numeric" autocomplete="one-time-code" maxlength="6"') + "</div>" : ""}${submit(recovering ? "ذخیره رمز جدید" : signup ? "ثبت‌نام" : "ورود")}</form>
${state.sms && !signup ? btn("recover", recovering ? "بازگشت به ورود" : "رمز عبور را فراموش کردم") : ""}${recovering ? "" : btn("signup", signup ? "حساب دارم، ورود" : "حساب ندارم، ثبت‌نام")}${state.demo ? btn("demo:" + role, "ورود آزمایشی", "eye") : ""}</section></main>`;
  lucide.createIcons();
}
const status = (c) =>
  c.due <= Date.now()
    ? ["late", "سررسیده"]
    : c.due < Date.now() + 7 * 86400000
      ? ["near", "نزدیک موعد"]
      : ["ok", "زمان باقی‌ست"];
function render() {
  if (!state.user) return auth();
  const { user: u, cards, alerts } = state,
    s = shop(),
    latest = cards[0],
    home = view === "home";
  const nav = [
    ["home", "خانه", "house"],
    ["cards", "سوابق سرویس", "history"],
    ["alerts", "یادآوری‌ها", "calendar-days"],
  ];
  const header = nav
    .map(([key, title, i]) => btn(key, title, i, key === view ? "active" : ""))
    .join("");
  const intro = s
    ? `<p>${icon("calendar-days")}${date(Date.now(), true)}</p><h1>${esc(u.name)}</h1>${btn("new", "ثبت سرویس جدید", "plus", "primary")}`
    : `<p>${esc(u.car)} · ${esc(u.plate)}</p>${latest ? `<h1>تعویض بعدی در <span>${num(latest.next)} کیلومتر</span></h1><p>یادآوری در ${date(latest.due)}</p>` : "<h1>برای ثبت سرویس، کد را به تعویض روغنی بدهید.</h1>"}${btn("code", "نمایش کد مشتری", "key-round", "primary")}`;
  root.innerHTML = `<div class="top"><header>${brand}<nav>${header}</nav><div class="tools">
${u.sample ? btn("demo:" + (s ? "customer" : "shop"), s ? "نمای مشتری" : "نمای تعویض روغنی", "arrow-right-left", "switch") : ""}
${btn("bell", "اعلان‌ها", "bell", "square " + (alerts.some((a) => !a.seen) ? "dot" : ""))}${btn("profile", "حساب کاربری", "user-round", "square avatar")}</div></header></div>
<main>${home ? '<article class="' + (s ? "shop" : "client") + '">' + intro + "</article>" : ""}
<section><header><h2>${home ? "آخرین سرویس‌ها" : view === "alerts" ? "یادآوری‌ها" : "سوابق سرویس"}</h2>
${!home && s ? btn("new", "ثبت سرویس", "plus", "primary") : ""}
${s ? `<label class="search">${icon("search")}<input type="search" aria-label="جستجو" id="query" placeholder="جستجوی نام، پلاک یا خودرو" value="${esc(query)}"></label>` : ""}
${
  view === "alerts"
    ? `<select aria-label="زمان یادآوری" id="filter">${[
        ["all", "همه موعدها"],
        ["late", "موعد گذشته"],
        ["near", "تا ۷ روز آینده"],
        ["ok", "بیش از ۷ روز"],
      ]
        .map(
          ([k, t]) =>
            '<option value="' +
            k +
            '" ' +
            (filter === k ? "selected" : "") +
            ">" +
            t +
            "</option>",
        )
        .join("")}</select>`
    : ""
}</header>
<div id="list"></div>${home && cards.length > 5 ? btn("cards", "همه سرویس‌ها", "arrow-left", "more") : ""}</section>
${u.sample ? "<footer>نسخه آزمایشی · " + btn("logout", "ورود یا ثبت‌نام") + "</footer>" : ""}</main>`;
  list();
  if ($("#query"))
    $("#query").oninput = (e) => {
      query = e.target.value;
      list();
    };
  if ($("#filter"))
    $("#filter").onchange = (e) => {
      filter = e.target.value;
      list();
    };
}
function plate(value) {
  const match = en(value).match(
    /^(\d{2})\s*([آ-ی]+)\s*(\d{3})\s*(?:ایران)?\s*(\d{2})$/,
  );
  if (!match) return esc(value);
  const [, a, b, c, d] = match;
  return `<span class="plate" dir="ltr"><span>${fa(a)}</span><span>${b}</span><span>${fa(c)}</span><span><small>ایران</small>${fa(d)}</span></span>`;
}
function list() {
  const clean = (v) =>
    en(v)
      .replace(/\s|ایران/g, "")
      .toLowerCase();
  const alerts = view === "alerts";
  const rows = state.cards.filter((c) => {
    if (alerts && !c.current) return false;
    return (
      (filter === "all" || status(c)[0] === filter) &&
      clean(c.name + c.plate + c.car + c.shopName).includes(clean(query))
    );
  });
  if (alerts) rows.sort((a, b) => a.due - b.due);
  if (view === "home" && !query) rows.splice(5);
  $("#list").innerHTML = rows.length
    ? `<div class="row heading"><span>${shop() ? "نام مشتری" : "تعویض روغنی"}</span><span>خودرو</span><span>پلاک</span><span>${alerts ? "تاریخ یادآوری" : "تاریخ سرویس"}</span></div>` +
      rows
        .map((c) =>
          btn(
            "detail:" + c.id,
            `<span class="person">${esc(shop() ? c.name : c.shopName)}</span><span class="car">${esc(c.car)}</span><span class="number">${plate(c.plate)}</span><span class="when ${alerts ? status(c)[0] : ""}">${date(alerts ? c.due : c.created)}</span><span class="open">دیدن کارت ${icon("chevron-left")}</span>`,
            "",
            "row",
          ),
        )
        .join("")
    : '<p class="empty">' +
      (query || filter !== "all"
        ? "با این مشخصات کارتی پیدا نشد."
        : "هنوز کارتی ثبت نشده است.") +
      "</p>";
  lucide.createIcons();
}
function detail(c, saved = false) {
  show(
    saved ? "کارت سرویس ثبت شد" : "کارت سرویس",
    `<h3>${esc(c.car)} · ${esc(c.plate)}</h3>
${[
  ["مشتری", c.name],
  ["تاریخ سرویس", date(c.created)],
  ["کیلومتر هنگام سرویس", num(c.km)],
  ["تعویض بعدی", num(c.next) + " کیلومتر"],
  ["تاریخ یادآوری", date(c.due)],
  ["تعویض روغنی", c.shopName],
  ["تلفن", fa(c.shopPhone)],
  ["آدرس", c.address],
]
  .map(([k, v]) => '<p class="pair">' + k + "<b>" + esc(v) + "</b></p>")
  .join("")}
<h3>خدمات انجام‌شده</h3>${services.map((t, i) => '<p class="item">' + icon(c.items.split(",").includes(String(i)) ? "circle-check" : "minus") + t + "</p>").join("")}`,
  );
}
function newCard() {
  show(
    "ثبت سرویس جدید",
    `<form id="card">
${state.user.sample ? "<small>مشتری آزمایشی انتخاب شده است.</small>" : "<small>شماره و کد ۸ رقمی را از مشتری بگیرید. کد در صفحهٔ اصلی اوست.</small>"}
<div class="two">${phone}${field("کد مشتری", "code", 'inputmode="numeric" maxlength="8"')}</div>
<div class="two">${field("کیلومتر فعلی", "km", 'inputmode="numeric"')}${field("کیلومتر بعدی", "next", 'inputmode="numeric"')}</div>
${field("یادآوری بعد از چند روز؟", "days", 'inputmode="numeric" value="۹۰"')}
<b>چه مواردی عوض شد؟</b><div class="two">${services.map((t, i) => '<label class="item"><input type="checkbox" name="items" value="' + i + '" ' + (!i ? "checked disabled" : "") + ">" + t + "</label>").join("")}</div>${submit("ثبت کارت سرویس")}</form>`,
  );
  $("#card").dataset.request = crypto.randomUUID?.() || "";
  if (state.user.sample) {
    $("#card").elements.phone.value = "۰۹۰۰۰۰۰۰۰۰۱";
    $("#card").elements.code.value = fa(
      state.cards.find((c) => c.customer === 2)?.sampleCode || "",
    );
  }
}
document.onclick = async (e) => {
  const button = e.target.closest("[data-action]");
  if (!button) return;
  const [a, id] = button.dataset.action.split(":");
  try {
    if (a === "retry") return start();
    if (a === "recover") {
      recovering = !recovering;
      return auth();
    }
    if (a === "otp") {
      const msg = $("#verify p");
      button.disabled = true;
      try {
        await api("otp", {
          phone: en($("[name=phone]").value.trim()),
          role,
          purpose: recovering ? "reset" : "register",
        });
        msg.textContent =
          "کد تا ۳ دقیقه معتبر است. ارسال دوباره پس از یک دقیقه.";
        button.textContent = "ارسال دوباره";
        $("[name=otp]").focus();
      } catch (e) {
        msg.textContent = e.message;
      } finally {
        button.disabled = false;
      }
      return;
    }
    if (a === "close") return modal.close();
    if (a === "demo") return await demo(id);
    if (a === "role") {
      role = id;
      return auth();
    }
    if (a === "signup") {
      signup = !signup;
      return auth();
    }
    if (a === "detail") return detail(state.cards.find((c) => c.id == id));
    if (a === "new") {
      if (state.user.sample) await load();
      if (state.user && shop()) return newCard();
      return;
    }
    if (a === "code") {
      await load();
      if (!state.user || shop()) return;
      return show(
        "کد مشتری",
        "<h1>" +
          fa(state.user.code) +
          "</h1>این کد را همراه شماره موبایل فقط به تعویض روغنی مورد اعتماد خود بدهید. کد بعد از ثبت سرویس تغییر می‌کند.",
      );
    }
    if (a === "profile") {
      const u = state.user;
      return show(
        "حساب کاربری",
        "<h3>" +
          esc(u.name) +
          "</h3><p>" +
          fa(u.phone) +
          "</p><p>" +
          esc(u.address || u.plate) +
          "</p>" +
          btn(
            "logout",
            u.sample ? "خروج از نسخه آزمایشی و ورود" : "خروج از حساب",
            "log-out",
            "primary",
          ),
      );
    }
    if (a === "logout") {
      const sub = await device();
      await api("logout", { endpoint: sub?.endpoint });
      await sub?.unsubscribe().catch(() => {});
      signup = recovering = false;
      role = state.user.role;
      localStorage.loggedOut = "1";
      reset();
      return await load();
    }
    if (a === "bell") {
      const sub = await device();
      const active =
        sub && (await api("push-status", { endpoint: sub.endpoint })).active;
      await load();
      if (!state.user) return;
      show(
        "اعلان‌ها",
        btn(
          active ? "disable" : "push",
          active ? "قطع اعلان این دستگاه" : "فعال‌سازی اعلان این دستگاه",
          active ? "bell-off" : "bell-ring",
          "primary",
        ) +
          '<p id="result"></p>' +
          (state.alerts
            .map(
              (x) =>
                "<p>" +
                esc(x.msg) +
                "<small> · " +
                date(x.created) +
                "</small></p>",
            )
            .join("") || "اعلان جدیدی ندارید."),
      );
      await api("seen", { through: state.alerts[0]?.id || 0 });
      state.alerts.forEach((x) => (x.seen = 1));
      $(".dot")?.classList.remove("dot");
      return;
    }
    if (a === "disable") {
      await disconnectPush();
      show(
        "اعلان‌ها",
        "اعلان این دستگاه غیرفعال شد. پیام‌ها در برنامه باقی می‌مانند.",
      );
      return;
    }
    if (a === "push") {
      try {
        if ((await Notification.requestPermission()) !== "granted")
          throw Error();
        await navigator.serviceWorker.register("/sw.js");
        const reg = await navigator.serviceWorker.ready;
        const sub =
          (await reg.pushManager.getSubscription()) ||
          (await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: state.publicKey,
          }));
        await api("push", sub.toJSON());
        button.dataset.action = "disable";
        button.textContent = "قطع اعلان این دستگاه";
        if ($("#result"))
          $("#result").textContent = "اعلان این دستگاه فعال شد.";
      } catch {
        if ($("#result"))
          $("#result").textContent =
            "فعال نشد. مجوز اعلان و پشتیبانی مرورگر را بررسی کنید.";
      }
      return;
    }
    reset();
    view = a;
    await load();
    window.scrollTo(0, 0);
  } catch (e) {
    alert(e.message);
  }
};
// Normalize visible numbers only. Never change a password or a checkbox value.
document.addEventListener(
  "input",
  (event) => {
    const field = event.target;
    if (
      event.isComposing ||
      !field.matches('input:not([type]),input[type="search"]')
    )
      return;
    const value = fa(field.value);
    if (value === field.value) return;
    const { selectionStart, selectionEnd } = field;
    field.value = value;
    field.setSelectionRange(selectionStart, selectionEnd);
  },
  true,
);
document.onsubmit = async (e) => {
  e.preventDefault();
  const form = e.target,
    f = new FormData(form),
    data = Object.fromEntries(f);
  for (const k of ["phone", "otp", "code", "km", "next", "days"])
    if (data[k]) data[k] = en(data[k].trim());
  const card = form.id === "card";
  if (card) {
    for (const k of ["km", "next", "days"])
      data[k] = /^\d+$/.test(data[k]) ? Number(data[k]) : null;
    if (form.dataset.request) data.request = form.dataset.request;
    data.items = [0, ...f.getAll("items").map(Number)];
    const issue = !Number.isInteger(data.km)
      ? "کیلومتر فعلی را با عدد وارد کنید."
      : !data.next || data.next <= data.km
        ? "کیلومتر بعدی باید از کیلومتر فعلی بیشتر باشد."
        : !data.days || data.days > 365
          ? "تعداد روز را بین ۱ تا ۳۶۵ وارد کنید."
          : "";
    if (issue) {
      form.querySelector(".err").textContent = issue;
      return;
    }
  } else data.role = role;
  const submitButton = form.querySelector(".primary");
  if (submitButton.disabled) return;
  submitButton.disabled = true;
  const label = submitButton.textContent;
  submitButton.textContent = "لطفاً صبر کنید…";
  try {
    const saved = await api(
      card ? "cards" : recovering ? "reset" : signup ? "register" : "login",
      data,
    );
    signup = recovering = false;
    const updated = await api("state");
    reset();
    state = updated;
    render();
    const result = card && state.cards?.find((c) => c.id === saved.card);
    if (result) detail(result, true);
  } catch (e) {
    form.querySelector(".err").textContent = e.message;
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = label;
  }
};
function start() {
  load(true).catch((e) => {
    root.innerHTML =
      '<main class="auth"><section><p>' +
      esc(e.message) +
      "</p>" +
      btn("retry", "تلاش دوباره", "", "primary") +
      "</section></main>";
  });
}
if ("serviceWorker" in navigator)
  navigator.serviceWorker.register("/sw.js").catch(() => {});
start();
let checking = false;
async function refresh() {
  if (checking || !state.user || modal.open || document.hidden) return;
  checking = true;
  const previous = state;
  try {
    const updated = await api("state");
    if (
      state === previous &&
      !modal.open &&
      !$("#query")?.matches(":focus") &&
      JSON.stringify(updated) !== JSON.stringify(state)
    ) {
      if (updated.user?.id !== state.user.id) reset();
      state = updated;
      render();
    }
    $("#offline").hidden = true;
  } catch {
    $("#offline").hidden = false;
  } finally {
    checking = false;
  }
}
window.addEventListener("online", refresh);
window.addEventListener("offline", () => ($("#offline").hidden = false));
document.addEventListener("visibilitychange", refresh);
setInterval(refresh, 30000);
