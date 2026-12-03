/* ============================================================
   밍글 놀이터 · 랭킹 · 회원 프로필 · 등급 안내
   서버: /api/game/*
   ============================================================ */
(function () {
  "use strict";
  const M = window.MINGLE;
  if (!M) return;
  const { api, $, $$, el, timeAgo, authReady } = M;
  const { whoEl, avatarEl, gradeChip, celebrate } = M.ui;
  const G = window.MINGLE_GAME || { cards: [], badges: [], grades: [], boards: [] };
  const num = (n) => Number(n || 0).toLocaleString("ko-KR");
  const loginUrl = () => "/account/login?next=" + encodeURIComponent(location.pathname + location.hash);
  const RAR = { common: "일반", rare: "레어", legend: "전설" };

  /* ============================================================
     놀이터
     ============================================================ */
  const play = $("[data-play]");
  if (play) initPlay(play);

  async function initPlay(root) {
    const me = await authReady;
    let st = null;
    if (me) {
      const r = await api("/api/game/me");
      if (r.ok) st = r.data;
    }
    paintHero(); paintAttend(); paintDraw(); paintBook(); initQuiz(); initFocus(); loadPolls();

    function guestBox(text) {
      const d = el("div", "play-guest");
      d.append(el("p", null, text));
      const a = el("a", "btn btn--primary btn--sm", "로그인하고 시작하기"); a.href = loginUrl();
      const s = el("a", "btn btn--ghost btn--sm", "회원가입"); s.href = "/account/signup";
      const row = el("div", "chip-row"); row.append(a, s); d.append(row);
      return d;
    }

    function paintHero() {
      const box = $("[data-play-me]", root);
      if (!box) return;
      box.innerHTML = "";
      if (!st) { box.append(guestBox("회원이 되면 출석·뽑기·퀴즈로 점수를 모으고 등급을 올릴 수 있어요.")); return; }
      const top = el("div", "mini-me");
      top.append(avatarEl(me, "av--lg"));
      const t = el("div");
      t.append(el("b", null, me.nickname), gradeChip(st.grade.lv, st.grade.name));
      t.append(el("p", "small", `${num(st.points)}점 · 이번 주 +${num(st.weekPoints)}점 · 연속 출석 ${st.streak}일`));
      top.append(t);
      const bar = el("div", "gbar"); const f = el("span"); f.style.width = st.pct + "%"; bar.append(f);
      box.append(top, bar, el("p", "small", st.next ? `${st.next.name}까지 ${num(st.need)}점 남았어요.` : "가장 높은 등급이에요. 명예의 전당에 올랐어요."));
      const todo = el("ul", "todo");
      [["출석 체크", st.today.attended], ["디저트 뽑기", !!st.today.drew], ["오늘의 퀴즈", !!st.today.quiz], [`집중 타이머 ${st.today.focus}/${st.today.focusCap}`, st.today.focus >= st.today.focusCap]]
        .forEach(([t2, done]) => { const li = el("li", done ? "done" : "", t2); todo.append(li); });
      box.append(el("p", "play-sub", "오늘 할 일"), todo);
    }

    /* ---------- 출석 체크 ---------- */
    function paintAttend() {
      const box = $("[data-play-attend]", root);
      if (!box) return;
      box.innerHTML = "";
      const today = st ? st.day : new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
      const [y, m] = today.split("-").map(Number);
      const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
      const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
      const on = new Set(st ? st.attendDays : []);
      box.append(el("p", "play-sub", `${m}월 출석 ${on.size}일${st ? ` · 연속 ${st.streak}일 (최고 ${st.bestStreak}일)` : ""}`));
      const cal = el("div", "cal");
      ["일", "월", "화", "수", "목", "금", "토"].forEach((d) => cal.append(el("span", "cal__h", d)));
      for (let i = 0; i < first; i++) cal.append(el("span", "cal__d cal__d--empty"));
      for (let d = 1; d <= days; d++) {
        const key = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
        const c = el("span", "cal__d" + (on.has(key) ? " on" : "") + (key === today ? " today" : ""), String(d));
        cal.append(c);
      }
      box.append(cal);
      if (!st) { box.append(guestBox("매일 출석하면 5점, 7일 연속이면 보너스 30점을 드려요.")); return; }
      const btn = el("button", "btn btn--primary", st.today.attended ? "오늘 출석 완료" : "출석 체크하기");
      btn.disabled = st.today.attended;
      btn.addEventListener("click", async () => {
        btn.disabled = true;
        const r = await api("/api/game/attend", { method: "POST", body: "{}" });
        if (!r.ok) { btn.disabled = false; return alert(r.data.message || "출석하지 못했어요."); }
        if (!r.data.already) {
          st.today.attended = true; st.streak = r.data.streak; st.bestStreak = r.data.best || st.bestStreak;
          st.attendDays.push(st.day); if (r.data.points) st.points = r.data.points;
          celebrate({ gains: r.data.gains, badges: r.data.badges, gradeUp: r.data.gradeUp });
        }
        paintAttend(); paintHero();
        const t = $(".cal__d.today", root); if (t) t.classList.add("stamp-in");
      });
      box.append(btn);
    }

    /* ---------- 디저트 뽑기 ---------- */
    function cardEl(c, opts = {}) {
      const d = el("div", "dcard dcard--" + c.rarity + (opts.small ? " dcard--sm" : ""));
      d.append(el("span", "dcard__r", RAR[c.rarity] || ""), el("span", "dcard__g", c.glyph), el("b", "dcard__n", c.name));
      if (!opts.small) d.append(el("span", "dcard__l", c.line));
      if (opts.count > 1) d.append(el("span", "dcard__c", "×" + opts.count));
      return d;
    }
    function paintDraw() {
      const box = $("[data-play-draw]", root);
      if (!box) return;
      box.innerHTML = "";
      if (!st) { box.append(cardBack()); box.append(guestBox("하루 한 장, 디저트 카드를 뽑고 오늘의 한마디를 받아 보세요.")); return; }
      if (st.today.drew && st.today.drew.card) {
        box.append(cardEl(st.today.drew.card), el("p", "fortune", "“" + st.today.drew.fortune + "”"), el("p", "small", "내일 다시 뽑을 수 있어요. (자정 기준)"));
        return;
      }
      const back = cardBack();
      const btn = el("button", "btn btn--primary", "오늘의 카드 뽑기");
      const go = async () => {
        btn.disabled = true; back.classList.add("shake");
        const r = await api("/api/game/draw", { method: "POST", body: "{}" });
        if (!r.ok) { btn.disabled = false; back.classList.remove("shake"); return alert(r.data.message || "뽑지 못했어요."); }
        setTimeout(() => {
          st.today.drew = { card: r.data.card, fortune: r.data.fortune };
          st.cards[r.data.card.id] = (st.cards[r.data.card.id] || 0) + (r.data.already ? 0 : 1);
          box.innerHTML = "";
          const c = cardEl(r.data.card); c.classList.add("flip-in");
          box.append(c, el("p", "fortune", "“" + r.data.fortune + "”"));
          if (r.data.isNew) box.append(el("p", "ok-msg", `새 카드예요. 도감 ${r.data.collected}/${r.data.totalCards}`));
          celebrate({ gained: r.data.gained, badges: r.data.badges, label: RAR[r.data.card.rarity] + " 카드" });
          paintBook(); paintHero();
        }, 650);
      };
      back.addEventListener("click", go); btn.addEventListener("click", go);
      box.append(back, btn, el("p", "small", "일반 70% · 레어 25% · 전설 5%"));
    }
    function cardBack() {
      const b = el("button", "dcard dcard--back");
      b.type = "button"; b.setAttribute("aria-label", "카드 뽑기");
      b.append(el("span", "dcard__g", "?"), el("b", "dcard__n", "MINGLE"));
      return b;
    }

    /* ---------- 도감 ---------- */
    function paintBook() {
      const box = $("[data-play-book]", root);
      if (!box) return;
      box.innerHTML = "";
      const mine = (st && st.cards) || {};
      const got = G.cards.filter((c) => mine[c.id]).length;
      box.append(el("p", "play-sub", `모은 카드 ${got} / ${G.cards.length}`));
      const grid = el("div", "book");
      G.cards.forEach((c) => {
        if (mine[c.id]) grid.append(cardEl(c, { small: true, count: mine[c.id] }));
        else { const d = el("div", "dcard dcard--sm dcard--locked"); d.append(el("span", "dcard__r", RAR[c.rarity]), el("span", "dcard__g", "?"), el("b", "dcard__n", "???")); grid.append(d); }
      });
      box.append(grid);
    }

    /* ---------- 퀴즈 ---------- */
    async function initQuiz() {
      const box = $("[data-play-quiz]", root);
      if (!box) return;
      const r = await api("/api/game/quiz");
      box.innerHTML = "";
      if (!r.ok) { box.append(el("p", "small", "퀴즈를 불러오지 못했어요.")); return; }
      const q = r.data;
      box.append(el("p", "play-sub", `오늘의 문제 #${q.no}`), el("p", "quiz__q", q.q));
      const opts = el("div", "quiz__opts");
      const result = el("div", "quiz__r");
      const show = (res, choice) => {
        $$("button", opts).forEach((b, i) => {
          b.disabled = true;
          if (i === res.answer) b.classList.add("right");
          else if (i === choice) b.classList.add("wrong");
        });
        result.innerHTML = "";
        result.append(el("p", res.correct ? "ok-msg" : "err-msg", res.correct ? "정답이에요." : "아쉬워요. 정답은 " + q.options[res.answer] + "예요."));
        if (res.explain) result.append(el("p", "small", res.explain));
        if (res.link) { const a = el("a", "small", "자세히 보기 →"); a.href = res.link; result.append(a); }
      };
      q.options.forEach((o, i) => {
        const b = el("button", "quiz__o", o); b.type = "button";
        b.addEventListener("click", async () => {
          if (!q.signedIn) return (location.href = loginUrl());
          $$("button", opts).forEach((x) => (x.disabled = true));
          const a = await api("/api/game/quiz", { method: "POST", body: JSON.stringify({ choice: i }) });
          if (!a.ok) { $$("button", opts).forEach((x) => (x.disabled = false)); return alert(a.data.message || "답을 보내지 못했어요."); }
          show(a.data, i);
          celebrate({ gained: a.data.gained, badges: a.data.badges, label: a.data.correct ? "퀴즈 정답" : "퀴즈 참여" });
          if (st) { st.today.quiz = a.data.correct ? "correct" : "wrong"; paintHero(); }
        });
        opts.append(b);
      });
      box.append(opts, result);
      if (q.answered) show(q.answered, q.answered.choice);
      if (!q.signedIn) box.append(el("p", "small", "로그인하면 답을 고를 수 있어요. 맞히면 5점, 틀려도 1점."));
    }

    /* ---------- 집중 타이머 ---------- */
    function initFocus() {
      const box = $("[data-play-focus]", root);
      if (!box) return;
      const KEY = "mg-focus";
      let tick = null;
      const saved = (() => { try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch { return null; } })();
      paint(saved);

      function paint(run) {
        clearInterval(tick);
        box.innerHTML = "";
        if (!st) { box.append(guestBox("25분이나 50분 동안 집중하고 끝까지 마치면 점수를 드려요.")); return; }
        if (!run) {
          box.append(el("p", "play-sub", `오늘 ${st.today.focus}번 완주 · 점수는 하루 ${st.today.focusCap}번까지`));
          const row = el("div", "chip-row");
          [25, 50].forEach((m) => {
            const b = el("button", "btn " + (m === 25 ? "btn--primary" : "btn--ghost"), `${m}분 시작`);
            b.addEventListener("click", async () => {
              b.disabled = true;
              const r = await api("/api/game/focus/start", { method: "POST", body: JSON.stringify({ minutes: m }) });
              if (!r.ok) { b.disabled = false; return alert(r.data.message || "시작하지 못했어요."); }
              const run2 = { id: r.data.id, minutes: m, start: Date.now() };
              try { localStorage.setItem(KEY, JSON.stringify(run2)); } catch {}
              paint(run2);
            });
            row.append(b);
          });
          const hint = el("p", "small", "창을 닫아도 시간이 흘러요. 다시 들어오면 이어서 볼 수 있어요."); hint.style.marginTop = "12px";
          box.append(row, hint);
          return;
        }
        const ring = el("div", "ring");
        const t = el("b", "ring__t", "");
        ring.append(t);
        const cancel = el("button", "btn btn--ghost btn--sm", "그만하기");
        cancel.addEventListener("click", () => { if (!confirm("타이머를 멈출까요? 점수는 받을 수 없어요.")) return; try { localStorage.removeItem(KEY); } catch {} paint(null); });
        box.append(el("p", "play-sub", `${run.minutes}분 집중 중`), ring, cancel);
        const total = run.minutes * 60e3;
        const upd = async () => {
          const left = Math.max(0, total - (Date.now() - run.start));
          const mm = Math.floor(left / 60e3), ss = Math.floor((left % 60e3) / 1000);
          t.textContent = `${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
          ring.style.setProperty("--p", String(1 - left / total));
          if (left <= 0) {
            clearInterval(tick);
            const r = await api("/api/game/focus/done", { method: "POST", body: JSON.stringify({ id: run.id }) });
            try { localStorage.removeItem(KEY); } catch {}
            if (r.ok) {
              st.today.focus++;
              celebrate({ gained: r.data.gained, badges: r.data.badges, label: `${run.minutes}분 집중 완주` });
              if (r.data.capped) alert("완주했어요. 오늘 받을 수 있는 타이머 점수는 다 받았어요.");
            } else alert(r.data.message || "기록하지 못했어요.");
            paint(null); paintHero();
          }
        };
        upd(); tick = setInterval(upd, 1000);
      }
    }

    /* ---------- 진행 중인 투표 ---------- */
    async function loadPolls() {
      const box = $("[data-play-polls]", root);
      if (!box) return;
      const r = await api("/api/board/list?poll=1");
      const items = (r.ok && r.data.posts || []).filter((p) => p.poll).slice(0, 4);
      box.innerHTML = "";
      if (!items.length) { box.append(el("p", "small", "지금 진행 중인 투표가 없어요. 쿠키 등급부터 직접 투표 글을 열 수 있어요.")); return; }
      const ul = el("ul", "hot-list");
      items.forEach((p) => { const li = el("li"); const a = el("a", null, p.title); a.href = "/board/" + p.id; li.append(a, el("span", "small", `댓글 ${p.comments} · ${timeAgo(p.createdAt)}`)); ul.append(li); });
      box.append(ul);
    }
  }

  /* ============================================================
     랭킹
     ============================================================ */
  const rankRoot = $("[data-rank]");
  if (rankRoot) initRank(rankRoot);

  function initRank(root) {
    const st = { period: "week", kind: "points" };
    const unit = { points: "점", checkin: "번", post: "개", liked: "개" };
    const kindName = { points: "밍글 점수", checkin: "매장 방문", post: "글 쓰기", liked: "받은 공감" };
    const h = location.hash.slice(1).split("-");
    if (["week", "month", "all"].includes(h[0])) st.period = h[0];
    if (["points", "checkin", "post", "liked"].includes(h[1])) st.kind = h[1];
    $$("[data-rk-period]", root).forEach((b) => b.addEventListener("click", () => { st.period = b.dataset.rkPeriod; load(); }));
    $$("[data-rk-kind]", root).forEach((b) => b.addEventListener("click", () => { st.kind = b.dataset.rkKind; if (st.kind !== "points" && st.period === "all") st.period = "month"; load(); }));

    async function load() {
      $$("[data-rk-period]", root).forEach((b) => { b.setAttribute("aria-selected", String(b.dataset.rkPeriod === st.period)); b.hidden = b.dataset.rkPeriod === "all" && st.kind !== "points"; });
      $$("[data-rk-kind]", root).forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.rkKind === st.kind)));
      try { history.replaceState(null, "", "#" + st.period + "-" + st.kind); } catch {}
      const list = $("[data-rk-list]", root);
      list.innerHTML = "";
      list.append(el("p", "small", "불러오는 중…"));
      const r = await api(`/api/game/rank?period=${st.period}&kind=${st.kind}`);
      list.innerHTML = "";
      if (!r.ok) { list.append(el("div", "empty", r.data.message || "랭킹을 불러오지 못했어요.")); return; }
      const d = r.data;
      $("[data-rk-range]", root).textContent = d.period === "all" ? "전체 기간 · 누적 점수" : `${d.from.replace(/-/g, ".")} ~ ${d.to.replace(/-/g, ".")} · ${kindName[d.kind]}`;
      if (!d.items.length) list.append(el("div", "empty", "아직 이 기간 기록이 없어요. 첫 번째 주인공이 되어 보세요."));
      const top = el("div", "podium");
      d.items.slice(0, 3).forEach((it) => {
        const c = el("div", "podium__it podium__it--" + it.rank);
        c.append(el("span", "podium__m", ["", "🥇", "🥈", "🥉"][it.rank]), avatarEl(it.user, "av--lg"));
        const n = el("a", "podium__n", it.user.nick); n.href = "/profile?id=" + it.user.id;
        c.append(n, gradeChip(it.user.lv, it.user.grade), el("b", "podium__v", num(it.value) + unit[d.kind]));
        top.append(c);
      });
      if (d.items.length) list.append(top);
      const ol = el("ol", "rank-list");
      d.items.slice(3).forEach((it) => {
        const li = el("li");
        li.append(el("span", "rank-list__n", String(it.rank)), whoEl(it.user), el("b", "rank-list__v", num(it.value) + unit[d.kind]));
        ol.append(li);
      });
      list.append(ol);

      const meBox = $("[data-rk-me]", root);
      const me = await authReady;
      meBox.innerHTML = "";
      if (!me) { meBox.append(el("span", null, "로그인하면 내 순위를 볼 수 있어요. ")); const a = el("a", null, "로그인"); a.href = loginUrl(); meBox.append(a); }
      else if (d.me && d.me.hidden) meBox.textContent = "랭킹에 이름을 숨겨 두셨어요. 마이 밍글 → 설정에서 바꿀 수 있어요.";
      else if (d.me && d.me.rank) meBox.textContent = `${me.nickname}님은 ${num(d.me.rank)}위 · ${num(d.me.value)}${unit[d.kind]}`;
      else meBox.textContent = `${me.nickname}님은 아직 이 기간 기록이 없어요.`;

      const hall = $("[data-rk-hall]", root);
      hall.innerHTML = "";
      if (!d.hall.length) hall.append(el("p", "small", `${d.hallGrade} 등급에 오른 이웃이 나오면 여기에 이름이 새겨져요.`));
      else { const w = el("div", "hall"); d.hall.forEach((u) => w.append(whoEl(u))); hall.append(w); }
    }
    load();
  }

  /* ============================================================
     회원 프로필
     ============================================================ */
  const prof = $("[data-profile]");
  if (prof) initProfile(prof);

  async function initProfile(root) {
    const id = new URLSearchParams(location.search).get("id") || "";
    const me = await authReady;
    const target = id || (me && me.id);
    if (!target) { root.innerHTML = ""; root.append(el("div", "empty", "어떤 회원의 프로필인지 알 수 없어요.")); return; }
    const r = await api("/api/game/profile?id=" + encodeURIComponent(target));
    root.innerHTML = "";
    if (!r.ok) { root.append(el("div", "empty", r.data.message || "프로필을 불러오지 못했어요.")); return; }
    const d = r.data;
    document.title = d.user.nick + "님의 프로필 | 밍글";
    const card = el("section", "pcard");
    if (d.user.color) card.style.background = d.user.color;
    card.append(avatarEl(d.user, "av--xl"));
    const info = el("div", "pcard__i");
    const h = el("h1", null, d.user.nick);
    info.append(h, gradeChip(d.user.lv, d.user.grade));
    if (d.user.host) info.append(el("span", "gchip gchip--host", "호스트"));
    if (d.user.bio) info.append(el("p", "pcard__bio", d.user.bio));
    if (d.user.interests.length) { const row = el("div", "chip-row"); d.user.interests.forEach((t) => row.append(el("span", "chip chip--static", t))); info.append(row); }
    info.append(el("p", "small", `${num(d.user.points)}점 · ${new Date(d.user.joinedAt).toLocaleDateString("ko-KR", { year: "numeric", month: "long" })} 가입`));
    if (d.user.mine) { const a = el("a", "btn btn--ghost btn--sm", "프로필 꾸미기"); a.href = "/account/me#settings"; info.append(a); }
    card.append(info);
    root.append(card);

    const stats = el("div", "pstats");
    [["글", d.stats.posts], ["댓글", d.stats.comments], ["받은 공감", d.stats.liked], ["디저트 카드", `${d.stats.cards}/${d.stats.cardsTotal}`], ["최고 연속 출석", d.user.bestStreak + "일"]]
      .forEach(([k, v]) => { const s = el("div"); s.append(el("b", null, typeof v === "number" ? num(v) : v), el("span", null, k)); stats.append(s); });
    root.append(stats);

    const bsec = el("section", "psec");
    bsec.append(el("h2", null, `뱃지 ${d.badges.length}개`));
    const owned = new Map(d.badges.map((b) => [b.id, b.at]));
    const grid = el("div", "badges");
    const order = [...d.badgeMain, ...d.badges.map((b) => b.id).filter((x) => !d.badgeMain.includes(x))];
    order.forEach((bid) => { const b = G.badges.find((x) => x.id === bid); if (b) grid.append(badgeEl(b, owned.get(bid), d.badgeMain.includes(bid))); });
    if (!order.length) grid.append(el("p", "small", "아직 받은 뱃지가 없어요."));
    bsec.append(grid);
    root.append(bsec);

    const psec = el("section", "psec");
    psec.append(el("h2", null, "최근 쓴 글"));
    if (!d.posts.length) psec.append(el("p", "small", "아직 쓴 글이 없어요."));
    else {
      const ul = el("ul", "hot-list");
      d.posts.forEach((p) => {
        const li = el("li"); const a = el("a", null, p.title); a.href = "/board/" + p.id;
        li.append(el("span", "btag", (G.boards.find((b) => b.key === p.board) || {}).name || ""), a, el("span", "small", `공감 ${p.likes} · 댓글 ${p.comments} · ${timeAgo(p.createdAt)}`));
        ul.append(li);
      });
      psec.append(ul);
    }
    root.append(psec);
  }

  function badgeEl(b, at, main) {
    const d = el("div", "badge-it badge-it--t" + (b.tier || 1) + (at ? "" : " locked") + (main ? " main" : ""));
    d.append(el("span", "badge-it__g", b.glyph), el("b", null, b.name), el("span", "badge-it__d", b.desc));
    if (at) d.append(el("span", "badge-it__at", new Date(at).toLocaleDateString("ko-KR")));
    return d;
  }
  M.ui.badgeEl = badgeEl;

  /* ============================================================
     등급 안내 — 관리자가 바꾼 점수를 반영합니다
     ============================================================ */
  const lv = $("[data-levels]");
  if (lv) (async () => {
    const r = await api("/api/game/config");
    if (!r.ok) return;
    r.data.rules.forEach((x) => { $$(`[data-rule-amount="${x.key}"]`, lv).forEach((n) => (n.textContent = x.key === "draw" ? `${r.data.draw.common}~${r.data.draw.legend}` : x.key === "focus" ? "3·6" : String(x.amount))); $$(`[data-rule-cap="${x.key}"]`, lv).forEach((n) => (n.textContent = x.cap ? `하루 ${x.cap}번` : x.once ? "한 번" : "")); });
    r.data.grades.forEach((g) => {
      $$(`[data-grade-min="${g.lv}"]`, lv).forEach((n) => (n.textContent = num(g.min) + "점"));
      $$(`[data-grade-perk="${g.lv}"]`, lv).forEach((n) => { n.textContent = g.perkText || ""; n.hidden = !g.perkText; });
    });
    const me = await authReady;
    if (me) { const box = $("[data-levels-me]", lv); if (box) { box.hidden = false; box.textContent = `${me.nickname}님은 지금 Lv.${me.lv} ${me.gradeName} · ${num(me.points)}점이에요.`; } }
  })();
})();
