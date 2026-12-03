/* ============================================================
   회원 화면 — 로그인 · 가입 · 소셜 첫 가입 · 비밀번호 재설정 · 마이 밍글
   ============================================================ */
(function () {
  "use strict";
  const M = window.MINGLE;
  const { api, $, $$, el, fmtWhen, timeAgo } = M;
  const { avatarEl, gradeChip, celebrate } = M.ui;
  const G = window.MINGLE_GAME || { badges: [], cards: [], grades: [], avatars: [], avatarsPlus: [], colors: [], boards: [] };
  const num = (n) => Number(n || 0).toLocaleString("ko-KR");
  const nextUrl = (() => { const n = new URLSearchParams(location.search).get("next") || "/"; return /^\/(?!\/)/.test(n) ? n : "/"; })();
  const INTERESTS = ["공부", "작업·코딩", "언어교환", "디저트", "독서", "운동", "취미", "동네 친구", "창업", "사진"];

  const say = (node, ok, text) => {
    if (!node) return;
    node.hidden = false;
    node.className = ok ? "ok-msg" : "err-msg";
    node.textContent = text;
  };

  /* ---------- 소셜 로그인 버튼: 쓸 수 있는 것만 켭니다 ---------- */
  (async function () {
    const boxes = $$("[data-oauth]");
    if (!boxes.length) return;
    const { data } = await api("/api/auth/providers");
    let off = 0;
    boxes.forEach((b) => {
      const k = b.getAttribute("data-oauth");
      if (!data[k]) { b.setAttribute("aria-disabled", "true"); b.removeAttribute("href"); b.title = "준비 중이에요"; off++; }
      else if (nextUrl !== "/") b.href = b.getAttribute("href") + "?next=" + encodeURIComponent(nextUrl);
    });
    const note = $("[data-oauth-note]");
    if (note && off) {
      note.hidden = false;
      note.textContent = off === boxes.length
        ? "카카오·구글 로그인은 준비되는 대로 열립니다. 지금은 이메일로 가입해 주세요."
        : "일부 간편 로그인은 준비 중이에요.";
    }
  })();

  const err = new URLSearchParams(location.search).get("err");
  if (err) say($("[data-auth-msg]"), false, err);

  /* ---------- 관심사 칩 ---------- */
  function interestChips(box, selected = []) {
    if (!box) return () => [];
    box.innerHTML = "";
    const set = new Set(selected);
    INTERESTS.forEach((t) => {
      const b = el("button", "chip", t);
      b.type = "button";
      b.setAttribute("aria-pressed", String(set.has(t)));
      b.addEventListener("click", () => {
        if (set.has(t)) set.delete(t); else if (set.size < 8) set.add(t);
        b.setAttribute("aria-pressed", String(set.has(t)));
      });
      box.append(b);
    });
    return () => [...set];
  }

  /* ---------- 닉네임 확인 ---------- */
  function nickCheck(input, out) {
    if (!input || !out) return;
    let t = null;
    input.addEventListener("input", () => {
      clearTimeout(t);
      const v = input.value.trim();
      if (v.length < 2) { out.textContent = "2~12자로 적어 주세요."; out.className = "field-hint"; return; }
      t = setTimeout(async () => {
        const { data } = await api("/api/auth/nick?n=" + encodeURIComponent(v));
        out.textContent = data.message || "";
        out.className = "field-hint " + (data.ok ? "ok-text" : "err-text");
      }, 350);
    });
  }

  /* ---------- 로그인 ---------- */
  const loginForm = $("[data-login-form]");
  if (loginForm) loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(loginForm);
    const btn = $("button[type=submit]", loginForm);
    btn.disabled = true;
    const { ok, data } = await api("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email: fd.get("email"), password: fd.get("password") }),
    });
    btn.disabled = false;
    if (!ok) return say($("[data-auth-msg]"), false, data.message || "로그인하지 못했어요.");
    location.href = nextUrl;
  });

  /* ---------- 가입 ---------- */
  const signupForm = $("[data-signup-form]");
  if (signupForm) {
    nickCheck($("#su-nick"), $("[data-nick-hint]"));
    const pick = interestChips($("[data-interests]"));
    signupForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(signupForm);
      const btn = $("button[type=submit]", signupForm);
      btn.disabled = true;
      const { ok, data } = await api("/api/auth/signup", {
        method: "POST",
        body: JSON.stringify({
          email: fd.get("email"), nickname: fd.get("nickname"), password: fd.get("password"),
          lang: fd.get("lang") || "ko", interests: pick(),
          agree: fd.get("agree") === "on", adult: fd.get("adult") === "on", marketing: fd.get("marketing") === "on",
          website: fd.get("website") || "",
        }),
      });
      btn.disabled = false;
      if (!ok) return say($("[data-auth-msg]"), false, data.message || "가입하지 못했어요.");
      location.href = "/account/me?welcome=1";
    });
  }

  /* ---------- 소셜 첫 가입 마무리 ---------- */
  const welcomeForm = $("[data-welcome-form]");
  if (welcomeForm) (async () => {
    const { data } = await api("/api/auth/pending");
    if (!data.pending) {
      welcomeForm.hidden = true;
      say($("[data-auth-msg]"), false, "가입 시간이 지났거나 이미 가입을 마쳤어요. 로그인 화면에서 다시 시도해 주세요.");
      $("[data-welcome-retry]").hidden = false;
      return;
    }
    const p = data.pending;
    $("[data-welcome-provider]").textContent = p.providerName;
    $("#wc-nick").value = p.nickname;
    if (p.email) { const e = $("[data-welcome-email]"); e.hidden = false; e.textContent = `${p.providerName} 계정 이메일 ${p.email}을 비밀번호 찾기 등에 씁니다. 다른 회원에게는 보이지 않아요.`; }
    nickCheck($("#wc-nick"), $("[data-nick-hint]"));
    const pick = interestChips($("[data-interests]"));
    welcomeForm.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const fd = new FormData(welcomeForm);
      const btn = $("button[type=submit]", welcomeForm);
      btn.disabled = true;
      const r = await api("/api/auth/complete", {
        method: "POST",
        body: JSON.stringify({ nickname: fd.get("nickname"), interests: pick(), agree: fd.get("agree") === "on", adult: fd.get("adult") === "on", marketing: fd.get("marketing") === "on", lang: fd.get("lang") || "ko" }),
      });
      btn.disabled = false;
      if (!r.ok) return say($("[data-auth-msg]"), false, r.data.message || "가입을 마치지 못했어요.");
      location.href = r.data.next && r.data.next !== "/" ? r.data.next : "/account/me?welcome=1";
    });
  })();

  /* ---------- 비밀번호 재설정 ---------- */
  const reqForm = $("[data-reset-request]");
  const cfmForm = $("[data-reset-confirm]");
  if (reqForm) reqForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = new FormData(reqForm).get("email");
    const btn = $("button[type=submit]", reqForm);
    btn.disabled = true;
    const { ok, data } = await api("/api/auth/reset/request", { method: "POST", body: JSON.stringify({ email }) });
    btn.disabled = false;
    if (!ok) return say($("[data-auth-msg]"), false, data.message || "요청하지 못했어요.");
    if (!data.mailReady) return say($("[data-auth-msg]"), false, "메일 발송이 아직 연결되지 않았어요. 운영자에게 문의해 주세요.");
    say($("[data-auth-msg]"), true, "메일을 보냈어요. 받은 편지함을 확인해 주세요. 안 보이면 스팸함도 봐 주세요.");
    cfmForm.hidden = false;
    cfmForm.dataset.email = email;
    $("#rs-code").focus();
  });
  if (cfmForm) cfmForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(cfmForm);
    const btn = $("button[type=submit]", cfmForm);
    btn.disabled = true;
    const { ok, data } = await api("/api/auth/reset/confirm", {
      method: "POST", body: JSON.stringify({ email: cfmForm.dataset.email, code: fd.get("code"), password: fd.get("password") }),
    });
    btn.disabled = false;
    if (!ok) return say($("[data-auth-msg]"), false, data.message || "바꾸지 못했어요.");
    location.href = "/account/me";
  });

  /* ============================================================
     마이 밍글
     ============================================================ */
  const mePage = $("[data-me-page]");
  if (mePage) initMe();

  async function initMe() {
    const me = await M.authReady;
    if (!me) {
      $$("[data-guest-only]").forEach((n) => (n.hidden = false));
      $("[data-me-sub]").textContent = "로그인하면 등급, 뱃지, 활동 기록을 볼 수 있어요.";
      return;
    }
    const qs = new URLSearchParams(location.search);
    const msg = $("[data-me-msg]");
    if (qs.get("welcome")) say(msg, true, "가입을 환영해요. 가입 축하 점수 30점과 첫 뱃지를 드렸어요. 놀이터에서 출석 체크부터 해 보세요.");
    if (qs.get("linked")) say(msg, true, (qs.get("linked") === "kakao" ? "카카오" : "구글") + " 계정을 연결했어요. 다음부터 그 버튼으로 로그인할 수 있어요.");
    if (qs.get("err")) say(msg, false, qs.get("err"));

    $("[data-me-sub]").textContent = `${new Date(me.joinedAt).toLocaleDateString("ko-KR", { year: "numeric", month: "long" })}부터 밍글 회원이세요.`;
    const avBox = $("[data-me-av]");
    if (avBox) { avBox.innerHTML = ""; avBox.append(avatarEl(me, "av--xl")); }
    const pl = $("[data-me-profile-link]"); if (pl) pl.href = "/profile?id=" + me.id;

    let game = null;
    async function getGame() { if (!game) { const r = await api("/api/game/me"); game = r.ok ? r.data : null; } return game; }

    /* 탭 */
    const tabs = $$("[data-me-tab]");
    const show = (id) => {
      tabs.forEach((t) => t.setAttribute("aria-selected", String(t.dataset.meTab === id)));
      $$("[data-me-panel]").forEach((p) => { p.hidden = p.dataset.mePanel !== id; });
      if (loaders[id] && !loaders[id].done) { loaders[id].done = true; loaders[id](); }
    };
    tabs.forEach((t) => t.addEventListener("click", () => { show(t.dataset.meTab); try { history.replaceState(null, "", location.pathname + "#" + t.dataset.meTab); } catch {} }));
    const loaders = { grade: loadGrade, badges: loadBadges, activity: loadActivity, alerts: loadAlerts, settings: loadSettings };
    const hash = location.hash.slice(1);
    const first = hash === "points" ? "grade" : tabs.some((t) => t.dataset.meTab === hash) ? hash : "grade";
    show(first);
    if (me.unread) { const b = $("[data-me-tab=alerts] .tab-n"); if (b) { b.hidden = false; b.textContent = me.unread; } }

    /* ---------- 내 등급 ---------- */
    async function loadGrade() {
      const g = await getGame();
      const box = $("[data-me-grade]");
      if (!g || !box) return;
      box.innerHTML = "";
      const top = el("div", "gcard-big");
      top.style.setProperty("--gc", g.grade.color);
      top.append(el("span", "gcard-big__g", g.grade.glyph));
      const t = el("div");
      t.append(el("p", "small", "지금 등급"), el("b", "gcard-big__n", `Lv.${g.grade.lv} ${g.grade.name}`), el("p", "gcard-big__p", `${num(g.points)}점`));
      top.append(t);
      box.append(top);
      const bar = el("div", "gbar gbar--lg"); const f = el("span"); f.style.width = g.pct + "%"; bar.append(f);
      box.append(bar, el("p", "small", g.next ? `다음 등급 ${g.next.name}까지 ${num(g.need)}점 · ${g.pct}%` : "가장 높은 등급이에요."));
      const kpi = el("div", "kpi");
      [["이번 주 점수", "+" + num(g.weekPoints)], ["연속 출석", g.streak + "일"], ["뱃지", g.badges.length + "개"], ["디저트 카드", Object.keys(g.cards).length + "/" + G.cards.length]]
        .forEach(([k, v]) => { const d = el("div"); d.append(el("b", null, v), el("span", null, k)); kpi.append(d); });
      box.append(kpi);
      const links = el("div", "chip-row");
      [["놀이터에서 점수 모으기", "/play"], ["등급·점수 안내", "/levels"], ["랭킹 보기", "/rank"]].forEach(([t2, h]) => { const a = el("a", "chip", t2); a.href = h; links.append(a); });
      box.append(links);

      /* 도장 */
      const ck = await api("/api/checkin");
      if (ck.ok && ck.data.signedIn) { const s = $("[data-me-stamps]"); if (s) s.textContent = `매장 도장 ${ck.data.stamps}/${ck.data.goal} · 지금까지 ${ck.data.total}번 방문`; }
      loadPoints(1);
    }
    async function loadPoints(page) {
      const ul = $("[data-me-points]");
      if (!ul) return;
      if (page === 1) ul.innerHTML = "";
      const r = await api("/api/game/points?page=" + page);
      if (!r.ok) return;
      if (!r.data.items.length && page === 1) ul.append(el("li", "small", "아직 점수 기록이 없어요."));
      r.data.items.forEach((x) => {
        const li = el("li");
        li.append(el("span", "pl__l", x.memo ? `${x.label} · ${x.memo}` : x.label), el("time", null, timeAgo(x.at)), el("b", x.amount > 0 ? "plus" : "minus", (x.amount > 0 ? "+" : "") + x.amount));
        ul.append(li);
      });
      const more = $("[data-me-points-more]");
      if (more) { more.hidden = !r.data.hasMore; more.onclick = () => loadPoints(page + 1); }
    }

    /* ---------- 뱃지 ---------- */
    async function loadBadges() {
      const g = await getGame();
      const box = $("[data-me-badges]");
      if (!g || !box) return;
      const owned = new Map(g.badges.map((b) => [b.id, b.at]));
      const max = me.lv >= 5 ? 3 : 1;
      let main = (g.badgeMain || []).filter((x) => owned.has(x));
      const paint = () => {
        box.innerHTML = "";
        box.append(el("p", "small", `모은 뱃지 ${owned.size} / ${G.badges.length} · 프로필 대표 뱃지는 ${max}개까지 걸 수 있어요${max === 1 ? " (조각 케이크 등급부터 3개)" : ""}. 받은 뱃지를 누르면 대표 뱃지로 걸려요.`));
        const grid = el("div", "badges");
        G.badges.forEach((b) => {
          const d = M.ui.badgeEl ? M.ui.badgeEl(b, owned.get(b.id), main.includes(b.id)) : el("div", null, b.name);
          if (!owned.has(b.id)) {
            d.title = b.special ? "운영팀이 직접 주는 뱃지예요." : b.desc;
          } else {
            d.tabIndex = 0; d.setAttribute("role", "button");
            d.setAttribute("aria-pressed", String(main.includes(b.id)));
            const toggle = async () => {
              if (main.includes(b.id)) main = main.filter((x) => x !== b.id);
              else { main = [...main, b.id]; if (main.length > max) main = main.slice(-max); }
              const r = await api("/api/auth/profile", { method: "POST", body: JSON.stringify({ badgeMain: main }) });
              if (r.ok) { main = r.data.user.badgeMain; g.badgeMain = main; paint(); }
            };
            d.addEventListener("click", toggle);
            d.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } });
          }
          grid.append(d);
        });
        box.append(grid);
      };
      paint();
    }

    /* ---------- 활동 ---------- */
    async function loadActivity() {
      const sub = $$("[data-act-tab]");
      const listBox = $("[data-act-list]");
      const show2 = async (type) => {
        sub.forEach((t) => t.setAttribute("aria-pressed", String(t.dataset.actTab === type)));
        listBox.innerHTML = "";
        listBox.append(el("p", "small", "불러오는 중…"));
        if (type === "meetups") return meetups();
        const r = await api("/api/board/my?type=" + type);
        listBox.innerHTML = "";
        const items = (r.ok && r.data.items) || [];
        if (!items.length) { listBox.append(el("p", "small", type === "scraps" ? "스크랩한 글이 없어요." : type === "comments" ? "아직 남긴 댓글이 없어요." : "아직 쓴 글이 없어요. 밍글보드에 첫 글을 남겨 보세요.")); return; }
        const ul = el("ul", "hot-list");
        items.forEach((x) => {
          const li = el("li");
          if (type === "comments") {
            const a = el("a", null, x.body.length > 60 ? x.body.slice(0, 59) + "…" : x.body); a.href = `/board/${x.postId}#c-${x.id}`;
            li.append(a, el("span", "small", `「${x.postTitle}」 · ${timeAgo(x.createdAt)}${x.hidden ? " · 가려짐" : ""}`));
          } else {
            const a = el("a", null, x.title); a.href = "/board/" + x.id;
            li.append(el("span", "btag", (G.boards.find((b) => b.key === x.board) || {}).name || ""), a, el("span", "small", `공감 ${x.likes} · 댓글 ${x.comments} · 조회 ${x.views} · ${timeAgo(x.createdAt)}${x.hidden ? " · 가려짐" : ""}`));
          }
          ul.append(li);
        });
        listBox.append(ul);
      };
      sub.forEach((t) => t.addEventListener("click", () => show2(t.dataset.actTab)));
      show2("posts");

      async function meetups() {
        const { data } = await api("/api/meetups?scope=mine");
        listBox.innerHTML = "";
        const hosted = data.hosted || [], applied = data.applied || [];
        const stateKo = { pending: "검수 중", open: "공개됨", closed: "마감", blocked: "비공개", done: "끝남" };
        const appKo = { applied: "신청함", approved: "확정", attended: "참석 확인", noshow: "불참", cancelled: "취소" };
        if (!hosted.length && !applied.length) { listBox.append(el("p", "small", "아직 연 모임도, 신청한 모임도 없어요. 커뮤니티의 모임 탭에서 둘러보세요.")); return; }
        if (hosted.length) {
          listBox.append(el("h3", null, "내가 연 모임"));
          hosted.forEach((m) => {
            const card = el("div", "muted-box");
            card.append(el("b", null, m.title), el("div", "small", `${fmtWhen(m.starts_at)} · ${stateKo[m.status] || m.status}`));
            const open = el("button", "btn btn--ghost btn--sm", "신청자 보기 · 참석 확인");
            const inner = el("div");
            open.addEventListener("click", async () => {
              open.disabled = true;
              const r = await api("/api/meetups?scope=applicants&id=" + encodeURIComponent(m.id));
              inner.innerHTML = "";
              if (!r.ok) { inner.append(el("p", "err-msg", r.data.message || "불러오지 못했어요.")); return; }
              if (!r.data.items.length) { inner.append(el("p", "small", "아직 신청자가 없어요.")); return; }
              r.data.items.forEach((a) => {
                const row = el("div", "row-between applicant");
                row.append(el("span", null, `${a.nickname} · ${appKo[a.state] || a.state}${a.note ? " · " + a.note : ""}`));
                const b = el("button", "btn btn--sm " + (a.state === "attended" ? "btn--ghost" : "btn--primary"), a.state === "attended" ? "참석 취소" : "참석 확인");
                b.addEventListener("click", async () => {
                  b.disabled = true;
                  const x = await api("/api/meetups", { method: "POST", body: JSON.stringify({ action: "attend", id: m.id, userId: a.userId, undo: a.state === "attended" }) });
                  b.disabled = false;
                  if (!x.ok) return alert(x.data.message || "처리하지 못했어요.");
                  a.state = x.data.state; b.textContent = a.state === "attended" ? "참석 취소" : "참석 확인";
                  b.className = "btn btn--sm " + (a.state === "attended" ? "btn--ghost" : "btn--primary");
                  row.firstChild.textContent = `${a.nickname} · ${appKo[a.state] || a.state}${a.note ? " · " + a.note : ""}`;
                });
                row.append(b);
                inner.append(row);
              });
              inner.append(el("p", "small", "참석을 확인하면 그분에게 모임 참석 점수 20점이 들어가요. 모임 시작 한 시간 전부터 확인할 수 있어요."));
            });
            card.append(open, inner);
            listBox.append(card);
          });
        }
        if (applied.length) {
          listBox.append(el("h3", null, "신청한 모임"));
          applied.forEach((m) => {
            const card = el("div", "muted-box");
            card.append(el("b", null, m.title), el("div", "small", `${fmtWhen(m.starts_at)} · ${appKo[m.state] || m.state}`));
            listBox.append(card);
          });
        }
      }
    }

    /* ---------- 알림 ---------- */
    async function loadAlerts() {
      const box = $("[data-me-alerts]");
      const r = await api("/api/game/notifications");
      box.innerHTML = "";
      const items = (r.ok && r.data.items) || [];
      if (!items.length) { box.append(el("p", "small", "새 알림이 없어요. 댓글·공감·뱃지 소식이 여기에 모여요.")); return; }
      const ul = el("ul", "noti");
      items.forEach((n) => {
        const li = el("li", n.read ? "" : "unread");
        const t = el(n.link ? "a" : "span", "noti__t", n.text);
        if (n.link) { t.href = n.link; t.addEventListener("click", () => api("/api/game/notifications/read", { method: "POST", body: JSON.stringify({ id: n.id }) })); }
        li.append(t, el("time", null, timeAgo(n.at)));
        ul.append(li);
      });
      box.append(ul);
      const all = $("[data-me-alerts-read]");
      if (all) all.onclick = async () => {
        await api("/api/game/notifications/read", { method: "POST", body: "{}" });
        $$(".noti li", box).forEach((li) => li.classList.remove("unread"));
        const b = $("[data-me-tab=alerts] .tab-n"); if (b) b.hidden = true;
        const bell = $(".bell__n"); if (bell) bell.remove();
      };
    }

    /* ---------- 설정 ---------- */
    async function loadSettings() {
      const pf = $("[data-profile-form]");
      const avs = $("[data-avatar-pick]");
      const cols = $("[data-color-pick]");
      let avatar = me.avatar || "";
      let color = me.color || "";
      const paintAv = () => {
        avs.innerHTML = "";
        [...G.avatars, ...G.avatarsPlus].forEach((a) => {
          const locked = G.avatarsPlus.includes(a) && me.lv < 3;
          const b = el("button", "av-opt" + (avatar === a ? " on" : ""), a);
          b.type = "button"; b.disabled = locked; b.title = locked ? "마들렌 등급(Lv.3)부터" : "";
          b.setAttribute("aria-label", `아바타 ${a}${locked ? " (마들렌 등급부터)" : ""}`);
          b.setAttribute("aria-pressed", String(avatar === a));
          b.addEventListener("click", () => { avatar = a; paintAv(); });
          avs.append(b);
        });
        cols.innerHTML = "";
        ["", ...G.colors].forEach((c) => {
          const b = el("button", "col-opt" + (color === c ? " on" : ""));
          b.type = "button"; b.style.background = c || "#fff"; b.disabled = me.lv < 3;
          b.setAttribute("aria-label", c ? "배경 색 " + c : "배경 없음");
          b.setAttribute("aria-pressed", String(color === c));
          b.addEventListener("click", () => { color = c; paintAv(); });
          cols.append(b);
        });
        $("[data-color-lock]").hidden = me.lv >= 3;
      };
      paintAv();
      $("#me-nick").value = me.nickname;
      $("#me-bio").value = me.bio || "";
      $("#me-rank-hidden").checked = !!me.rankHidden;
      $("#me-lang").value = me.lang || "ko";
      const pick = interestChips($("[data-interests]"), me.interests || []);
      pf.addEventListener("submit", async (e) => {
        e.preventDefault();
        const btn = $("button[type=submit]", pf);
        btn.disabled = true;
        const r = await api("/api/auth/profile", {
          method: "POST",
          body: JSON.stringify({ nickname: $("#me-nick").value.trim(), bio: $("#me-bio").value, avatar, color, interests: pick(), rankHidden: $("#me-rank-hidden").checked, lang: $("#me-lang").value }),
        });
        btn.disabled = false;
        if (!r.ok) return say($("[data-profile-msg]"), false, r.data.message || "저장하지 못했어요.");
        say($("[data-profile-msg]"), true, "저장했어요.");
        Object.assign(me, r.data.user);
        $$("[data-me-nick]").forEach((n) => (n.textContent = me.nickname));
        const avb = $("[data-me-av]"); if (avb) { avb.innerHTML = ""; avb.append(avatarEl(me, "av--xl")); }
        celebrate({ gained: r.data.gained, badges: r.data.badges, label: "프로필 완성" });
      });
      nickCheck($("#me-nick"), $("[data-nick-hint]"));

      /* 연결된 계정 */
      const idBox = $("[data-identities]");
      const paintIds = async () => {
        const r = await api("/api/auth/identities");
        idBox.innerHTML = "";
        if (!r.ok) return;
        const d = r.data;
        const rows = [["email", "이메일", d.email ? `${d.email}${d.password ? " · 비밀번호 있음" : ""}` : "연결 안 됨", true]];
        [["kakao", "카카오"], ["google", "구글"]].forEach(([k, name]) => {
          const linked = d.linked.find((x) => x.provider === k);
          rows.push([k, name, linked ? "연결됨" : d.available[k] ? "연결 안 됨" : "준비 중", !!linked]);
        });
        rows.forEach(([k, name, stateText, on]) => {
          const row = el("div", "id-row");
          row.append(el("b", null, name), el("span", "small", stateText));
          if (k !== "email") {
            const linked = d.linked.find((x) => x.provider === k);
            if (linked) {
              const b = el("button", "btn btn--ghost btn--sm", "연결 끊기");
              b.addEventListener("click", async () => {
                if (!confirm(`${name} 연결을 끊을까요?`)) return;
                const x = await api("/api/auth/identities/unlink", { method: "POST", body: JSON.stringify({ provider: k }) });
                if (!x.ok) return alert(x.data.message || "끊지 못했어요.");
                paintIds();
              });
              row.append(b);
            } else if (d.available[k]) {
              const a = el("a", "btn btn--primary btn--sm", "연결하기"); a.href = `/api/auth/oauth/${k}?mode=link`;
              row.append(a);
            }
          }
          idBox.append(row);
        });
        $("[data-pw-wrap]").hidden = !d.password;
      };
      paintIds();

      $("[data-pw-form]").addEventListener("submit", async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const { ok, data } = await api("/api/auth/password", { method: "POST", body: JSON.stringify({ current: fd.get("current"), next: fd.get("next") }) });
        say($("[data-pw-msg]"), ok, ok ? "비밀번호를 바꿨어요." : (data.message || "바꾸지 못했어요."));
        if (ok) e.target.reset();
      });
      $("[data-logout]").addEventListener("click", async () => { await api("/api/auth/logout", { method: "POST" }); location.href = "/"; });
      $("[data-withdraw]").addEventListener("click", async () => {
        if (!confirm("정말 탈퇴하시겠어요?\n이메일·닉네임·연결된 계정 정보는 지워지고, 남긴 글은 '탈퇴한 회원' 이름으로 남습니다. 점수·뱃지는 되살릴 수 없어요.")) return;
        if (!confirm("한 번 더 확인할게요. 되돌릴 수 없습니다.")) return;
        await api("/api/auth/withdraw", { method: "POST" });
        alert("탈퇴 처리했습니다. 그동안 함께해 주셔서 고맙습니다.");
        location.href = "/";
      });
    }
  }
})();
