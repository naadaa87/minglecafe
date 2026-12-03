/* ============================================================
   MINGLE 공통 스크립트
   바꿀 값은 아래 SITE 한 곳에만 있습니다.
   ============================================================ */

const SITE = {
  name: "밍글",
  storeName: "밍글 무인카페 건대화양점",
  address: "서울특별시 광진구 화양동 10-1",
  addressRoad: "서울 광진구 능동로13길 39",
  supportEmail: "spaceblank0100@gmail.com",
  partnershipEmail: "spaceblank0100@gmail.com",
  instagram: "",    // 예: https://instagram.com/mingle_cafe
  kakaoChannel: "http://pf.kakao.com/_AxgYMn/friend",
  naverPlace: "",
  naverBlog: "",
};

/* 관리자 > 사이트 정보에서 저장한 값이 있으면 그걸 씁니다. (서버가 window.MINGLE_SITE로 넣어 줍니다) */
try {
  const o = window.MINGLE_SITE || {};
  for (const k of Object.keys(SITE)) if (typeof o[k] === "string" && o[k]) SITE[k] = o[k];
} catch {}

/* 예전 버전의 새벽(네이비) 화면 설정이 브라우저에 남아 있으면 지웁니다. */
try {
  localStorage.removeItem("mg-theme");
  document.documentElement.removeAttribute("data-theme");
} catch {}

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

const api = async (url, opts = {}) => {
  const res = await fetch(url, {
    credentials: "same-origin",
    headers: opts.body ? { "Content-Type": "application/json" } : {},
    ...opts,
  });
  let data = {};
  try { data = await res.json(); } catch {}
  return { ok: res.ok, status: res.status, data };
};

const timeAgo = (ts) => {
  const d = Math.floor((Date.now() - ts) / 1000);
  if (d < 60) return "방금 전";
  if (d < 3600) return Math.floor(d / 60) + "분 전";
  if (d < 86400) return Math.floor(d / 3600) + "시간 전";
  return new Date(ts).toLocaleDateString("ko-KR", { month: "long", day: "numeric" });
};

const fmtWhen = (ts) => {
  if (!ts) return "날짜 조율 중";
  const d = new Date(ts);
  return d.toLocaleDateString("ko-KR", { month: "long", day: "numeric", weekday: "short" }) +
         " " + d.toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" });
};

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;   // textContent — HTML 삽입 차단
  return n;
};

/* ---------- 모바일 메뉴 ---------- */
(function () {
  const btn = $(".menu-btn"), sheet = $(".sheet");
  if (!btn || !sheet) return;
  const close = () => { sheet.classList.remove("open"); btn.setAttribute("aria-expanded", "false"); };
  btn.addEventListener("click", () => {
    sheet.classList.add("open");
    btn.setAttribute("aria-expanded", "true");
    sheet.querySelector("a, button").focus();
  });
  $(".sheet__bg", sheet).addEventListener("click", close);
  $(".sheet__close", sheet).addEventListener("click", close);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
})();

/* ---------- 연락처·SNS 자동 채움 ---------- */
$$("[data-site]").forEach((n) => {
  const key = n.getAttribute("data-site");
  if (!SITE[key]) return;
  if (n.tagName === "A" && key.toLowerCase().includes("mail")) {
    n.href = "mailto:" + SITE[key];
    n.textContent = SITE[key];
  } else n.textContent = SITE[key];
});
$$("[data-sns]").forEach((n) => {
  const key = n.getAttribute("data-sns");
  if (SITE[key]) { n.href = SITE[key]; n.target = "_blank"; n.rel = "noopener"; }
  else { n.removeAttribute("href"); n.textContent += " (준비 중)"; n.classList.add("small"); }
});

/* ---------- 글 목차: 넓은 화면에서는 펼쳐 둡니다 ---------- */
try {
  if (window.matchMedia("(min-width: 1040px)").matches)
    $$("details[data-open-desktop]").forEach((d) => { d.open = true; });
} catch {}

/* ---------- 상단 공지 배너 닫기 (같은 공지는 이 브라우저에서 다시 안 보입니다) ---------- */
$$("[data-topbar]").forEach((bar) => {
  const key = "mg-topbar-" + bar.getAttribute("data-topbar");
  try { if (sessionStorage.getItem(key)) bar.hidden = true; } catch {}
  const x = $(".topbar__x", bar);
  if (x) x.addEventListener("click", () => {
    bar.hidden = true;
    try { sessionStorage.setItem(key, "1"); } catch {}
  });
});

/* ============================================================
   회원 상태 — 로그인 여부에 따라 화면을 바꿉니다.
   [data-auth-only] 로그인했을 때만 / [data-guest-only] 안 했을 때만
   ============================================================ */
let ME = null;
const authReady = (async () => {
  const { data } = await api("/api/auth/me");
  ME = data.user || null;
  paintAuth();
  return ME;
})();

function paintAuth() {
  $$("[data-auth-only]").forEach((n) => { n.hidden = !ME; });
  $$("[data-guest-only]").forEach((n) => { n.hidden = !!ME; });
  $$("[data-auth-link]").forEach((n) => {
    if (ME) {
      n.href = "/account/me";
      n.textContent = "";
      n.classList.add("me-link");
      n.append(avatarEl(ME, "av--xs"), el("span", "me-link__n", ME.nickname));
      n.title = `Lv.${ME.lv} ${ME.gradeName} · ${ME.points.toLocaleString("ko-KR")}점`;
    } else { n.href = "/account/login"; n.textContent = "로그인"; }
  });
  $$("[data-me-nick]").forEach((n) => { n.textContent = ME ? ME.nickname : ""; });

  /* 알림 종 */
  const cta = $(".header-cta");
  if (ME && cta && !$(".bell", cta)) {
    const bell = el("a", "icon-btn bell");
    bell.href = "/account/me#alerts";
    bell.setAttribute("aria-label", ME.unread ? `새 알림 ${ME.unread}개` : "알림");
    bell.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>';
    if (ME.unread) bell.append(el("span", "bell__n", ME.unread > 99 ? "99+" : String(ME.unread)));
    cta.insertBefore(bell, cta.firstChild);
  }
  const sheetNav = $(".sheet__panel nav");
  if (ME && sheetNav && !$("[data-sheet-me]", sheetNav)) {
    const a = el("a", null, `마이 밍글 · Lv.${ME.lv} ${ME.gradeName}${ME.unread ? ` · 알림 ${ME.unread}` : ""}`);
    a.href = "/account/me";
    a.setAttribute("data-sheet-me", "");
    sheetNav.insertBefore(a, sheetNav.firstChild);
  }
}

/* ============================================================
   화면 조각 — 아바타 · 등급 · 작성자 · 점수 알림
   ============================================================ */
function avatarEl(u, extra) {
  const s = el("span", "av" + (extra ? " " + extra : "") + (u && u.staff ? " av--staff" : ""));
  s.setAttribute("aria-hidden", "true");
  s.textContent = (u && (u.avatar || (u.staff ? "🧁" : ""))) || ((u && (u.nick || u.nickname)) || "?").slice(0, 1);
  if (u && u.color) s.style.background = u.color;
  return s;
}
function gradeChip(lv, name) {
  const c = el("span", "gchip", `Lv.${lv} ${name}`);
  c.dataset.lv = String(lv);
  return c;
}
/** 작성자 표시: 아바타 + 닉네임(프로필 링크) + 등급 + 대표 뱃지 */
function whoEl(a, opts = {}) {
  const w = el("span", "who" + (opts.small ? " who--sm" : ""));
  if (!a) { w.append(el("b", null, "알 수 없음")); return w; }
  w.append(avatarEl(a));
  const t = el("span", "who__t");
  if (a.staff) { t.append(el("b", null, a.nick), el("span", "gchip gchip--staff", "운영팀")); }
  else if (a.id) {
    const n = el("a", "who__n", a.nick);
    n.href = "/profile?id=" + encodeURIComponent(a.id);
    t.append(n);
    if (a.lv) t.append(gradeChip(a.lv, a.grade));
    if (a.badge) { const bd = el("span", "who__b", a.badge.glyph); bd.title = a.badge.name; t.append(bd); }
  } else t.append(el("b", null, a.nick));
  w.append(t);
  return w;
}

/** +점수 · 새 뱃지 · 등급 올라감 알림 (화면 아래 잠깐 떴다 사라져요) */
function celebrate(r) {
  if (!r) return;
  const bits = [];
  const g = r.gained;
  if (g && g.amount) bits.push({ big: (g.amount > 0 ? "+" : "") + g.amount + "점", sub: r.label || "밍글 점수" });
  (r.gains || []).forEach((x) => bits.push({ big: "+" + x.amount + "점", sub: x.label }));
  (r.badges || []).forEach((b) => bits.push({ big: b.glyph, sub: "새 뱃지 · " + b.name, badge: true }));
  const up = r.gradeUp || (g && g.gradeUp);
  if (up) bits.push({ big: "🎉", sub: `${up.name} 등급이 됐어요`, badge: true });
  if (!bits.length) return;
  let box = $(".mg-pop");
  if (!box) { box = el("div", "mg-pop"); box.setAttribute("role", "status"); box.setAttribute("aria-live", "polite"); document.body.append(box); }
  bits.forEach((b, i) => setTimeout(() => {
    const it = el("div", "mg-pop__it" + (b.badge ? " mg-pop__it--badge" : ""));
    it.append(el("b", null, b.big), el("span", null, b.sub));
    box.append(it);
    setTimeout(() => it.classList.add("out"), 2600);
    setTimeout(() => it.remove(), 3100);
  }, i * 450));
}
/* 다른 페이지로 넘어가면서 보여 줄 축하 (글쓰기 → 글 화면 같은 경우) */
try {
  const later = sessionStorage.getItem("mg-celebrate");
  if (later) { sessionStorage.removeItem("mg-celebrate"); setTimeout(() => celebrate(JSON.parse(later)), 500); }
} catch {}
const celebrateLater = (r) => { try { sessionStorage.setItem("mg-celebrate", JSON.stringify(r)); } catch {} };

/* ============================================================
   매장 상태 카드 — 사람이 /admin 에서 직접 갱신합니다.
   ============================================================ */
(async function () {
  const card = $("[data-status-card]");
  if (!card) return;
  const { data } = await api("/api/status");
  const label = { free: "지금 자리 넉넉해요", normal: "적당히 앉아 계세요", busy: "지금은 좀 붐벼요", unknown: "24시간 열려 있어요" };
  card.setAttribute("data-level", data.level || "unknown");
  $("[data-status-title]", card).textContent = label[data.level] || label.unknown;

  const bits = [];
  if (data.updatedAt) bits.push(timeAgo(data.updatedAt) + " 확인");
  else bits.push("무인 운영 · 언제든 이용 가능");
  if (data.note) bits.push(data.note);
  if (data.devices && data.devices.length) bits.push("점검 중: " + data.devices.join(", "));
  $("[data-status-sub]", card).textContent = bits.join(" · ");
})();

/* ============================================================
   오늘의 메뉴
   ============================================================ */
(async function () {
  const root = $("[data-menu]");
  if (!root) return;

  /* 관리자가 고친 메뉴가 있으면 그걸, 없으면 menu-data.js 기본값을 씁니다. */
  const [st, mc] = await Promise.all([api("/api/status"), api("/api/content/menu")]);
  const MENU = (mc.ok && mc.data && mc.data.menu) || window.MINGLE_MENU;
  if (!MENU) return;
  let soldout = [];
  if (st.data && Array.isArray(st.data.soldout)) soldout = st.data.soldout;

  const wrap = el("div");
  for (const g of MENU.groups) {
    const visible = (g.items || []).filter((it) => !it.hidden);
    if (!visible.length) continue;
    const head = el("div", "row-between");
    head.style.margin = "34px 0 14px";
    const h = el("h2", null, g.ko);
    h.style.margin = "0";
    head.append(h);
    if (g.desc) { const d = el("p", "small", g.desc); d.style.margin = "0"; head.append(d); }
    wrap.append(head);

    const grid = el("div", "menu-grid");
    for (const it of visible) {
      const sold = soldout.includes(it.id);
      const card = el("article", "mcard");
      card.setAttribute("data-sold", sold ? "1" : "0");

      if (it.img) {
        const box = el("div", "mcard__img");
        const img = el("img");
        img.src = "/img/p/" + it.img + ".webp";
        img.alt = it.ko;
        img.loading = "lazy";
        box.append(img);
        if (it.new && !sold) box.append(el("span", "mcard__flag mcard__flag--new", "NEW"));
        if (sold) box.append(el("span", "mcard__flag mcard__flag--sold", "오늘 품절"));
        card.append(box);
      }

      const b = el("div", "mcard__b");
      b.append(el("h3", null, it.ko));
      b.append(el("span", "en", it.en || ""));
      if (it.desc) { const d = el("p", "small", it.desc); d.style.margin = "0 0 6px"; b.append(d); }
      if (it.new && !sold && !it.img) { b.append(el("span", "badge", "NEW")); b.append(document.createTextNode(" ")); }
      if (sold && !it.img) b.append(el("span", "badge badge--soon", "오늘 품절"));
      const price = it.price
        ? el("span", "mcard__price", it.price.toLocaleString("ko-KR") + "원")
        : el("span", "mcard__price na", "매장 가격표");
      b.append(price);
      card.append(b);
      grid.append(card);
    }
    wrap.append(grid);
  }
  root.innerHTML = "";
  root.append(wrap);

  const note = $("[data-menu-note]");
  if (note && MENU.note) note.textContent = MENU.note;
})();

/* ============================================================
   밍글 소식 (홈) — 관리자 > 소식에서 게시한 글
   ============================================================ */
(async function () {
  const box = $("[data-news-list]");
  if (!box) return;
  const section = box.closest("[data-news-section]");
  const { ok, data } = await api("/api/content/news?limit=" + (box.getAttribute("data-limit") || 3));
  const items = ok ? data.items || [] : [];
  if (!items.length) { if (section) section.hidden = true; return; }
  box.innerHTML = "";
  for (const n of items) {
    const a = el("a", "ncard");
    a.href = n.url;
    if (n.cover) {
      const w = el("span", "ncard__img");
      const img = el("img");
      img.src = "/img/" + n.cover + ".webp"; img.alt = ""; img.loading = "lazy";
      w.append(img); a.append(w);
    }
    const b = el("span", "ncard__b");
    const meta = el("span", "ncard__meta");
    meta.append(el("span", "badge", n.categoryKo));
    meta.append(el("span", null, new Date(n.publishedAt).toLocaleDateString("ko-KR")));
    b.append(meta, el("strong", "ncard__t", n.title));
    if (n.summary) b.append(el("span", "ncard__s", n.summary));
    a.append(b);
    box.append(a);
  }
  if (section) section.hidden = false;
})();

/* ============================================================
   모임
   ============================================================ */
const meetRoot = $("[data-meetups]");
if (meetRoot) initMeetups(meetRoot);

async function initMeetups(root) {
  const listEl = $("[data-meet-list]", root);
  const form = $("[data-meet-form]", root);
  const statusEl = $("[data-meet-status]", root);
  await authReady;

  async function load() {
    const { ok, data } = await api("/api/meetups");
    listEl.innerHTML = "";
    if (!ok) { listEl.append(el("div", "empty", data.message || "모임을 불러오지 못했어요.")); return; }
    const items = data.meetups || [];
    if (!items.length) {
      listEl.append(el("div", "empty", "아직 열린 모임이 없어요. 첫 모임을 만들어 보실래요?"));
      return;
    }
    const grid = el("div", "grid grid--2");
    for (const m of items) {
      const c = el("article", "meet");
      const top = el("div", "meet__top");
      top.append(el("span", "badge", m.categoryKo));
      if (m.lang === "en") top.append(el("span", "badge badge--navy", "KR/EN"));
      if (m.status === "closed") top.append(el("span", "badge badge--soon", "마감"));
      c.append(top, el("h3", null, m.title));
      if (m.goal) c.append(el("p", null, m.goal));

      const meta = el("div", "meet__meta");
      meta.append(el("span", null, fmtWhen(m.startsAt)));
      meta.append(el("span", null, m.place));
      meta.append(el("span", null, "진행 " + m.duration + "분"));
      meta.append(el("span", null, "호스트 " + m.hostNick));
      c.append(meta);

      const foot = el("div", "meet__foot");
      foot.append(el("span", "meet__seats", `${m.taken}/${m.capacity}명`));
      const btn = el("button", "btn btn--sm " + (m.applied ? "btn--ghost" : "btn--primary"));
      btn.textContent = m.mine ? "내가 연 모임" : m.applied ? "신청 취소" : "신청하기";
      btn.disabled = m.mine || (m.status !== "open" && !m.applied);
      btn.addEventListener("click", async () => {
        if (!ME) { location.href = "/account/login?next=" + encodeURIComponent("/community#meetups"); return; }
        btn.disabled = true;
        const { ok, data: d } = await api("/api/meetups", {
          method: "POST",
          body: JSON.stringify({ action: m.applied ? "cancel" : "apply", id: m.id }),
        });
        btn.disabled = false;
        if (!ok) return alert(d.message || "처리하지 못했어요.");
        load();
      });
      foot.append(btn);
      c.append(foot);
      grid.append(c);
    }
    listEl.append(grid);
  }

  if (form) form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!ME) { location.href = "/account/login?next=" + encodeURIComponent("/community#meetups"); return; }
    const fd = new FormData(form);
    const dt = String(fd.get("startsAt") || "");
    const body = {
      action: "create",
      title: String(fd.get("title") || ""),
      category: String(fd.get("category") || ""),
      goal: String(fd.get("goal") || ""),
      detail: String(fd.get("detail") || ""),
      capacity: Number(fd.get("capacity") || 8),
      duration: Number(fd.get("duration") || 90),
      lang: String(fd.get("lang") || "ko"),
      startsAt: dt ? new Date(dt).getTime() : null,
    };
    const btn = $("button[type=submit]", form);
    btn.disabled = true;
    const { ok, data } = await api("/api/meetups", { method: "POST", body: JSON.stringify(body) });
    btn.disabled = false;
    statusEl.className = ok ? "ok-msg" : "err-msg";
    statusEl.textContent = ok
      ? (data.status === "pending"
          ? "접수됐어요. 처음 여는 모임이라 운영자가 한 번 보고 공개합니다. 보통 하루 안에 끝나요."
          : "모임이 공개됐어요.")
      : (data.message || "모임을 만들지 못했어요.");
    if (ok) { form.reset(); load(); celebrate({ gained: data.gained, badges: data.badges, label: "모임 열기" }); }
  });

  load();
}

/* ============================================================
   밍글패스 — 체크인 · 스탬프
   ============================================================ */
const passRoot = $("[data-pass]");
if (passRoot) initPass(passRoot);

async function initPass(root) {
  const stampsEl = $("[data-stamps]", root);
  const btn = $("[data-checkin-btn]", root);
  const msg = $("[data-pass-msg]", root);
  const src = new URLSearchParams(location.search).get("src") || "entrance";
  await authReady;

  function paint(d) {
    if (stampsEl) {
      stampsEl.innerHTML = "";
      for (let i = 1; i <= (d.goal || 10); i++) {
        const s = el("div", "stamp" + (i === (d.goal || 10) ? " stamp--goal" : ""), i === (d.goal || 10) ? "★" : String(i));
        if (i <= (d.stamps || 0)) s.setAttribute("data-on", "1");
        stampsEl.append(s);
      }
    }
    $$("[data-stamp-count]", root).forEach((n) => { n.textContent = String(d.stamps || 0); });
    $$("[data-total-count]", root).forEach((n) => { n.textContent = String(d.total || 0); });
    if (btn) {
      btn.disabled = !!d.checkedInToday;
      btn.textContent = d.checkedInToday ? "오늘은 이미 찍었어요" : "오늘 방문 도장 찍기";
    }
    const redeem = root.querySelector("[data-redeem-btn]");
    if (redeem) redeem.hidden = !(d.rewardsReady > 0);
    if (d.rewardsReady > 0 && msg) {
      msg.className = "ok-msg";
      msg.textContent = "도장 10개를 모으셨어요. 매장에서 음료 한 잔을 받으신 뒤 아래 버튼을 눌러 판을 비워 주세요.";
    }
  }

  const { ok, data } = await api("/api/checkin");
  if (!ok || !data.signedIn) {
    root.querySelectorAll("[data-pass-signed]").forEach((n) => { n.hidden = true; });
    root.querySelectorAll("[data-pass-guest]").forEach((n) => { n.hidden = false; });
    return;
  }
  root.querySelectorAll("[data-pass-guest]").forEach((n) => { n.hidden = true; });
  root.querySelectorAll("[data-pass-signed]").forEach((n) => { n.hidden = false; });
  paint(data);

  const redeemBtn = root.querySelector("[data-redeem-btn]");
  if (redeemBtn) redeemBtn.addEventListener("click", async () => {
    if (!confirm("음료를 받으셨나요? 확인을 누르면 도장판이 처음부터 다시 시작합니다.")) return;
    redeemBtn.disabled = true;
    const { ok, data: d } = await api("/api/checkin", { method: "POST", body: JSON.stringify({ action: "redeem" }) });
    redeemBtn.disabled = false;
    if (!ok) { if (msg) { msg.className = "err-msg"; msg.textContent = d.message || "처리하지 못했어요."; } return; }
    paint(d);
    if (msg) { msg.className = "ok-msg"; msg.textContent = "새 도장판을 시작했어요. 또 뵙겠습니다."; }
  });

  if (btn) btn.addEventListener("click", async () => {
    btn.disabled = true;
    const { ok, data: d } = await api("/api/checkin", { method: "POST", body: JSON.stringify({ source: src }) });
    if (!ok) { btn.disabled = false; if (msg) { msg.className = "err-msg"; msg.textContent = d.message || "체크인하지 못했어요."; } return; }
    paint(d);
    if (!d.already) celebrate({ gained: d.gained, badges: d.badges, label: "매장 방문 도장" });
    if (msg && !d.already && d.rewardsReady === 0) {
      msg.className = "ok-msg";
      msg.textContent = "도장 하나 찍었어요. 오늘도 와 주셔서 고맙습니다.";
    }
  });
}

/* ============================================================
   신고 창
   ============================================================ */
function openReport(targetType, targetId) {
  const reasons = ["영업·홍보", "욕설·괴롭힘", "성적·데이트 목적", "사기·금전 요구", "개인정보 노출", "기타"];
  const d = el("dialog", "mg-dialog");
  d.innerHTML = `<form method="dialog" class="form">
      <h2>신고하기</h2>
      <p class="small">신고한 사람은 상대에게 알려지지 않아요. 운영팀이 확인하고 조치합니다.</p>
      <div class="mg-dialog__opts"></div>
      <label for="rp-detail" style="display:block;margin-top:12px">자세한 내용 (선택)</label>
      <textarea id="rp-detail" maxlength="600" rows="3" placeholder="확인에 도움이 되는 내용을 적어 주세요."></textarea>
      <p class="small err-msg" data-rp-msg hidden></p>
      <div class="mg-dialog__btns"><button class="btn btn--ghost btn--sm" value="cancel">닫기</button><button class="btn btn--primary btn--sm" value="ok" data-rp-ok>신고 보내기</button></div>
    </form>`;
  const opts = $(".mg-dialog__opts", d);
  reasons.forEach((r, i) => {
    const l = el("label", "chip");
    const inp = el("input"); inp.type = "radio"; inp.name = "rp"; inp.value = r; if (!i) inp.checked = true;
    l.append(inp, document.createTextNode(" " + r));
    opts.append(l);
  });
  document.body.append(d);
  d.addEventListener("close", () => d.remove());
  $("[data-rp-ok]", d).addEventListener("click", async (e) => {
    e.preventDefault();
    const reason = ($("input[name=rp]:checked", d) || {}).value;
    const btn = e.currentTarget;
    btn.disabled = true;
    const { ok, data } = await api("/api/reports", {
      method: "POST", body: JSON.stringify({ targetType, targetId, reason, detail: $("#rp-detail", d).value }),
    });
    btn.disabled = false;
    if (!ok) { const m = $("[data-rp-msg]", d); m.hidden = false; m.textContent = data.message || "접수하지 못했어요."; return; }
    d.close();
    celebrate({ badges: [{ glyph: "✔", name: "신고를 접수했어요. 확인하고 조치할게요." }] });
  });
  if (d.showModal) d.showModal(); else d.setAttribute("open", "");
}

/* ============================================================
   창업 · 제휴 문의 폼
   ============================================================ */
$$("[data-inquiry-form]").forEach((form) => {
  const statusEl = $("[data-form-msg]", form) || $("[data-inquiry-status]", form);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const body = {
      kind: form.getAttribute("data-inquiry-form"),
      ptype: String(fd.get("ptype") || ""),
      name: String(fd.get("name") || ""),
      contact: String(fd.get("contact") || ""),
      region: String(fd.get("region") || ""),
      message: String(fd.get("message") || ""),
      agree: fd.get("agree") === "on",
      marketing: fd.get("marketing") === "on",
      website: String(fd.get("website") || ""),
    };
    const btn = $("button[type=submit]", form);
    btn.disabled = true;
    const { ok, data } = await api("/api/inquiries", { method: "POST", body: JSON.stringify(body) });
    btn.disabled = false;
    if (statusEl) {
      statusEl.hidden = false;
      statusEl.className = ok ? "ok-msg" : "err-msg";
      statusEl.textContent = ok
        ? "접수됐습니다. 보통 1~2 영업일 안에 답을 드려요."
        : (data.message || "접수하지 못했어요.");
    }
    if (ok) form.reset();
  });
});

/* ---------- 탭 ---------- */
$$("[data-tabs]").forEach((tabs) => {
  const btns = $$("button", tabs);
  const show = (id) => {
    btns.forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === id)));
    $$("[data-tabpanel]").forEach((p) => { p.hidden = p.dataset.tabpanel !== id; });
    if (history.replaceState) history.replaceState(null, "", "#" + id);
  };
  btns.forEach((b) => b.addEventListener("click", () => show(b.dataset.tab)));
  const initial = location.hash.slice(1);
  show(btns.some((b) => b.dataset.tab === initial) ? initial : btns[0].dataset.tab);
  window.addEventListener("hashchange", () => {
    const h = location.hash.slice(1);
    if (btns.some((b) => b.dataset.tab === h)) show(h);
  });
});

window.MINGLE = { api, authReady, openReport, SITE, $, $$, el, timeAgo, fmtWhen, ui: { avatarEl, gradeChip, whoEl, celebrate, celebrateLater } };
