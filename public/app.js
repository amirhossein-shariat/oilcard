const $ = (s) => document.querySelector(s),
  root = $("#root"),
  modal = $("dialog");
let state = {},
  view = "home",
  role = "shop",
  signup = false,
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
  String(v ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const fa = (v) => String(v).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[d]);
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
const btn = (action, label, symbol = "", cls = "") =>
  `<button type="button" class="${cls}" data-action="${action}">${symbol ? icon(symbol) : ""}${label}</button>`;
const brand =
  '<strong class="brand"><b>' + icon("droplet") + "</b>روغن‌یار</strong>";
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
  const r = await fetch(
    "/api/" + path,
    data
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      : {},
  );
  const json = await r.json();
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
}
async function load(initial = false) {
  state = await api("state");
  if (initial && state.demo && !state.user && !localStorage.loggedOut)
    return demo("shop");
  render();
}
async function demo(role) {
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
function auth() {
  root.innerHTML = `<main class="auth">${brand}<section><h1>${signup ? "ساخت حساب" : "ورود به حساب"}</h1>
<div class="tabs">${["shop", "customer"].map((r, i) => btn("role:" + r, i ? "مشتری" : "تعویض روغنی", "", role === r ? "active" : "")).join("")}</div>
<form>${signup ? field(role === "shop" ? "نام تعویض روغنی" : "نام و نام خانوادگی", "name") + (role === "shop" ? field("آدرس", "address") : field("مدل خودرو", "car") + field("پلاک خودرو", "plate", 'placeholder="۱۲ ب ۳۴۵ ایران ۶۷"')) : ""}
${phone}${field("رمز عبور", "password", 'type="password" minlength="8" placeholder="حداقل ۸ کاراکتر"')}${submit(signup ? "ثبت‌نام" : "ورود")}</form>
${btn("signup", signup ? "حساب دارم، ورود" : "حساب ندارم، ثبت‌نام")}${state.demo ? btn("demo:" + role, "ورود آزمایشی", "eye") : ""}</section></main>`;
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
    latest = cards[0];
  const active = cards.filter(
    (c, i) => cards.findIndex((r) => r.customer === c.customer) === i,
  );
  const metrics = [
    [
      "clipboard-check",
      "سرویس‌های امروز",
      cards.filter((c) => date(c.created) === date(Date.now())).length,
      "today",
    ],
    ["users", "کل مشتریان", active.length, "customers"],
    [
      "calendar-clock",
      "موعد تا ۷ روز آینده",
      active.filter((c) => status(c)[0] === "near").length,
      "near",
    ],
  ];
  root.innerHTML = `<div class="top"><header>${brand}<nav>${[
    ["home", "پیشخوان", "layout-dashboard"],
    ["cards", "کارت‌های سرویس", "layers"],
    ["alerts", "یادآوری‌ها", "calendar-clock"],
  ]
    .map(([key, title, i]) => btn(key, title, i, key === view ? "active" : ""))
    .join("")}</nav>
<div class="tools">${u.sample ? btn("demo:" + (s ? "customer" : "shop"), s ? "نمای مشتری" : "نمای تعمیرگاه", "arrow-right-left", "switch") : ""}
${btn("bell", "اعلان‌ها", "bell", "square " + (alerts.some((a) => !a.seen) ? "dot" : ""))}${btn("profile", "حساب کاربری", s ? "store" : "user", "square avatar")}</div></header></div>
<main>${
    view === "home"
      ? `<article><div>${icon("calendar-days")} ${date(Date.now(), true)}</div><h1>${esc(s ? u.name : u.car)}</h1>
${s ? btn("new", "ثبت سرویس جدید", "plus", "yellow") : `<p>${esc(fa(u.plate))}</p>${btn("code", "کد اتصال  " + fa(u.code), "key-round", "yellow")}`}</article>
${s ? `<div class="metrics">${metrics.map(([i, label, value, key]) => btn(key, `<span>${label}<b>${num(value)}</b></span>${icon("chevron-left")}`, i)).join("")}</div>` : latest ? `<section class="next"><h2>تعویض بعدی در ${num(latest.next)} کیلومتر</h2>تاریخ یادآوری  ·  ${date(latest.due)}</section>` : ""}`
      : ""
  }
<section><header><h2>${view === "home" ? "آخرین سرویس‌ها" : view === "alerts" ? "یادآوری‌ها" : { today: "سرویس‌های امروز", customers: "آخرین کارت هر مشتری", near: "موعد تا ۷ روز آینده" }[view] || "کارت‌های سرویس"}</h2>
${view === "home" ? btn("cards", "مشاهده همه", "arrow-left", "more") : s ? btn("new", "ثبت سرویس", "plus", "primary") : ""}</header>
${
  view !== "home"
    ? `<div class="search"><input id="query" placeholder="جستجوی نام، پلاک یا خودرو" value="${esc(query)}"><select id="filter">${[
        ["all", "همه موعدها"],
        ["late", "سررسیده"],
        ["near", "نزدیک موعد"],
        ["ok", "زمان باقی‌ست"],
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
        .join("")}</select></div>`
    : ""
}
<div id="list"></div></section>
${u.sample ? "<footer>نسخه آزمایشی · " + btn("logout", "ورود یا ثبت‌نام") + "</footer>" : ""}</main>`;
  list();
  if ($("#query")) {
    $("#query").oninput = (e) => {
      query = e.target.value;
      list();
    };
    $("#filter").onchange = (e) => {
      filter = e.target.value;
      list();
    };
  }
}
function list() {
  const clean = (v) => en(v).replace(/\s/g, "").toLowerCase();
  const rows = state.cards.filter((c, i, all) => {
    const current = all.findIndex((r) => r.customer === c.customer) === i;
    if (["alerts", "customers", "near"].includes(view) && !current)
      return false;
    if (
      (view === "today" && date(c.created) !== date(Date.now())) ||
      (view === "near" && status(c)[0] !== "near")
    )
      return false;
    return (
      (filter === "all" || status(c)[0] === filter) &&
      clean(c.name + c.plate + c.car + c.shopName).includes(clean(query))
    );
  });
  if (view === "alerts") rows.sort((a, b) => a.due - b.due);
  if (view === "home") rows.splice(5);
  $("#list").innerHTML = rows.length
    ? `<div class="row heading"><span>${shop() ? "مشتری" : "تعویض روغنی"}</span><span>خودرو</span><span>تاریخ سرویس</span><span>کیلومتر بعدی</span><span>موعد یادآوری</span></div>` +
      rows
        .map((c, i) =>
          btn(
            "detail:" + c.id,
            `<span class="person"><b class="color${i % 4}">${esc((shop() ? c.name : c.shopName)[0])}</b>${esc(shop() ? c.name : c.shopName)}</span><span>${esc(fa(c.car))}<small>${esc(fa(c.plate))}</small></span><span>${date(c.created)}</span><span>${num(c.next)} <small>km</small></span><span><em class="${status(c)[0]}">${view === "alerts" ? date(c.due) : status(c)[1]}</em></span>${icon("chevron-left")}`,
            "",
            "row",
          ),
        )
        .join("")
    : '<p class="empty">کارتی برای نمایش وجود ندارد.</p>';
  lucide.createIcons();
}
function detail(c) {
  show(
    "کارت سرویس",
    `<h3>${esc(fa(c.car))} · ${esc(fa(c.plate))}</h3>
${[
  ["مشتری", c.name],
  ["تاریخ سرویس", date(c.created)],
  ["کیلومتر فعلی", num(c.km)],
  ["تعویض بعدی", num(c.next)],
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
${state.user.sample ? "<small>اطلاعات مشتری آزمایشی از قبل وارد شده است.</small>" : ""}
<div class="two">${phone}${field("کد اتصال مشتری", "code", 'inputmode="numeric" maxlength="8"')}</div>
<div class="two">${field("کیلومتر فعلی", "km", 'inputmode="numeric"')}${field("کیلومتر تعویض بعدی", "next", 'inputmode="numeric"')}</div>
${field("یادآوری بعد از چند روز؟", "days", 'inputmode="numeric" value="90"')}
<b>خدمات انجام‌شده</b><div class="two">${services.map((t, i) => '<label class="item"><input type="checkbox" name="items" value="' + i + '" ' + (!i ? "checked disabled" : "") + ">" + t + "</label>").join("")}</div>${submit("ثبت کارت و تنظیم یادآوری")}</form>`,
  );
  if (state.user.sample) {
    $("#card").elements.phone.value = "09000000001";
    $("#card").elements.code.value =
      state.cards.find((c) => c.customer === 2)?.sampleCode || "";
  }
}
document.onclick = async (e) => {
  const button = e.target.closest("[data-action]");
  if (!button) return;
  const [a, id] = button.dataset.action.split(":");
  try {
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
    if (a === "new") return newCard();
    if (a === "code")
      return show(
        "کد اتصال مشتری",
        "<h1>" +
          fa(state.user.code) +
          "</h1>این کد را همراه شماره موبایل فقط به تعویض روغنی مورد اعتماد خود بدهید. کد بعد از ثبت سرویس تغییر می‌کند.",
      );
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
      const sub = await navigator.serviceWorker
        ?.getRegistration()
        ?.then((r) => r?.pushManager?.getSubscription());
      await api("logout", { endpoint: sub?.endpoint });
      localStorage.loggedOut = "1";
      reset();
      return await load();
    }
    if (a === "bell") {
      show(
        "اعلان‌ها",
        btn("push", "فعال‌سازی اعلان مرورگر", "bell-ring", "primary") +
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
      await api("seen", {});
      $(".dot")?.classList.remove("dot");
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
        $("#result").textContent = "اعلان مرورگر فعال شد.";
      } catch {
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
document.onsubmit = async (e) => {
  e.preventDefault();
  const form = e.target,
    f = new FormData(form),
    data = Object.fromEntries(f);
  for (const k of ["phone", "code", "km", "next", "days"])
    if (data[k]) data[k] = en(data[k].trim());
  const card = form.id === "card";
  if (card) {
    for (const k of ["km", "next", "days"])
      data[k] = /^\d+$/.test(data[k]) ? Number(data[k]) : null;
    data.items = [0, ...f.getAll("items").map(Number)];
  } else data.role = role;
  form.querySelector("button").disabled = true;
  try {
    await api(card ? "cards" : signup ? "register" : "login", data);
    reset();
    await load();
    if (card) detail(state.cards[0]);
  } catch (e) {
    form.querySelector(".err").textContent = e.message;
  } finally {
    form.querySelector("button").disabled = false;
  }
};
load(true).catch((e) => (root.textContent = e.message));
setInterval(async () => {
  if (state.user && !modal.open && !document.hidden) {
    const updated = await api("state");
    if (
      JSON.stringify(updated) !== JSON.stringify(state) &&
      !$("#query")?.matches(":focus")
    ) {
      state = updated;
      render();
    }
  }
}, 30000);
