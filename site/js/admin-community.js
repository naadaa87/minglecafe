/* ============================================================
   관리자 — 회원 관리 · 게시판 관리 · 등급·점수·뱃지
   서버: /api/cadmin/*  (로그인은 기존 관리자 PIN)
   admin.js 가 맨 끝에서 setupCommunity(...) 를 부릅니다.
   ============================================================ */
export function setupCommunity(ctx) {
  const { api, post, loaders, loaded, toast, el, $, $$, kst, ago, TITLES } = ctx;
  const G = window.MINGLE_GAME || { badges: [], boards: [], grades: [] };
  const num = (n) => Number(n || 0).toLocaleString("ko-KR");
  const boardName = (k) => (G.boards.find((b) => b.key === k) || {}).name || k;
  const PROV = { email: "이메일", kakao: "카카오", google: "구글" };

  Object.assign(TITLES, { members: "회원 관리", board: "게시판 관리", game: "등급 · 점수 · 뱃지" });

  const av = (u) => { const s = el("span", "c-av", (u && u.avatar) || ((u && u.nick) || "?").slice(0, 1)); if (u && u.color) s.style.background = u.color; return s; };
  const gchip = (u) => el("span", "c-g c-g--" + (u.lv || 1), `Lv.${u.lv || 1} ${u.grade || ""}`);
  const btn = (label, cls, fn) => { const b = el("button", cls || "chip", label); b.type = "button"; if (fn) b.addEventListener("click", fn); return b; };

  /* ============================================================
     회원 관리
     ============================================================ */
  const mState = { q: "", sort: "points", status: "", page: 1 };
  loaders.members = async function () {
    const root = $("[data-c-members]");
    if (!root.dataset.ready) {
      root.dataset.ready = "1";
      const f = $("[data-c-msearch]");
      f.addEventListener("submit", (e) => { e.preventDefault(); mState.q = $("input", f).value.trim(); mState.page = 1; listMembers(); });
      $("[data-c-msort]").addEventListener("change", (e) => { mState.sort = e.target.value; mState.page = 1; listMembers(); });
      $("[data-c-mstatus]").addEventListener("change", (e) => { mState.status = e.target.value; mState.page = 1; listMembers(); });
      $("[data-c-mback]").addEventListener("click", () => { $("[data-c-mdetail]").hidden = true; $("[data-c-mlist-wrap]").hidden = false; });
    }
    listMembers();
  };

  async function listMembers() {
    const box = $("[data-c-mlist]");
    box.innerHTML = "";
    box.append(el("p", "small", "불러오는 중…"));
    const q = new URLSearchParams({ q: mState.q, sort: mState.sort, status: mState.status, page: String(mState.page) });
    const { ok, data } = await api("/api/cadmin/members?" + q);
    box.innerHTML = "";
    if (!ok) return box.append(el("div", "adm-empty", data.message || "불러오지 못했어요."));
    $("[data-c-mcount]").textContent = `${num(data.total)}명`;
    if (!data.items.length) return box.append(el("div", "adm-empty", "조건에 맞는 회원이 없어요."));
    for (const u of data.items) {
      const row = el("button", "c-mrow");
      row.type = "button";
      const who = el("span", "c-who");
      who.append(av(u));
      const t = el("span", "c-who__t");
      t.append(el("b", null, u.nick), gchip(u));
      if (u.role === "host") t.append(el("span", "st st--published", "호스트"));
      if (u.status === "suspended") t.append(el("span", "st st--hidden", "활동 정지"));
      who.append(t);
      const meta = el("span", "c-mrow__meta", `${num(u.points)}점 · 글 ${u.posts} · 댓글 ${u.comments} · 뱃지 ${u.badges} · 도장 ${u.checkins} · ${PROV[u.provider] || u.provider} · 가입 ${kst(u.createdAt, false)} · 최근 ${ago(u.lastSeen)}`);
      row.append(who, meta);
      row.addEventListener("click", () => openMember(u.id));
      box.append(row);
    }
    const pager = el("div", "adm-actions");
    if (mState.page > 1) pager.append(btn("← 이전", "btn btn--ghost btn--sm", () => { mState.page--; listMembers(); }));
    if (data.hasMore) pager.append(btn("다음 →", "btn btn--ghost btn--sm", () => { mState.page++; listMembers(); }));
    box.append(pager);
  }

  async function openMember(id) {
    $("[data-c-mlist-wrap]").hidden = true;
    const wrap = $("[data-c-mdetail]");
    wrap.hidden = false;
    const box = $("[data-c-mbody]", wrap);
    box.innerHTML = "";
    box.append(el("p", "small", "불러오는 중…"));
    const { ok, data } = await api("/api/cadmin/member?id=" + encodeURIComponent(id));
    box.innerHTML = "";
    if (!ok) return box.append(el("div", "adm-empty", data.message || "불러오지 못했어요."));
    const u = data.user;
    window.scrollTo({ top: 0 });

    const head = el("div", "c-mhead");
    head.append(av(u));
    const t = el("div");
    const h = el("h2", null, u.nick); h.append(" ", gchip(u));
    t.append(h);
    t.append(el("p", "small", `${num(u.points)}점 · ${u.email || "이메일 없음"} · ${data.identities.map((x) => PROV[x.provider]).join("·") || PROV[u.provider] || ""} · 가입 ${kst(u.createdAt)} · 최근 접속 ${ago(u.lastSeen)}`));
    t.append(el("p", "small", `연속 출석 ${u.streak}일 (최고 ${u.bestStreak}일) · 매장 도장 ${u.checkins}개${u.lastCheckin ? " · 최근 " + u.lastCheckin : ""} · 소식 수신 ${u.marketing ? "동의" : "안 함"}${u.rankHidden ? " · 랭킹 숨김" : ""}`));
    if (u.bio) t.append(el("p", null, "“" + u.bio + "”"));
    if (u.status === "suspended") t.append(el("p", "err-msg", `활동 정지 중${u.suspendedUntil ? " · " + kst(u.suspendedUntil, false) + "까지" : " · 기한 없음"}${u.statusMemo ? " · " + u.statusMemo : ""}`));
    if (u.deleted) t.append(el("p", "err-msg", "탈퇴한 회원이에요."));
    const pl = el("a", "small", "공개 프로필 열기 ↗"); pl.href = "/profile?id=" + u.id; pl.target = "_blank";
    t.append(pl);
    head.append(t);
    box.append(head);

    const grid = el("div", "adm-grid2");
    /* 점수 */
    const c1 = el("div", "adm-card");
    c1.append(el("h3", null, "점수 지급 · 차감"));
    const amt = el("input", "adm-input"); amt.type = "number"; amt.placeholder = "예: 50 또는 -30";
    const memo = el("input", "adm-input"); memo.placeholder = "이유 (회원에게도 보여요)"; memo.maxLength = 80;
    const go = btn("적용", "btn btn--primary btn--sm", async () => {
      const r = await post("/api/cadmin/member/points", { id: u.id, amount: Number(amt.value), memo: memo.value });
      toast(r.ok ? `적용했어요. 지금 ${num(r.data.points)}점` : r.data.message || "적용하지 못했어요.", !r.ok);
      if (r.ok) openMember(u.id);
    });
    c1.append(el("div", "c-form", null), amt, memo, go);
    /* 상태 */
    const c2 = el("div", "adm-card");
    c2.append(el("h3", null, "활동 제한 · 역할"));
    if (u.status === "suspended") {
      const rel = el("input", "adm-input"); rel.placeholder = "메모 (선택)";
      c2.append(rel, btn("활동 제한 풀기", "btn btn--primary btn--sm", async () => {
        const r = await post("/api/cadmin/member/status", { id: u.id, status: "active", memo: rel.value });
        toast(r.ok ? "풀었어요." : r.data.message || "처리하지 못했어요.", !r.ok); if (r.ok) openMember(u.id);
      }));
    } else {
      const days = el("select", "adm-input");
      [[1, "1일"], [3, "3일"], [7, "7일"], [30, "30일"], [0, "기한 없음"]].forEach(([v, l]) => { const o = el("option", null, l); o.value = v; days.append(o); });
      days.value = "7";
      const why = el("input", "adm-input"); why.placeholder = "사유 (회원에게 보여요)"; why.maxLength = 120;
      c2.append(days, why, btn("글·댓글·모임 제한하기", "btn btn--sm adm-danger", async () => {
        if (!confirm(`${u.nick}님의 커뮤니티 활동을 제한할까요? 로그인과 글 읽기는 그대로 돼요.`)) return;
        const r = await post("/api/cadmin/member/status", { id: u.id, status: "suspended", days: Number(days.value), memo: why.value });
        toast(r.ok ? "제한했어요." : r.data.message || "처리하지 못했어요.", !r.ok); if (r.ok) openMember(u.id);
      }));
    }
    const role = el("select", "adm-input");
    [["member", "일반 회원"], ["host", "호스트 (모임 바로 공개)"]].forEach(([v, l]) => { const o = el("option", null, l); o.value = v; role.append(o); });
    role.value = u.role;
    c2.append(el("p", "adm-label", "역할"), role, btn("역할 저장", "btn btn--ghost btn--sm", async () => {
      const r = await post("/api/cadmin/member/role", { id: u.id, role: role.value, level: u.level });
      toast(r.ok ? "저장했어요." : r.data.message || "저장하지 못했어요.", !r.ok);
    }));
    grid.append(c1, c2);
    box.append(grid);

    const grid2 = el("div", "adm-grid2");
    /* 뱃지 */
    const c3 = el("div", "adm-card");
    c3.append(el("h3", null, `뱃지 ${data.badges.length}개`));
    const have = new Set(data.badges.map((b) => b.id));
    const bl = el("div", "c-badges");
    data.badges.forEach((b) => {
      const it = el("span", "c-badge", `${b.glyph} ${b.name}`);
      it.title = `${kst(b.at)}${b.memo ? " · " + b.memo : ""}`;
      it.append(btn("×", "c-badge__x", async () => {
        if (!confirm(`「${b.name}」 뱃지를 회수할까요?`)) return;
        const r = await post("/api/cadmin/member/badge", { id: u.id, badge: b.id, remove: true });
        toast(r.ok ? "회수했어요." : "회수하지 못했어요.", !r.ok); if (r.ok) openMember(u.id);
      }));
      bl.append(it);
    });
    c3.append(bl);
    const sel = el("select", "adm-input");
    G.badges.filter((b) => !have.has(b.id)).sort((a, b) => (b.special ? 1 : 0) - (a.special ? 1 : 0)).forEach((b) => {
      const o = el("option", null, `${b.glyph} ${b.name}${b.special ? " (운영팀 전용)" : ""}`); o.value = b.id; sel.append(o);
    });
    const bm = el("input", "adm-input"); bm.placeholder = "메모 (선택)";
    c3.append(el("p", "adm-label", "뱃지 주기"), sel, bm, btn("뱃지 주기", "btn btn--ghost btn--sm", async () => {
      const r = await post("/api/cadmin/member/badge", { id: u.id, badge: sel.value, memo: bm.value });
      toast(r.ok ? (r.data.already ? "이미 가진 뱃지예요." : "뱃지를 드렸어요. 보너스 점수도 함께 들어가요.") : "주지 못했어요.", !r.ok); if (r.ok) openMember(u.id);
    }));
    /* 알림 */
    const c4 = el("div", "adm-card");
    c4.append(el("h3", null, "운영팀 알림 보내기"), el("p", "small", "회원의 알림함에 ‘운영팀:’으로 시작하는 알림이 들어가요. 이메일이나 문자는 보내지 않아요."));
    const msg = el("textarea", "adm-input"); msg.maxLength = 180; msg.rows = 3; msg.placeholder = "예: 분실물 글에 남기신 물건, 매장 카운터 옆 보관함에 있어요.";
    c4.append(msg, btn("보내기", "btn btn--ghost btn--sm", async () => {
      const r = await post("/api/cadmin/member/message", { id: u.id, text: msg.value });
      toast(r.ok ? "보냈어요." : r.data.message || "보내지 못했어요.", !r.ok); if (r.ok) msg.value = "";
    }));
    grid2.append(c3, c4);
    box.append(grid2);

    /* 기록 */
    const grid3 = el("div", "adm-grid2");
    const c5 = el("div", "adm-card");
    c5.append(el("h3", null, "최근 점수 기록"));
    const ul = el("ul", "c-log");
    data.points.forEach((p) => { const li = el("li"); li.append(el("span", null, p.memo || p.label), el("time", null, kst(p.at)), el("b", p.amount > 0 ? "plus" : "minus", (p.amount > 0 ? "+" : "") + p.amount)); ul.append(li); });
    if (!data.points.length) ul.append(el("li", "small", "기록이 없어요."));
    c5.append(ul);
    const c6 = el("div", "adm-card");
    c6.append(el("h3", null, "최근 글 · 댓글"));
    const ul2 = el("ul", "c-log");
    data.posts.forEach((p) => { const li = el("li"); const a = el("a", null, `[${boardName(p.board)}] ${p.title}`); a.href = "/board/" + p.id; a.target = "_blank"; li.append(a, el("span", "small", `${kst(p.at, false)} · 공감 ${p.likes}${p.hidden ? " · 가려짐" : ""}${p.deleted ? " · 삭제됨" : ""}`)); ul2.append(li); });
    data.comments.forEach((c) => { const li = el("li"); const a = el("a", null, "💬 " + (c.body.length > 40 ? c.body.slice(0, 39) + "…" : c.body)); a.href = `/board/${c.postId}#c-${c.id}`; a.target = "_blank"; li.append(a, el("span", "small", `${kst(c.at, false)}${c.hidden ? " · 가려짐" : ""}${c.deleted ? " · 삭제됨" : ""}`)); ul2.append(li); });
    if (!data.posts.length && !data.comments.length) ul2.append(el("li", "small", "쓴 글이 없어요."));
    c6.append(ul2);
    if (data.reports.length) {
      c6.append(el("h3", null, `이 회원 관련 신고 ${data.reports.length}건`));
      data.reports.forEach((r) => c6.append(el("p", "small", `${kst(r.created_at, false)} · ${r.reason} · ${r.state === "open" ? "처리 전" : "처리 완료"}`)));
    }
    grid3.append(c5, c6);
    box.append(grid3);
  }

  /* ============================================================
     게시판 관리
     ============================================================ */
  const pState = { board: "", state: "all", q: "", page: 1 };
  loaders.board = async function () {
    const sel = $("[data-c-pboard]");
    if (!sel.dataset.ready) {
      sel.dataset.ready = "1";
      G.boards.forEach((b) => { const o = el("option", null, b.name); o.value = b.key; sel.append(o); const o2 = o.cloneNode(true); $("[data-c-nboard]").append(o2); });
      $("[data-c-nboard]").value = "notice";
      sel.addEventListener("change", () => { pState.board = sel.value; pState.page = 1; listPosts(); });
      $("[data-c-pstate]").addEventListener("change", (e) => { pState.state = e.target.value; pState.page = 1; listPosts(); });
      $("[data-c-psearch]").addEventListener("submit", (e) => { e.preventDefault(); pState.q = $("input", e.target).value.trim(); pState.page = 1; listPosts(); });
      $("[data-c-csearch]").addEventListener("submit", (e) => { e.preventDefault(); listComments($("input", e.target).value.trim(), $("[data-c-cstate]").value); });
      $("[data-c-notice]").addEventListener("submit", saveNotice);
      $("[data-c-banned-save]").addEventListener("click", saveBanned);
      $("[data-c-legacy-go]").addEventListener("click", migrate);
    }
    listPosts();
  };
  loaders["board:posts"] = () => listPosts();
  loaders["board:comments"] = () => listComments("", $("[data-c-cstate]").value);
  loaders["board:tools"] = async () => {
    const [g, l] = await Promise.all([api("/api/cadmin/game"), api("/api/cadmin/legacy")]);
    if (g.ok) $("[data-c-banned]").value = (g.data.config.banned || []).join("\n");
    if (l.ok) $("[data-c-legacy]").textContent = `예전 게시판(KV)에 글 ${num(l.data.posts)}개가 있고, 지금까지 ${num(l.data.moved)}개를 새 게시판으로 옮겼어요.`;
  };

  async function listPosts() {
    const box = $("[data-c-plist]");
    box.innerHTML = "";
    box.append(el("p", "small", "불러오는 중…"));
    const q = new URLSearchParams({ board: pState.board, state: pState.state, q: pState.q, page: String(pState.page) });
    const { ok, data } = await api("/api/cadmin/posts?" + q);
    box.innerHTML = "";
    if (!ok) return box.append(el("div", "adm-empty", data.message || "불러오지 못했어요."));
    if (!data.items.length) return box.append(el("div", "adm-empty", "조건에 맞는 글이 없어요."));
    for (const p of data.items) {
      const c = el("article", "adm-item" + (p.hidden || p.deleted ? " adm-item--muted" : ""));
      const top = el("div", "adm-item__top");
      top.append(el("span", "st st--published", boardName(p.board)));
      if (p.pinned) top.append(el("span", "st st--meeting", "고정"));
      if (p.hidden) top.append(el("span", "st st--hidden", "가려짐"));
      if (p.deleted) top.append(el("span", "st st--dropped", "삭제됨"));
      if (p.reports) top.append(el("span", "st st--open", `신고 ${p.reports}`));
      if (p.legacy) top.append(el("span", "st st--draft", "예전 글"));
      const a = el("a", null, p.title); a.href = "/board/" + p.id; a.target = "_blank";
      top.append(a);
      c.append(top, el("div", "adm-item__meta", `${p.staff ? "밍글 운영팀" : p.nick} · ${kst(p.at)} · 공감 ${p.likes} · 댓글 ${p.comments} · 조회 ${p.views}${p.images ? " · 사진 " + p.images : ""}${p.poll ? " · 투표" : ""}`));
      if (p.excerpt) c.append(el("div", "adm-item__body small", p.excerpt));
      const acts = el("div", "adm-item__acts");
      const set = async (body, msg2) => { const r = await post("/api/cadmin/post/set", { id: p.id, ...body }); toast(r.ok ? msg2 : r.data.message || "처리하지 못했어요.", !r.ok); listPosts(); };
      if (!p.deleted) {
        acts.append(btn(p.pinned ? "고정 풀기" : "맨 위 고정", "chip", () => set({ pinned: !p.pinned }, p.pinned ? "고정을 풀었어요." : "맨 위에 고정했어요.")));
        acts.append(btn(p.hidden ? "다시 보이기" : "가리기", "chip", () => set({ hidden: !p.hidden, resolveReports: true }, p.hidden ? "다시 보이게 했어요." : "가렸어요. 작성자에게 알림이 가요.")));
        const mv = el("select", "chip");
        G.boards.forEach((b) => { const o = el("option", null, "→ " + b.name); o.value = b.key; mv.append(o); });
        mv.value = p.board;
        mv.addEventListener("change", () => set({ board: mv.value }, "게시판을 옮겼어요."));
        acts.append(mv);
        if (p.staff) acts.append(btn("고치기", "chip", () => editNotice(p.id)));
        if (p.userId && !p.staff) acts.append(btn("작성자 보기", "chip", () => { ctx.go("members"); openMember(p.userId); }));
        acts.append(btn("삭제", "chip adm-danger", async () => {
          if (!confirm("이 글을 삭제할까요? 작성자가 받은 글 점수도 회수돼요.")) return;
          const r = await post("/api/cadmin/post/delete", { id: p.id });
          toast(r.ok ? "삭제했어요." : "삭제하지 못했어요.", !r.ok); listPosts();
        }));
      } else {
        acts.append(btn("되살리기", "chip", async () => { const r = await post("/api/cadmin/post/delete", { id: p.id, restore: true }); toast(r.ok ? "되살렸어요." : "되살리지 못했어요.", !r.ok); listPosts(); }));
      }
      c.append(acts);
      box.append(c);
    }
    const pager = el("div", "adm-actions");
    if (pState.page > 1) pager.append(btn("← 이전", "btn btn--ghost btn--sm", () => { pState.page--; listPosts(); }));
    if (data.hasMore) pager.append(btn("다음 →", "btn btn--ghost btn--sm", () => { pState.page++; listPosts(); }));
    box.append(pager);
  }

  async function listComments(q, state) {
    const box = $("[data-c-clist]");
    box.innerHTML = "";
    const { ok, data } = await api("/api/cadmin/comments?" + new URLSearchParams({ q: q || "", state: state || "" }));
    if (!ok) return box.append(el("div", "adm-empty", data.message || "불러오지 못했어요."));
    if (!data.items.length) return box.append(el("div", "adm-empty", "댓글이 없어요."));
    for (const c of data.items) {
      const it = el("article", "adm-item" + (c.hidden || c.deleted ? " adm-item--muted" : ""));
      const top = el("div", "adm-item__top");
      if (c.hidden) top.append(el("span", "st st--hidden", "가려짐"));
      if (c.deleted) top.append(el("span", "st st--dropped", "삭제됨"));
      if (c.reports) top.append(el("span", "st st--open", `신고 ${c.reports}`));
      top.append(el("b", null, c.nick));
      const a = el("a", "small", "「" + c.postTitle + "」"); a.href = `/board/${c.postId}#c-${c.id}`; a.target = "_blank";
      top.append(a);
      it.append(top, el("div", "adm-item__body", c.body), el("div", "adm-item__meta", `${kst(c.at)} · 공감 ${c.likes}`));
      if (!c.deleted) {
        const acts = el("div", "adm-item__acts");
        acts.append(btn(c.hidden ? "다시 보이기" : "가리기", "chip", async () => {
          const r = await post("/api/cadmin/comment/set", { id: c.id, hidden: !c.hidden });
          toast(r.ok ? "처리했어요." : "처리하지 못했어요.", !r.ok); listComments(q, state);
        }));
        it.append(acts);
      }
      box.append(it);
    }
  }

  let editingNotice = null;
  async function editNotice(id) {
    const { ok, data } = await api("/api/board/post?id=" + encodeURIComponent(id));
    if (!ok) return toast("글을 불러오지 못했어요.", true);
    editingNotice = id;
    const f = $("[data-c-notice]");
    $("[data-c-nboard]").value = data.post.board;
    f.title.value = data.post.title;
    f.body.value = data.post.body;
    f.pinned.checked = data.post.pinned;
    f.poll.value = ""; f.poll.disabled = true;
    $("[data-c-nmode]").textContent = "운영팀 글 고치는 중";
    const tab = $('[data-view="board"] [data-sub="notice"]'); if (tab) tab.click();
  }
  async function saveNotice(e) {
    e.preventDefault();
    const f = e.target;
    const poll = String(f.poll.value || "").split("\n").map((x) => x.trim()).filter(Boolean);
    const r = await post("/api/cadmin/notice", { id: editingNotice, board: $("[data-c-nboard]").value, title: f.title.value, body: f.body.value, pinned: f.pinned.checked, poll });
    toast(r.ok ? (editingNotice ? "고쳤어요." : "올렸어요.") : r.data.message || "올리지 못했어요.", !r.ok);
    if (r.ok) {
      const a = $("[data-c-nlink]"); a.hidden = false; a.href = "/board/" + r.data.id;
      editingNotice = null; f.reset(); f.poll.disabled = false; $("[data-c-nmode]").textContent = "새 글";
    }
  }
  async function saveBanned() {
    const g = await api("/api/cadmin/game");
    if (!g.ok) return toast("설정을 불러오지 못했어요.", true);
    const raw = g.data.raw || {};
    const r = await post("/api/cadmin/game", { ...raw, banned: $("[data-c-banned]").value });
    toast(r.ok ? "금지어를 저장했어요." : r.data.message || "저장하지 못했어요.", !r.ok);
  }
  async function migrate() {
    if (!confirm("예전 밍글보드(KV)의 글과 댓글을 새 게시판으로 옮길까요? 이미 옮긴 글은 다시 옮기지 않고, 예전 데이터는 지우지 않아요.")) return;
    const b = $("[data-c-legacy-go]"); b.disabled = true; b.textContent = "옮기는 중…";
    const r = await post("/api/cadmin/legacy/migrate", {});
    b.disabled = false; b.textContent = "새 게시판으로 옮기기";
    toast(r.ok ? `글 ${r.data.posts}개, 댓글 ${r.data.comments}개를 옮겼어요.` : r.data.message || "옮기지 못했어요.", !r.ok);
    loaders["board:tools"]();
  }

  /* ============================================================
     등급 · 점수 · 뱃지
     ============================================================ */
  let GAME = null;
  loaders.game = async function () { loaders["game:overview"](); };

  loaders["game:overview"] = async function () {
    const box = $("[data-c-gover]");
    const { ok, data } = await api("/api/cadmin/overview");
    box.innerHTML = "";
    if (!ok) return box.append(el("div", "adm-empty", data.message || "불러오지 못했어요."));
    const k = el("div", "adm-kpis");
    [["오늘 가입", data.signups], ["오늘 글", data.posts], ["오늘 댓글", data.comments], ["오늘 공감", data.likes], ["오늘 활동 회원", data.active], ["전체 회원", data.members], ["가려진 글", data.hidden], ["처리 안 한 신고", data.reportsOpen, data.reportsOpen > 0]]
      .forEach(([l, n, hot]) => { const d = el("div", "adm-kpi" + (hot ? " adm-kpi--hot" : "")); d.append(el("b", null, num(n)), el("span", null, l)); k.append(d); });
    box.append(k);
    const grid = el("div", "adm-grid2");
    const c1 = el("div", "adm-card");
    c1.append(el("h3", null, "등급별 회원 수"));
    const max = Math.max(1, ...data.grades.map((g) => g.count));
    data.grades.forEach((g) => {
      const row = el("div", "c-bar");
      const f = el("span", "c-bar__f"); f.style.width = Math.round((g.count / max) * 100) + "%";
      row.append(el("span", "c-bar__l", `Lv.${g.lv} ${g.name}`), el("span", "c-bar__t"), el("b", null, num(g.count) + "명"));
      row.children[1].append(f);
      c1.append(row);
    });
    const c2 = el("div", "adm-card");
    c2.append(el("h3", null, "이번 주 점수 TOP 5"));
    if (!data.week.length) c2.append(el("p", "small", "이번 주 점수 기록이 아직 없어요."));
    data.week.forEach((u, i) => { const row = el("div", "c-who"); row.append(el("b", "c-rank", String(i + 1)), av(u), el("span", null, u.nick), gchip(u), el("b", "c-val", num(u.value) + "점")); c2.append(row); });
    grid.append(c1, c2);
    box.append(grid);
  };

  async function loadGame() { const r = await api("/api/cadmin/game"); if (r.ok) GAME = r.data; return GAME; }

  loaders["game:rules"] = async function () {
    const g = await loadGame();
    const box = $("[data-c-rules]");
    box.innerHTML = "";
    if (!g) return box.append(el("div", "adm-empty", "불러오지 못했어요."));
    const tbl = el("table", "adm-table");
    tbl.innerHTML = "<thead><tr><th>규칙</th><th>점수</th><th>하루 최대</th><th>끄기</th></tr></thead>";
    const tb = el("tbody");
    Object.entries(g.config.rules).filter(([k, r]) => !r.hidden).forEach(([k, r]) => {
      const tr = el("tr");
      tr.dataset.rule = k;
      const a = el("input", "adm-input"); a.type = "number"; a.min = 0; a.value = r.amount; a.style.maxWidth = "90px";
      const c = el("input", "adm-input"); c.type = "number"; c.min = 0; c.value = r.cap || 0; c.style.maxWidth = "80px"; c.disabled = !!r.once;
      const off = el("input"); off.type = "checkbox"; off.checked = !!r.off;
      const td = (n) => { const x = el("td"); x.append(n); return x; };
      tr.append(el("th", null, r.label + (r.once ? " (한 번)" : "")), td(a), td(c), td(off));
      tb.append(tr);
    });
    tbl.append(tb);
    box.append(el("div", "adm-tablewrap"), el("p", "small", "하루 최대 0은 제한 없음이에요. 디저트 뽑기·집중 타이머 점수는 아래에서 따로 정해요."));
    box.firstChild.append(tbl);
    const dr = el("div", "adm-row");
    ["common", "rare", "legend"].forEach((k) => {
      const lab = el("label", "adm-label", { common: "뽑기 일반 카드", rare: "뽑기 레어 카드", legend: "뽑기 전설 카드" }[k]);
      const i = el("input", "adm-input"); i.type = "number"; i.min = 0; i.value = g.config.draw[k]; i.dataset.draw = k;
      const w = el("div"); w.append(lab, i); dr.append(w);
    });
    box.append(dr);
  };

  loaders["game:grades"] = async function () {
    const g = GAME || (await loadGame());
    const box = $("[data-c-grades]");
    box.innerHTML = "";
    if (!g) return box.append(el("div", "adm-empty", "불러오지 못했어요."));
    g.config.grades.forEach((gr) => {
      const row = el("div", "c-grade");
      row.dataset.lv = gr.lv;
      const min = el("input", "adm-input"); min.type = "number"; min.value = gr.min; min.disabled = gr.lv === 1; min.dataset.min = "1";
      const perk = el("input", "adm-input"); perk.maxLength = 120; perk.value = gr.perkText || ""; perk.placeholder = "매장 혜택 문구 (선택) · 예: 매달 첫 방문 때 구움과자 하나"; perk.dataset.perk = "1";
      row.append(el("b", null, `${gr.glyph} Lv.${gr.lv} ${gr.name}`), min, perk);
      box.append(row);
    });
  };

  async function saveGame() {
    const g = GAME || (await loadGame());
    const rules = {};
    $$("[data-c-rules] tr[data-rule]").forEach((tr) => {
      const [a, c] = $$("input.adm-input", tr);
      rules[tr.dataset.rule] = { amount: a.value, cap: c.value, off: $("input[type=checkbox]", tr).checked };
    });
    const draw = {};
    $$("[data-c-rules] [data-draw]").forEach((i) => (draw[i.dataset.draw] = i.value));
    const grades = {};
    $$("[data-c-grades] [data-lv]").forEach((row) => { grades[row.dataset.lv] = { min: $("[data-min]", row).value, perkText: $("[data-perk]", row).value }; });
    const raw = (g && g.raw) || {};
    const body = {
      rules: Object.keys(rules).length ? rules : raw.rules || {},
      draw: Object.keys(draw).length ? draw : raw.draw || {},
      grades: Object.keys(grades).length ? grades : raw.grades || {},
      banned: raw.banned || [],
    };
    const r = await post("/api/cadmin/game", body);
    toast(r.ok ? "저장했어요. 1분 안에 홈페이지에 반영돼요." : r.data.message || "저장하지 못했어요.", !r.ok);
    if (r.ok) { GAME = null; await loadGame(); }
  }
  $$("[data-c-game-save]").forEach((b) => b.addEventListener("click", saveGame));

  /* 퀴즈 */
  let QUIZ = [];
  loaders["game:quiz"] = async function () {
    const r = await api("/api/cadmin/quiz");
    QUIZ = (r.ok && r.data.items) || [];
    $("[data-c-qinfo]").textContent = r.ok ? `${QUIZ.length}문제 · ${r.data.custom ? "운영팀이 고친 목록" : "기본 문제"} · 날마다 순서대로 한 문제씩 나와요.` : "";
    paintQuiz();
  };
  function paintQuiz() {
    const box = $("[data-c-quiz]");
    box.innerHTML = "";
    QUIZ.forEach((q, i) => {
      const c = el("details", "c-q");
      const s = el("summary", null, `${i + 1}. ${q.q}`);
      c.append(s);
      const qi = el("input", "adm-input"); qi.value = q.q; qi.maxLength = 120; qi.addEventListener("input", () => { q.q = qi.value; s.textContent = `${i + 1}. ${qi.value}`; });
      c.append(el("p", "adm-label", "문제"), qi, el("p", "adm-label", "보기 (정답에 표시)"));
      for (let k = 0; k < 4; k++) {
        const row = el("label", "c-q__o");
        const rd = el("input"); rd.type = "radio"; rd.name = "qa" + i; rd.checked = q.a === k; rd.addEventListener("change", () => (q.a = k));
        const oi = el("input", "adm-input"); oi.value = q.o[k] || ""; oi.maxLength = 60; oi.placeholder = `보기 ${k + 1}${k > 1 ? " (선택)" : ""}`;
        oi.addEventListener("input", () => { q.o[k] = oi.value; });
        row.append(rd, oi); c.append(row);
      }
      const ei = el("input", "adm-input"); ei.value = q.e || ""; ei.maxLength = 200; ei.placeholder = "풀이 (맞히거나 틀린 뒤 보여요)"; ei.addEventListener("input", () => (q.e = ei.value));
      const li = el("input", "adm-input"); li.value = q.link || ""; li.placeholder = "자세히 볼 페이지 주소 (예: /guide/kondae-24h-cafe)"; li.addEventListener("input", () => (q.link = li.value));
      c.append(el("p", "adm-label", "풀이"), ei, el("p", "adm-label", "링크"), li, btn("이 문제 빼기", "chip adm-danger", () => { QUIZ.splice(i, 1); paintQuiz(); }));
      box.append(c);
    });
  }
  $("[data-c-qadd]").addEventListener("click", () => { QUIZ.push({ q: "새 문제", o: ["", "", "", ""], a: 0, e: "", link: "" }); paintQuiz(); const last = $$("[data-c-quiz] details").pop(); if (last) last.open = true; });
  $("[data-c-qsave]").addEventListener("click", async () => {
    const items = QUIZ.map((q) => ({ ...q, o: q.o.filter((x) => String(x || "").trim()) }));
    const r = await post("/api/cadmin/quiz", { items });
    toast(r.ok ? `퀴즈 ${r.data.items.length}문제를 저장했어요.` : r.data.message || "저장하지 못했어요.", !r.ok);
    if (r.ok) loaders["game:quiz"]();
  });
  $("[data-c-qreset]").addEventListener("click", async () => {
    if (!confirm("퀴즈를 기본 문제로 되돌릴까요? 고친 내용은 사라져요.")) return;
    const r = await post("/api/cadmin/quiz", { reset: true });
    toast(r.ok ? "기본 문제로 되돌렸어요." : "되돌리지 못했어요.", !r.ok);
    loaders["game:quiz"]();
  });

  /* 이달의 이웃 */
  loaders["game:award"] = async function () {
    const inp = $("[data-c-month]");
    if (!inp.value) {
      const d = new Date(Date.now() + 9 * 3600e3);
      d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 1);
      inp.value = d.toISOString().slice(0, 7);
      inp.addEventListener("change", () => loaders["game:award"]());
    }
    const box = $("[data-c-award]");
    box.innerHTML = "";
    const { ok, data } = await api("/api/cadmin/rank?month=" + inp.value);
    if (!ok) return box.append(el("div", "adm-empty", data.message || "불러오지 못했어요."));
    if (data.awarded) box.append(el("p", "ok-msg", `${data.month} 시상을 이미 했어요 (${data.awarded.ids.length}명, ${kst(data.awarded.at)}). 다시 하면 보너스 점수는 중복으로 들어가지 않아요.`));
    if (!data.items.length) return box.append(el("div", "adm-empty", "이 달 점수 기록이 없어요."));
    let picked = 0;
    data.items.forEach((it) => {
      const row = el("label", "c-who c-pick");
      const cb = el("input"); cb.type = "checkbox"; cb.value = it.id;
      if (picked < 3 && !it.hidden && !it.suspended) { cb.checked = true; picked++; }
      row.append(cb, el("b", "c-rank", String(it.rank)), av(it), el("span", null, it.nick), gchip(it));
      if (it.hidden) row.append(el("span", "st st--draft", "랭킹 숨김"));
      if (it.suspended) row.append(el("span", "st st--hidden", "정지"));
      if (it.hasBadge) row.append(el("span", "st st--published", "뱃지 있음"));
      row.append(el("b", "c-val", num(it.value) + "점"));
      box.append(row);
    });
  };
  $("[data-c-award-go]").addEventListener("click", async () => {
    const ids = $$("[data-c-award] input[type=checkbox]:checked").map((x) => x.value);
    if (!ids.length) return toast("시상할 회원을 골라 주세요.", true);
    if (!confirm(`${ids.length}명에게 ‘이달의 이웃’ 뱃지와 보너스 점수를 드릴까요?`)) return;
    const r = await post("/api/cadmin/rank/award", { month: $("[data-c-month]").value, ids, bonus: Number($("[data-c-bonus]").value) || 0 });
    toast(r.ok ? `${r.data.count}명에게 드렸어요.` : r.data.message || "처리하지 못했어요.", !r.ok);
    loaders["game:award"]();
  });

  /* ============================================================
     기존 화면 보강 — 신고(새 게시판 글 바로 처리), 모임 참석 확인
     ============================================================ */
  loaders["community:reports"] = async function () {
    const box = $("[data-reports]");
    const { data } = await api("/api/admin/reports");
    box.innerHTML = "";
    const items = data.items || [];
    if (!items.length) return box.append(el("div", "adm-empty", "새 신고가 없어요."));
    const TYPE = { post: "게시글", comment: "댓글", meetup: "모임", user: "회원" };
    for (const r of items) {
      const c = el("article", "adm-item");
      const top = el("div", "adm-item__top");
      top.append(el("span", "st st--open", r.reason), el("span", "badge badge--navy", TYPE[r.target_type] || r.target_type));
      c.append(top, el("div", "adm-item__meta", "접수 " + kst(r.created_at)));
      if (r.detail) c.append(el("div", "adm-item__body", "신고 내용: " + r.detail));
      const prev = el("div", "adm-item__body small", "대상 불러오는 중…");
      c.append(prev);
      const acts = el("div", "adm-item__acts");
      c.append(acts);
      box.append(c);
      api(`/api/cadmin/report-target?type=${r.target_type}&id=${encodeURIComponent(r.target_id)}`).then(({ ok, data: t }) => {
        prev.innerHTML = "";
        if (!ok || t.missing) { prev.textContent = t && t.legacy ? "예전 게시판 글이에요. ‘예전 밍글보드’에서 처리해 주세요." : "대상이 이미 지워졌어요."; }
        else {
          if (t.link) { const a = el("a", null, (t.title ? `「${t.title}」 ` : "") + "열기 ↗"); a.href = t.link; a.target = "_blank"; prev.append(a, " "); }
          prev.append(document.createTextNode(`${t.nick || ""}${t.body ? " · " + t.body.slice(0, 160) : ""}${t.hidden ? " · 이미 가려짐" : ""}`));
          if (t.kind === "post" && !t.hidden && !t.deleted) acts.prepend(btn("글 가리기", "chip", async () => { const x = await post("/api/cadmin/post/set", { id: t.id, hidden: true, resolveReports: true }); toast(x.ok ? "가리고 신고를 처리했어요." : "처리하지 못했어요.", !x.ok); loaded.delete("dash"); loaders["community:reports"](); }));
          if (t.kind === "comment" && !t.hidden && !t.deleted) acts.prepend(btn("댓글 가리기", "chip", async () => { const x = await post("/api/cadmin/comment/set", { id: t.id, hidden: true }); toast(x.ok ? "가리고 신고를 처리했어요." : "처리하지 못했어요.", !x.ok); loaded.delete("dash"); loaders["community:reports"](); }));
          if (t.userId) acts.prepend(btn("작성자 보기", "chip", () => { ctx.go("members"); openMember(t.userId); }));
        }
      });
      acts.append(btn("처리 완료", "chip", async (e) => {
        e.target.disabled = true;
        await post("/api/admin/reports/done", { id: r.id });
        toast("신고를 처리 완료로 바꿨어요.");
        loaded.delete("dash");
        loaders["community:reports"]();
      }));
    }
  };

  const oldMeetups = loaders["community:meetups"];
  loaders["community:meetups"] = async function () {
    await oldMeetups();
    const { data } = await api("/api/admin/meetups");
    const cards = $$("[data-meetups] .adm-item");
    (data.items || []).forEach((m, i) => {
      const card = cards[i];
      if (!card) return;
      const acts = $(".adm-item__acts", card);
      const box = el("div");
      const open = btn("신청자 · 참석 확인", "chip", async () => {
        const r = await api("/api/cadmin/meetup?id=" + encodeURIComponent(m.id));
        box.innerHTML = "";
        if (!r.ok) return box.append(el("p", "small", r.data.message || "불러오지 못했어요."));
        if (!r.data.items.length) return box.append(el("p", "small", "아직 신청자가 없어요."));
        r.data.items.forEach((a) => {
          const row = el("div", "c-who");
          row.append(el("span", null, `${a.nickname} · ${{ applied: "신청", approved: "확정", attended: "참석", noshow: "불참", cancelled: "취소" }[a.state] || a.state}`));
          if (a.state !== "cancelled") {
            row.append(btn(a.state === "attended" ? "참석 취소" : "참석 확인", "chip", async () => {
              const x = await post("/api/cadmin/meetup/attend", { id: m.id, userId: a.userId, undo: a.state === "attended" });
              toast(x.ok ? "처리했어요." : "처리하지 못했어요.", !x.ok);
              if (x.ok) { a.state = x.data.state; open.click(); }
            }));
          }
          box.append(row);
        });
      });
      acts.append(open);
      card.append(box);
    });
  };
}
