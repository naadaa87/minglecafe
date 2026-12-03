/* ============================================================
   밍글보드 — 글 목록(커뮤니티), 글쓰기, 글 화면
   서버: /api/board/*  ·  화면 조각은 main.js 의 MINGLE.ui 를 씁니다.
   ============================================================ */
(function () {
  "use strict";
  const M = window.MINGLE;
  if (!M) return;
  const { api, $, $$, el, timeAgo, authReady, openReport } = M;
  const { whoEl, celebrate, celebrateLater } = M.ui;
  const G = window.MINGLE_GAME || { boards: [] };
  const BOARDS = G.boards || [];
  const boardName = (k) => (BOARDS.find((b) => b.key === k) || {}).name || "밍글보드";
  const num = (n) => Number(n || 0).toLocaleString("ko-KR");
  const loginUrl = (next) => "/account/login?next=" + encodeURIComponent(next || location.pathname + location.search + location.hash);

  /* ============================================================
     1) 커뮤니티 — 글 목록
     ============================================================ */
  const listRoot = $("[data-bboard]");
  if (listRoot) initList(listRoot);

  async function initList(root) {
    const params = new URLSearchParams(location.search);
    const state = { board: params.get("board") || "", sort: "new", q: "", page: 1 };
    const chipsBox = $("[data-bb-boards]", root);
    const listEl = $("[data-bb-list]", root);
    const moreBtn = $("[data-bb-more]", root);
    const descEl = $("[data-bb-desc]", root);
    const writeBtn = $("[data-bb-write]", root);

    /* 게시판 칩 */
    const all = [{ key: "", name: "전체" }, ...BOARDS];
    for (const b of all) {
      const c = el("button", "chip", b.name);
      c.type = "button";
      c.dataset.board = b.key;
      c.addEventListener("click", () => { state.board = b.key; state.page = 1; sync(); load(); });
      chipsBox.append(c);
    }
    $$("[data-bb-sort]", root).forEach((t) => t.addEventListener("click", () => {
      state.sort = t.dataset.bbSort; state.page = 1; sync(); load();
    }));
    const sf = $("[data-bb-search]", root);
    if (sf) sf.addEventListener("submit", (e) => {
      e.preventDefault();
      state.q = $("input", sf).value.trim(); state.page = 1; load();
    });
    if (moreBtn) moreBtn.addEventListener("click", () => { state.page++; load(true); });

    function sync() {
      $$("[data-board]", chipsBox).forEach((c) => c.setAttribute("aria-pressed", String(c.dataset.board === state.board)));
      $$("[data-bb-sort]", root).forEach((t) => t.setAttribute("aria-selected", String(t.dataset.bbSort === state.sort)));
      const b = BOARDS.find((x) => x.key === state.board);
      if (descEl) descEl.textContent = b ? b.desc : "동네 이야기부터 공부 인증, 디저트 수다까지. 이웃들이 남긴 글을 모아 봤어요.";
      if (writeBtn) writeBtn.href = "/board/write" + (b && !b.adminOnly ? "?board=" + b.key : "");
      try {
        const u = new URL(location.href);
        if (state.board) u.searchParams.set("board", state.board); else u.searchParams.delete("board");
        history.replaceState(null, "", u.pathname + u.search + (location.hash || "#board"));
      } catch {}
    }

    async function load(append) {
      if (!append) { listEl.innerHTML = ""; listEl.append(el("p", "small bb-loading", "불러오는 중…")); }
      const q = new URLSearchParams({ sort: state.sort, page: String(state.page) });
      if (state.board) q.set("board", state.board);
      if (state.q) q.set("q", state.q);
      const { ok, data } = await api("/api/board/list?" + q);
      const loading = $(".bb-loading", listEl);
      if (loading) loading.remove();
      if (!ok) { listEl.append(el("div", "empty", data.message || "글을 불러오지 못했어요.")); moreBtn.hidden = true; return; }
      if (!append && data.pinned && data.pinned.length) data.pinned.forEach((p) => listEl.append(row(p, true)));
      (data.posts || []).forEach((p) => listEl.append(row(p)));
      if (!append && !(data.posts || []).length && !(data.pinned || []).length) {
        const e = el("div", "empty");
        e.append(el("p", null, state.q ? `‘${state.q}’에 맞는 글이 없어요.` : "아직 글이 없어요. 첫 글을 남겨 보실래요?"));
        const w = el("a", "btn btn--primary btn--sm", "글쓰기");
        w.href = writeBtn ? writeBtn.href : "/board/write";
        e.append(w);
        listEl.append(e);
      }
      moreBtn.hidden = !data.hasMore;
    }

    function row(p, pinned) {
      const a = el("a", "bitem" + (pinned ? " bitem--pin" : ""));
      a.href = "/board/" + p.id;
      const main = el("div", "bitem__main");
      const top = el("div", "bitem__top");
      top.append(el("span", "btag", boardName(p.board)));
      if (pinned || p.pinned) top.append(el("span", "btag btag--pin", "고정"));
      if (p.poll) top.append(el("span", "btag btag--poll", "투표"));
      main.append(top, el("strong", "bitem__t", p.title));
      if (p.excerpt && p.excerpt !== p.title) main.append(el("span", "bitem__x", p.excerpt));
      const meta = el("div", "bitem__meta");
      const w = whoEl(p.author, { small: true });
      $$("a", w).forEach((x) => { const s = el("b", x.className, x.textContent); x.replaceWith(s); });
      meta.append(w, el("span", null, timeAgo(p.createdAt)));
      const stats = el("span", "bitem__stats");
      stats.append(el("span", null, "공감 " + num(p.likes)), el("span", null, "댓글 " + num(p.comments)), el("span", null, "조회 " + num(p.views)));
      meta.append(stats);
      main.append(meta);
      a.append(main);
      if (p.image) {
        const im = el("span", "bitem__img");
        const img = el("img"); img.src = p.image; img.alt = ""; img.loading = "lazy";
        im.append(img); a.append(im);
      }
      return a;
    }

    /* 처음 열 때 #board 아니면 탭 이동 없이 그대로 */
    sync();
    load();

    /* 옆 칸: 내 상태 · 이번 주 랭킹 */
    sideMe($("[data-bb-me]", root));
    sideRank($("[data-bb-rank]", root));
  }

  async function sideMe(box) {
    if (!box) return;
    const me = await authReady;
    box.innerHTML = "";
    if (!me) {
      box.append(el("h3", null, "가입하면 생기는 것"));
      const ul = el("ul", "plain-list");
      ["글·댓글마다 밍글 점수", "슈가부터 밍글 파티시에까지 7단계 등급", "출석 체크 · 디저트 뽑기 · 오늘의 퀴즈", "모으는 재미가 있는 뱃지 32개"].forEach((t) => ul.append(el("li", null, t)));
      box.append(ul);
      const row = el("div", "chip-row");
      const s = el("a", "btn btn--primary btn--sm", "1분 만에 가입"); s.href = "/account/signup";
      const l = el("a", "btn btn--ghost btn--sm", "로그인"); l.href = loginUrl();
      row.append(s, l); box.append(row);
      return;
    }
    const { ok, data } = await api("/api/game/me");
    if (!ok) return;
    const h = el("div", "mini-me");
    h.append(M.ui.avatarEl(me, "av--lg"));
    const t = el("div");
    t.append(el("b", null, me.nickname), M.ui.gradeChip(data.grade.lv, data.grade.name));
    t.append(el("p", "small", `${num(data.points)}점 · 이번 주 +${num(data.weekPoints)}점`));
    h.append(t);
    box.append(h);
    const bar = el("div", "gbar");
    const fill = el("span"); fill.style.width = data.pct + "%"; bar.append(fill);
    box.append(bar, el("p", "small", data.next ? `${data.next.name}까지 ${num(data.need)}점` : "가장 높은 등급이에요."));
    const row = el("div", "chip-row");
    const p1 = el("a", "chip", data.today.attended ? "출석 완료" : "출석 체크"); p1.href = "/play#attend";
    const p2 = el("a", "chip", data.today.drew ? "오늘 뽑기 완료" : "디저트 뽑기"); p2.href = "/play#draw";
    const p3 = el("a", "chip", data.today.quiz ? "퀴즈 완료" : "오늘의 퀴즈"); p3.href = "/play#quiz";
    row.append(p1, p2, p3);
    box.append(row);
  }

  async function sideRank(box) {
    if (!box) return;
    const { ok, data } = await api("/api/game/rank?period=week&kind=points");
    box.innerHTML = "";
    box.append(el("h3", null, "이번 주 랭킹"));
    if (!ok || !(data.items || []).length) { box.append(el("p", "small", "이번 주 첫 점수의 주인공이 되어 보세요.")); }
    else {
      const ol = el("ol", "rank-mini");
      data.items.slice(0, 5).forEach((r) => {
        const li = el("li");
        li.append(el("span", "rank-mini__n", String(r.rank)), whoEl(r.user, { small: true }), el("span", "rank-mini__v", num(r.value) + "점"));
        ol.append(li);
      });
      box.append(ol);
    }
    const a = el("a", "small", "전체 랭킹 보기 →"); a.href = "/rank";
    box.append(a);
  }

  /* 홈 · 다른 페이지의 '최근 글' 묶음 */
  $$("[data-bfeed]").forEach(async (box) => {
    const limit = Number(box.getAttribute("data-limit")) || 6;
    const q = new URLSearchParams({ sort: box.getAttribute("data-sort") || "new" });
    if (box.getAttribute("data-board")) q.set("board", box.getAttribute("data-board"));
    const { ok, data } = await api("/api/board/list?" + q);
    box.innerHTML = "";
    const items = ok ? [...(data.pinned || []), ...(data.posts || [])].slice(0, limit) : [];
    if (!items.length) {
      const e = el("div", "empty");
      e.append(el("p", null, "아직 조용하네요. 첫 이야기를 남겨 주세요."));
      const a = el("a", "btn btn--primary btn--sm", "글쓰기"); a.href = "/board/write"; e.append(a);
      box.append(e); return;
    }
    items.forEach((p) => {
      const a = el("a", "bitem bitem--compact");
      a.href = "/board/" + p.id;
      const m = el("div", "bitem__main");
      const top = el("div", "bitem__top"); top.append(el("span", "btag", boardName(p.board)));
      m.append(top, el("strong", "bitem__t", p.title));
      const meta = el("div", "bitem__meta");
      meta.append(el("span", null, p.author ? p.author.nick : ""), el("span", null, timeAgo(p.createdAt)), el("span", "bitem__stats", `공감 ${p.likes} · 댓글 ${p.comments}`));
      m.append(meta); a.append(m);
      box.append(a);
    });
  });

  /* ============================================================
     2) 글쓰기
     ============================================================ */
  const writeRoot = $("[data-bwrite]");
  if (writeRoot) initWrite(writeRoot);

  async function initWrite(root) {
    const form = $("form", root);
    const msg = $("[data-bw-msg]", root);
    const sel = $("#bw-board", root);
    const title = $("#bw-title", root);
    const body = $("#bw-body", root);
    const cnt = $("[data-bw-count]", root);
    const imgBox = $("[data-bw-images]", root);
    const imgInput = $("#bw-file", root);
    const pollBox = $("[data-bw-poll]", root);
    const params = new URLSearchParams(location.search);
    const editId = params.get("id");
    let images = []; // {id, url}
    let busy = false;

    for (const b of BOARDS.filter((x) => !x.adminOnly)) {
      const o = el("option", null, b.name); o.value = b.key; sel.append(o);
    }
    if (params.get("board") && BOARDS.some((b) => b.key === params.get("board") && !b.adminOnly)) sel.value = params.get("board");
    const hint = $("[data-bw-board-hint]", root);
    const paintHint = () => { const b = BOARDS.find((x) => x.key === sel.value); if (hint) hint.textContent = b ? b.desc : ""; };
    sel.addEventListener("change", paintHint); paintHint();
    const upd = () => { cnt.textContent = `${body.value.length} / 3000`; };
    body.addEventListener("input", upd); upd();

    const me = await authReady;
    if (!me) {
      $$("[data-bw-guest]", root).forEach((n) => (n.hidden = false));
      form.hidden = true;
      const a = $("[data-bw-login]", root); if (a) a.href = loginUrl();
      return;
    }
    if (me.suspended) {
      say(false, "활동이 잠시 제한된 계정이에요. 궁금한 점은 카카오톡 채널로 문의해 주세요.");
      $("button[type=submit]", form).disabled = true;
    }
    const canMedia = me.lv >= 2;
    $$("[data-bw-media]", root).forEach((n) => { n.hidden = !canMedia; });
    $$("[data-bw-media-locked]", root).forEach((n) => { n.hidden = canMedia; });

    /* 고치기 */
    if (editId) {
      $("[data-bw-title]", root).textContent = "글 고치기";
      const { ok, data } = await api("/api/board/post?id=" + encodeURIComponent(editId));
      if (!ok || !data.post.mine) { say(false, (data && data.message) || "내가 쓴 글만 고칠 수 있어요."); form.hidden = true; return; }
      sel.value = data.post.board; paintHint();
      title.value = data.post.title; body.value = data.post.body; upd();
      images = (data.post.imageIds || []).map((id) => ({ id, url: "/api/img/" + id }));
      paintImages();
      if (pollBox) pollBox.closest("[data-bw-poll-wrap]").hidden = true;
    }

    /* 사진 */
    if (imgInput) imgInput.addEventListener("change", async () => {
      const files = Array.from(imgInput.files || []);
      imgInput.value = "";
      for (const f of files) {
        if (images.length >= 4) { say(false, "사진은 한 글에 4장까지예요."); break; }
        if (!/^image\//.test(f.type)) continue;
        const ph = el("div", "bw-img bw-img--loading", "올리는 중…");
        imgBox.append(ph);
        try {
          const blob = await shrink(f);
          const res = await fetch("/api/board/image", { method: "POST", body: blob.blob, credentials: "same-origin", headers: { "Content-Type": blob.blob.type, "X-Width": String(blob.w), "X-Height": String(blob.h) } });
          const d = await res.json().catch(() => ({}));
          ph.remove();
          if (!res.ok) { say(false, d.message || "사진을 올리지 못했어요."); continue; }
          images.push({ id: d.id, url: d.url });
          paintImages();
        } catch { ph.remove(); say(false, "사진을 읽지 못했어요. 다른 사진으로 해 주세요."); }
      }
    });
    function paintImages() {
      $$(".bw-img:not(.bw-img--loading)", imgBox).forEach((n) => n.remove());
      images.forEach((im, i) => {
        const d = el("div", "bw-img");
        const img = el("img"); img.src = im.url; img.alt = "첨부 사진 " + (i + 1);
        const x = el("button", "bw-img__x", "×"); x.type = "button"; x.setAttribute("aria-label", "사진 빼기");
        x.addEventListener("click", () => { images.splice(i, 1); paintImages(); });
        d.append(img, x);
        imgBox.append(d);
      });
    }

    /* 투표 */
    const addOpt = $("[data-bw-poll-add]", root);
    const pollOn = $("#bw-poll-on", root);
    if (pollOn) pollOn.addEventListener("change", () => {
      pollBox.hidden = !pollOn.checked;
      if (pollOn.checked && !$$("input", pollBox).length) { addOption(); addOption(); }
    });
    if (addOpt) addOpt.addEventListener("click", () => addOption());
    function addOption() {
      if ($$("input", pollBox).length >= 5) return;
      const inp = el("input"); inp.type = "text"; inp.maxLength = 40;
      inp.placeholder = "항목 " + ($$("input", pollBox).length + 1);
      $("[data-bw-poll-list]", pollBox).append(inp);
    }

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (busy) return;
      busy = true;
      const btn = $("button[type=submit]", form);
      btn.disabled = true;
      const payload = {
        board: sel.value, title: title.value, body: body.value, images: images.map((x) => x.id),
      };
      if (editId) payload.id = editId;
      if (!editId && pollOn && pollOn.checked) payload.poll = $$("input", pollBox).map((x) => x.value.trim()).filter(Boolean);
      const { ok, data } = await api("/api/board/" + (editId ? "edit" : "write"), { method: "POST", body: JSON.stringify(payload) });
      busy = false;
      btn.disabled = false;
      if (!ok) return say(false, data.message || "글을 올리지 못했어요.");
      if (!editId) celebrateLater({ gained: data.gained, badges: data.badges, label: "글 쓰기" });
      location.href = "/board/" + data.id;
    });

    function say(ok, text) { msg.className = ok ? "ok-msg" : "err-msg"; msg.textContent = text; msg.hidden = false; msg.scrollIntoView({ block: "nearest" }); }
  }

  /** 사진을 긴 변 1280px 이하 JPEG 로 줄입니다 */
  async function shrink(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
      const max = 1280;
      const r = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.round(img.naturalWidth * r), h = Math.round(img.naturalHeight * r);
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      let q = 0.84, blob;
      do { blob = await new Promise((res) => c.toBlob(res, "image/jpeg", q)); q -= 0.12; } while (blob && blob.size > 850 * 1024 && q > 0.3);
      return { blob, w, h };
    } finally { URL.revokeObjectURL(url); }
  }

  /* ============================================================
     3) 글 화면
     ============================================================ */
  const postRoot = $("[data-post-page]");
  if (postRoot) initPost(postRoot);

  async function initPost(root) {
    const id = root.dataset.id;
    try {
      const k = "mg-view-" + id;
      if (!sessionStorage.getItem(k)) { sessionStorage.setItem(k, "1"); api("/api/board/view", { method: "POST", body: JSON.stringify({ id }) }); }
    } catch {}
    const meU = await authReady;
    const { ok, data } = await api("/api/board/post?id=" + encodeURIComponent(id));
    if (!ok) return;
    const post = data.post;
    const me = data.me;

    /* 공감 · 스크랩 · 공유 · 신고 · 고치기 */
    const act = $("[data-post-actions]", root);
    act.innerHTML = "";
    const likeBtn = el("button", "chip chip--like");
    const paintLike = () => { likeBtn.textContent = (post.liked ? "♥ 공감 " : "♡ 공감 ") + num(post.likes); likeBtn.setAttribute("aria-pressed", String(!!post.liked)); };
    paintLike();
    likeBtn.addEventListener("click", async () => {
      if (!meU) return (location.href = loginUrl());
      likeBtn.disabled = true;
      const r = await api("/api/board/like", { method: "POST", body: JSON.stringify({ kind: "post", id }) });
      likeBtn.disabled = false;
      if (!r.ok) return alert(r.data.message || "공감하지 못했어요.");
      post.liked = r.data.liked; post.likes = r.data.likes; paintLike();
      if (r.data.liked) { likeBtn.classList.add("pop"); setTimeout(() => likeBtn.classList.remove("pop"), 400); celebrate({ gained: r.data.gained, label: "공감" }); }
    });
    act.append(likeBtn);
    if (!post.mine) {
      const sc = el("button", "chip");
      const paintSc = () => { sc.textContent = post.scrapped ? "스크랩됨" : "스크랩"; sc.setAttribute("aria-pressed", String(!!post.scrapped)); };
      paintSc();
      sc.addEventListener("click", async () => {
        if (!meU) return (location.href = loginUrl());
        const r = await api("/api/board/scrap", { method: "POST", body: JSON.stringify({ id }) });
        if (r.ok) { post.scrapped = r.data.scrapped; paintSc(); }
      });
      act.append(sc);
    }
    const sh = el("button", "chip", "공유");
    sh.addEventListener("click", async () => {
      const url = location.origin + "/board/" + id;
      try { if (navigator.share) { await navigator.share({ title: post.title, url }); return; } } catch { return; }
      try { await navigator.clipboard.writeText(url); sh.textContent = "주소 복사됨"; setTimeout(() => (sh.textContent = "공유"), 1500); } catch { prompt("주소를 복사하세요", url); }
    });
    act.append(sh);
    if (post.mine) {
      const ed = el("a", "chip", "고치기"); ed.href = "/board/write?id=" + id; act.append(ed);
      const del = el("button", "chip", "지우기");
      del.addEventListener("click", async () => {
        if (!confirm("이 글을 지울까요? 글로 받은 점수도 함께 돌려드리게 돼요.")) return;
        const r = await api("/api/board/delete", { method: "POST", body: JSON.stringify({ id }) });
        if (r.ok) location.href = "/community?board=" + post.board + "#board";
      });
      act.append(del);
    } else if (!post.author.staff) {
      const rp = el("button", "chip chip--quiet", "신고");
      rp.addEventListener("click", () => openReport("post", id));
      act.append(rp);
    }

    /* 투표 */
    const pollEl = $("[data-poll]", root);
    if (pollEl && post.poll) renderPoll(pollEl, post.poll);
    function renderPoll(box, poll) {
      box.innerHTML = "";
      box.append(el("p", "poll__q", `투표 · ${num(poll.total)}명 참여`));
      const voted = poll.myVote !== null && poll.myVote !== undefined;
      const ul = el("ul");
      poll.options.forEach((o) => {
        const li = el("li");
        if (voted || !meU) {
          const pct = poll.total ? Math.round((o.votes / poll.total) * 100) : 0;
          const bar = el("div", "poll__bar" + (poll.myVote === o.idx ? " mine" : ""));
          const f = el("span", "poll__fill"); f.style.width = pct + "%";
          bar.append(f, el("span", "poll__l", o.label), el("span", "poll__p", voted ? `${pct}% · ${num(o.votes)}명` : ""));
          li.append(bar);
        } else {
          const b = el("button", "poll__opt", o.label);
          b.type = "button";
          b.addEventListener("click", async () => {
            const r = await api("/api/board/vote", { method: "POST", body: JSON.stringify({ postId: id, idx: o.idx }) });
            if (!r.ok) return alert(r.data.message || "투표하지 못했어요.");
            renderPoll(box, r.data.poll);
            celebrate({ gained: r.data.gained, label: "투표 참여" });
          });
          li.append(b);
        }
        ul.append(li);
      });
      box.append(ul);
      if (!meU) { const a = el("a", "small", "로그인하고 투표하기 →"); a.href = loginUrl(); box.append(a); }
    }

    /* 댓글 */
    const list = $("[data-comments]", root);
    const cbox = $("[data-comment-box]", root);
    const countEl = $("[data-cmt-count]", root);
    let comments = data.comments || [];
    let replyTo = null;

    function renderComments() {
      list.innerHTML = "";
      const tops = comments.filter((c) => !c.parentId);
      if (!tops.length) list.append(el("li", "cmt-empty", "아직 댓글이 없어요. 첫 댓글을 남겨 보세요."));
      tops.forEach((c) => list.append(cItem(c)));
      countEl.textContent = String(comments.filter((c) => c.state === "ok").length);
      if (location.hash.startsWith("#c-")) { const t = $(location.hash, list); if (t) { t.classList.add("cmt--hl"); t.scrollIntoView({ block: "center" }); } }
    }
    function cItem(c, reply) {
      const li = el("li", "cmt" + (reply ? " cmt--reply" : ""));
      li.id = "c-" + c.id;
      if (c.state !== "ok") {
        li.append(el("p", "cmt__body cmt__body--gone", c.state === "hidden" ? "운영 정책에 따라 가려진 댓글이에요." : "지운 댓글이에요."));
      } else {
        const head = el("div", "cmt__head");
        head.append(whoEl(c.author, { small: true }), el("time", null, timeAgo(c.createdAt)));
        const body = el("p", "cmt__body", c.body);
        const acts = el("div", "cmt__acts");
        const lk = el("button", "cmt__btn" + (c.liked ? " on" : ""), (c.liked ? "♥ " : "♡ ") + (c.likes || 0));
        lk.addEventListener("click", async () => {
          if (!meU) return (location.href = loginUrl());
          if (c.mine) return alert("내 댓글에는 공감을 누를 수 없어요.");
          const r = await api("/api/board/like", { method: "POST", body: JSON.stringify({ kind: "comment", id: c.id }) });
          if (!r.ok) return alert(r.data.message || "공감하지 못했어요.");
          c.liked = r.data.liked; c.likes = r.data.likes; lk.textContent = (c.liked ? "♥ " : "♡ ") + c.likes; lk.classList.toggle("on", c.liked);
        });
        acts.append(lk);
        if (!reply) {
          const rb = el("button", "cmt__btn", "답글");
          rb.addEventListener("click", () => { replyTo = c; paintForm(); const ta = $("textarea", cbox); if (ta) ta.focus(); });
          acts.append(rb);
        }
        if (c.mine) {
          const d = el("button", "cmt__btn", "지우기");
          d.addEventListener("click", async () => {
            if (!confirm("댓글을 지울까요?")) return;
            const r = await api("/api/board/comment/delete", { method: "POST", body: JSON.stringify({ id: c.id }) });
            if (r.ok) reload();
          });
          acts.append(d);
        } else if (c.author && !c.author.staff) {
          const rp = el("button", "cmt__btn", "신고");
          rp.addEventListener("click", () => openReport("comment", c.id));
          acts.append(rp);
        }
        li.append(head, body, acts);
      }
      const kids = comments.filter((k) => k.parentId === c.id);
      if (kids.length) { const ol = el("ol", "cmt-list cmt-list--reply"); kids.forEach((k) => ol.append(cItem(k, true))); li.append(ol); }
      return li;
    }

    function paintForm() {
      cbox.innerHTML = "";
      if (!meU) {
        const p = el("div", "cmt-login");
        p.append(el("span", null, "댓글은 회원만 남길 수 있어요."));
        const a = el("a", "btn btn--primary btn--sm", "로그인하고 댓글 쓰기"); a.href = loginUrl();
        p.append(a); cbox.append(p); return;
      }
      if (me && me.blocked) { cbox.append(el("p", "err-msg", me.blocked)); return; }
      const f = el("form", "cmt-form");
      if (replyTo) {
        const r = el("div", "cmt-form__to");
        r.append(el("span", null, `${replyTo.author ? replyTo.author.nick : ""}님에게 답글`));
        const x = el("button", "cmt__btn", "취소"); x.type = "button";
        x.addEventListener("click", () => { replyTo = null; paintForm(); });
        r.append(x); f.append(r);
      }
      const ta = el("textarea"); ta.maxLength = 500; ta.rows = 3; ta.placeholder = "따뜻한 한마디를 남겨 주세요. 개인 연락처는 적을 수 없어요.";
      ta.setAttribute("aria-label", "댓글");
      const row = el("div", "cmt-form__row");
      const m = el("span", "small err-msg"); m.hidden = true;
      const b = el("button", "btn btn--primary btn--sm", "댓글 남기기"); b.type = "submit";
      row.append(m, b);
      f.append(ta, row);
      f.addEventListener("submit", async (e) => {
        e.preventDefault();
        const text = ta.value.trim();
        if (!text) return;
        b.disabled = true;
        const r = await api("/api/board/comment", { method: "POST", body: JSON.stringify({ postId: id, parentId: replyTo ? replyTo.id : null, body: text }) });
        b.disabled = false;
        if (!r.ok) { m.hidden = false; m.textContent = r.data.message || "댓글을 남기지 못했어요."; return; }
        ta.value = ""; replyTo = null;
        celebrate({ gained: r.data.gained, badges: r.data.badges, label: "댓글" });
        await reload("#c-" + r.data.id);
      });
      cbox.append(f);
    }

    async function reload(hash) {
      const r = await api("/api/board/post?id=" + encodeURIComponent(id));
      if (!r.ok) return;
      comments = r.data.comments || [];
      if (hash) history.replaceState(null, "", hash);
      renderComments(); paintForm();
    }

    renderComments();
    paintForm();

    /* 옆 칸: 이번 주 인기글 */
    const hot = $("[data-hot-posts]", root);
    if (hot) {
      const r = await api("/api/board/list?sort=hot");
      const items = ((r.ok && r.data.posts) || []).filter((p) => p.id !== id).slice(0, 5);
      if (items.length) {
        hot.append(el("h2", null, "이번 주 많이 본 글"));
        const ul = el("ul", "hot-list");
        items.forEach((p) => {
          const li = el("li");
          const a = el("a", null, p.title); a.href = "/board/" + p.id;
          li.append(el("span", "btag", boardName(p.board)), a, el("span", "small", `공감 ${p.likes} · 댓글 ${p.comments}`));
          ul.append(li);
        });
        hot.append(ul);
      }
    }
  }
})();
