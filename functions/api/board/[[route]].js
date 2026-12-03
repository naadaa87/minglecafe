/**
 * 밍글보드 API — /api/board/*   (저장소: D1 MINGLE_DB, 테이블은 자동으로 만들어집니다)
 *
 *  GET  list?board=&sort=new|hot|top&q=&page=&uid=   글 목록
 *  GET  post?id=                                     글 + 댓글 + 투표 + 내 공감·스크랩
 *  GET  my?type=posts|comments|scraps&page=          내 글·댓글·스크랩
 *  POST view      {id}                               조회수
 *  POST write     {board,title,body,images[],poll[]} 글 쓰기
 *  POST edit      {id,board,title,body,images[]}     글 고치기
 *  POST delete    {id}                               글 지우기
 *  POST comment   {postId,parentId,body}             댓글·답글
 *  POST comment/delete {id}
 *  POST like      {kind:'post'|'comment', id}        공감 (누르면 켜고, 다시 누르면 끔)
 *  POST scrap     {id}                               스크랩
 *  POST vote      {postId, idx}                      투표
 *  POST image     (사진 파일 그대로, Content-Type: image/jpeg|png|webp)
 */
import { json, bad, currentUser, writeBlock, safeText } from "../../../lib/util.js";
import {
  ready, gameConfig, award, revoke, checkBadges, notify, textGuard, miniUser, staffUser, lvOf,
  ADMIN_UID,
} from "../../../lib/community.js";
import { BOARD_MAP } from "../../../lib/game.js";

const PAGE = 20;
const MIN_LV_MEDIA = 2;

const rid = (n = 10) => {
  const a = crypto.getRandomValues(new Uint8Array(n));
  return Array.from(a, (x) => "abcdefghijkmnpqrstuvwxyz23456789"[x % 32]).join("");
};
const plain = (s) => String(s || "").replace(/\s+/g, " ").trim();
const parseArr = (v) => { try { const a = JSON.parse(v || "[]"); return Array.isArray(a) ? a : []; } catch { return []; } };

/** 작성자 표시 */
function author(row, cfg) {
  if (row.user_id === ADMIN_UID) return staffUser();
  if (!row.user_id) return { id: null, nick: row.nick || "이웃", lv: 0, grade: "손님", avatar: null, color: null, badge: null, guest: true };
  if (!row.u_nick) return { id: null, nick: "탈퇴한 회원", lv: 0, grade: "", avatar: null, color: null, badge: null, gone: true };
  return miniUser({ id: row.user_id, nickname: row.u_nick, points: row.u_points, avatar: row.u_avatar, color: row.u_color, badge_main: row.u_badge }, cfg);
}
const U_COLS = "u.nickname u_nick, u.points u_points, u.avatar u_avatar, u.color u_color, u.badge_main u_badge";

export async function onRequest(context) {
  const { request, env, params } = context;
  const route = (Array.isArray(params.route) ? params.route : [params.route || ""]).join("/");
  const method = request.method;
  const url = new URL(request.url);

  if (!env.MINGLE_DB) return json({ message: "게시판이 아직 연결되지 않았어요. (D1 바인딩 MINGLE_DB 필요)" }, 503);
  try {
    await ready(env);
    const db = env.MINGLE_DB;
    const cfg = await gameConfig(env);
    const me = await currentUser(request, env);
    const myLv = me ? lvOf(me.points, cfg) : 0;

    /* ================= 읽기 ================= */
    if (method === "GET" && route === "list") {
      const board = url.searchParams.get("board") || "";
      const sort = ["new", "hot", "top"].includes(url.searchParams.get("sort")) ? url.searchParams.get("sort") : "new";
      const q = safeText(url.searchParams.get("q"), 40);
      const uid = safeText(url.searchParams.get("uid"), 60);
      const page = Math.max(1, Math.min(200, Number(url.searchParams.get("page")) || 1));
      const where = ["p.deleted = 0", "p.hidden = 0"];
      const binds = [];
      if (board && BOARD_MAP[board]) { where.push("p.board = ?"); binds.push(board); }
      if (uid) { where.push("p.user_id = ?"); binds.push(uid); }
      if (q) { where.push("(p.title LIKE ? OR p.body LIKE ?)"); binds.push(`%${q}%`, `%${q}%`); }
      const pollOnly = url.searchParams.get("poll") === "1";
      if (pollOnly) where.push("p.has_poll = 1");
      const now = Date.now();
      let order = "p.created_at DESC";
      if (sort === "hot") { where.push("p.created_at > ?"); binds.push(now - 7 * 86400e3); order = "(p.likes * 3 + p.comments * 2 + p.views / 20) DESC, p.created_at DESC"; }
      if (sort === "top") { where.push("p.created_at > ?"); binds.push(now - 30 * 86400e3); order = "p.likes DESC, p.comments DESC, p.created_at DESC"; }

      const showPinned = sort === "new" && page === 1 && !q && !uid && !pollOnly;
      if (showPinned) where.push("p.pinned = 0");
      const rows = (await db.prepare(
        `SELECT p.id, p.board, p.title, substr(p.body, 1, 160) excerpt, p.user_id, p.nick, p.created_at, p.likes, p.comments,
                p.views, p.pinned, p.images, p.has_poll, ${U_COLS}
           FROM board_posts p LEFT JOIN users u ON u.id = p.user_id AND u.deleted_at IS NULL
          WHERE ${where.join(" AND ")} ORDER BY ${order} LIMIT ? OFFSET ?`
      ).bind(...binds, PAGE + 1, (page - 1) * PAGE).all()).results || [];

      let pinned = [];
      if (showPinned) {
        const pw = ["p.deleted = 0", "p.hidden = 0", "p.pinned = 1"];
        const pb = [];
        if (board && BOARD_MAP[board]) { pw.push("p.board = ?"); pb.push(board); }
        pinned = (await db.prepare(
          `SELECT p.id, p.board, p.title, substr(p.body, 1, 160) excerpt, p.user_id, p.nick, p.created_at, p.likes, p.comments,
                  p.views, p.pinned, p.images, p.has_poll, ${U_COLS}
             FROM board_posts p LEFT JOIN users u ON u.id = p.user_id AND u.deleted_at IS NULL
            WHERE ${pw.join(" AND ")} ORDER BY p.created_at DESC LIMIT 5`
        ).bind(...pb).all()).results || [];
      }
      const shape = (r) => ({
        id: r.id, board: r.board, title: r.title, excerpt: plain(r.excerpt), createdAt: r.created_at,
        likes: r.likes, comments: r.comments, views: r.views, pinned: !!r.pinned,
        image: parseArr(r.images)[0] ? `/api/img/${parseArr(r.images)[0]}` : null, poll: !!r.has_poll,
        author: author(r, cfg),
      });
      return json({
        posts: rows.slice(0, PAGE).map(shape), pinned: pinned.map(shape), hasMore: rows.length > PAGE, page,
        me: me ? { id: me.id, lv: myLv } : null,
      });
    }

    if (method === "GET" && route === "post") {
      const id = safeText(url.searchParams.get("id"), 20);
      const p = await db.prepare(
        `SELECT p.*, ${U_COLS} FROM board_posts p LEFT JOIN users u ON u.id = p.user_id AND u.deleted_at IS NULL WHERE p.id = ?`
      ).bind(id).first();
      if (!p || p.deleted) return json({ message: "지워졌거나 없는 글이에요." }, 404);
      const mine = !!(me && p.user_id === me.id);
      if (p.hidden && !mine) return json({ message: "운영 정책에 따라 가려진 글이에요." }, 404);

      const [cm, poll, myVote, liked, scrapped, myCmtLikes] = await Promise.all([
        db.prepare(
          `SELECT c.id, c.parent_id, c.user_id, c.nick, c.body, c.created_at, c.likes, c.hidden, c.deleted, ${U_COLS}
             FROM board_comments c LEFT JOIN users u ON u.id = c.user_id AND u.deleted_at IS NULL
            WHERE c.post_id = ? ORDER BY c.created_at ASC LIMIT 400`
        ).bind(id).all(),
        p.has_poll ? db.prepare("SELECT idx, label, votes FROM poll_options WHERE post_id = ? ORDER BY idx").bind(id).all() : null,
        p.has_poll && me ? db.prepare("SELECT idx FROM poll_votes WHERE post_id = ? AND user_id = ?").bind(id, me.id).first() : null,
        me ? db.prepare("SELECT 1 x FROM board_likes WHERE kind = 'post' AND target_id = ? AND user_id = ?").bind(id, me.id).first() : null,
        me ? db.prepare("SELECT 1 x FROM board_scraps WHERE post_id = ? AND user_id = ?").bind(id, me.id).first() : null,
        me ? db.prepare(
          `SELECT l.target_id FROM board_likes l JOIN board_comments c ON c.id = l.target_id
            WHERE l.kind = 'comment' AND l.user_id = ? AND c.post_id = ?`
        ).bind(me.id, id).all() : null,
      ]);
      const likedC = new Set(((myCmtLikes && myCmtLikes.results) || []).map((r) => r.target_id));
      const raw = (cm.results || []);
      const hasChild = new Set(raw.filter((c) => c.parent_id).map((c) => c.parent_id));
      const comments = raw
        .filter((c) => !c.deleted || hasChild.has(c.id))
        .map((c) => ({
          id: c.id, parentId: c.parent_id || null, createdAt: c.created_at, likes: c.likes,
          body: c.deleted ? "" : c.hidden ? "" : c.body,
          state: c.deleted ? "deleted" : c.hidden ? "hidden" : "ok",
          author: c.deleted ? null : author(c, cfg),
          mine: !!(me && c.user_id === me.id && !c.deleted),
          liked: likedC.has(c.id),
        }));
      const opts = poll ? (poll.results || []) : [];
      return json({
        post: {
          id: p.id, board: p.board, title: p.title, body: p.body, createdAt: p.created_at, updatedAt: p.updated_at,
          likes: p.likes, comments: p.comments, views: p.views, pinned: !!p.pinned, hidden: !!p.hidden,
          images: parseArr(p.images).map((x) => `/api/img/${x}`), imageIds: mine ? parseArr(p.images) : undefined,
          author: author(p, cfg), mine, liked: !!liked, scrapped: !!scrapped,
          poll: p.has_poll ? { options: opts.map((o) => ({ idx: o.idx, label: o.label, votes: o.votes })), total: opts.reduce((a, o) => a + o.votes, 0), myVote: myVote ? myVote.idx : null } : null,
        },
        comments,
        me: me ? { id: me.id, lv: myLv, nick: me.nickname, blocked: writeBlock(me) } : null,
      });
    }

    if (method === "GET" && route === "my") {
      if (!me) return bad("로그인이 필요해요.", 401);
      const type = url.searchParams.get("type") || "posts";
      const page = Math.max(1, Number(url.searchParams.get("page")) || 1);
      if (type === "comments") {
        const r = (await db.prepare(
          `SELECT c.id, c.body, c.created_at, c.likes, c.hidden, p.id post_id, p.title FROM board_comments c
             JOIN board_posts p ON p.id = c.post_id
            WHERE c.user_id = ? AND c.deleted = 0 AND p.deleted = 0 ORDER BY c.created_at DESC LIMIT ? OFFSET ?`
        ).bind(me.id, PAGE + 1, (page - 1) * PAGE).all()).results || [];
        return json({ items: r.slice(0, PAGE).map((c) => ({ id: c.id, body: c.body, createdAt: c.created_at, likes: c.likes, hidden: !!c.hidden, postId: c.post_id, postTitle: c.title })), hasMore: r.length > PAGE });
      }
      const sql = type === "scraps"
        ? `SELECT p.id, p.board, p.title, p.created_at, p.likes, p.comments, p.views, p.hidden FROM board_scraps s
             JOIN board_posts p ON p.id = s.post_id WHERE s.user_id = ? AND p.deleted = 0 AND p.hidden = 0
            ORDER BY s.created_at DESC LIMIT ? OFFSET ?`
        : `SELECT id, board, title, created_at, likes, comments, views, hidden FROM board_posts
            WHERE user_id = ? AND deleted = 0 ORDER BY created_at DESC LIMIT ? OFFSET ?`;
      const r = (await db.prepare(sql).bind(me.id, PAGE + 1, (page - 1) * PAGE).all()).results || [];
      return json({ items: r.slice(0, PAGE).map((p) => ({ id: p.id, board: p.board, title: p.title, createdAt: p.created_at, likes: p.likes, comments: p.comments, views: p.views, hidden: !!p.hidden })), hasMore: r.length > PAGE });
    }

    if (method !== "POST") return json({ message: "없는 주소예요." }, 404);

    /* ================= 쓰기 ================= */
    if (route === "image") return uploadImage(request, env, me, myLv);

    const b = await request.json().catch(() => ({}));

    if (route === "view") {
      const id = safeText(b.id, 20);
      if (id) await db.prepare("UPDATE board_posts SET views = views + 1 WHERE id = ? AND deleted = 0").bind(id).run();
      return json({ ok: true });
    }

    const block = writeBlock(me);
    if (block) return bad(block, me ? 403 : 401);

    /* ---------- 글 쓰기 ---------- */
    if (route === "write" || route === "edit") {
      const isEdit = route === "edit";
      let cur = null;
      if (isEdit) {
        cur = await db.prepare("SELECT * FROM board_posts WHERE id = ?").bind(safeText(b.id, 20)).first();
        if (!cur || cur.deleted) return bad("지워졌거나 없는 글이에요.", 404);
        if (cur.user_id !== me.id) return bad("내가 쓴 글만 고칠 수 있어요.", 403);
      }
      const board = String(b.board || (cur && cur.board) || "");
      if (!BOARD_MAP[board] || BOARD_MAP[board].adminOnly) return bad("게시판을 골라 주세요.");
      const title = safeText(b.title, 60).replace(/\s+/g, " ");
      const body = String(b.body == null ? "" : b.body).replace(/\r\n?/g, "\n").replace(/\n{4,}/g, "\n\n\n").trim().slice(0, 3000);
      if (title.length < 2) return bad("제목을 두 글자 이상 적어 주세요.");
      if (body.length < 2) return bad("내용을 조금만 더 적어 주세요.");
      const g = textGuard(title + "\n" + body, cfg);
      if (g) return bad(g);

      /* 사진 */
      let images = cur ? parseArr(cur.images) : [];
      if (Array.isArray(b.images)) {
        const want = [...new Set(b.images.map((x) => safeText(x, 20)).filter(Boolean))].slice(0, 4);
        if (want.length && myLv < MIN_LV_MEDIA) return bad("사진 첨부는 쿠키 등급(Lv.2)부터 할 수 있어요.");
        if (want.length) {
          const ph = want.map(() => "?").join(",");
          const own = (await db.prepare(
            `SELECT id FROM images WHERE id IN (${ph}) AND user_id = ? AND (post_id IS NULL OR post_id = ?)`
          ).bind(...want, me.id, cur ? cur.id : "").all()).results || [];
          const ok = new Set(own.map((r) => r.id));
          images = want.filter((x) => ok.has(x));
        } else images = [];
      }

      /* 투표 */
      let poll = null;
      if (!isEdit && Array.isArray(b.poll) && b.poll.filter((x) => plain(x)).length) {
        poll = b.poll.map((x) => safeText(x, 40).replace(/\s+/g, " ")).filter(Boolean).slice(0, 5);
        if (myLv < MIN_LV_MEDIA) return bad("투표 만들기는 쿠키 등급(Lv.2)부터 할 수 있어요.");
        if (poll.length < 2) return bad("투표 항목을 두 개 이상 적어 주세요.");
        if (new Set(poll).size !== poll.length) return bad("투표 항목이 겹쳐요.");
        const pg = textGuard(poll.join("\n"), cfg);
        if (pg) return bad(pg);
      }

      const now = Date.now();
      if (!isEdit) {
        const recent = await db.prepare("SELECT COUNT(*) c FROM board_posts WHERE user_id = ? AND created_at > ?").bind(me.id, now - 86400e3).first();
        const tenMin = await db.prepare("SELECT COUNT(*) c FROM board_posts WHERE user_id = ? AND created_at > ?").bind(me.id, now - 10 * 60e3).first();
        if ((tenMin && tenMin.c) >= 3) return bad("글을 너무 자주 올리고 있어요. 10분쯤 쉬었다가 다시 써 주세요.", 429);
        if ((recent && recent.c) >= 15) return bad("하루에 올릴 수 있는 글은 15개까지예요.", 429);
        const same = await db.prepare("SELECT id FROM board_posts WHERE user_id = ? AND body = ? AND created_at > ? AND deleted = 0").bind(me.id, body, now - 3600e3).first();
        if (same) return bad("방금 올린 글과 내용이 같아요.");

        const id = rid(10);
        const stmts = [
          db.prepare(
            `INSERT INTO board_posts (id, board, title, body, user_id, nick, created_at, images, has_poll)
             VALUES (?,?,?,?,?,?,?,?,?)`
          ).bind(id, board, title, body, me.id, me.nickname, now, JSON.stringify(images), poll ? 1 : 0),
        ];
        if (images.length) stmts.push(db.prepare(`UPDATE images SET post_id = ? WHERE id IN (${images.map(() => "?").join(",")}) AND user_id = ?`).bind(id, ...images, me.id));
        if (poll) poll.forEach((label, i) => stmts.push(db.prepare("INSERT INTO poll_options (post_id, idx, label) VALUES (?,?,?)").bind(id, i, label)));
        await db.batch(stmts);

        const gained = plain(body).length >= 20 ? await award(env, me.id, "post", { ref: id, cfg }) : null;
        const badges = await checkBadges(env, me.id, ["post"]);
        return json({ ok: true, id, gained, badges }, 201);
      }

      await db.prepare("UPDATE board_posts SET board = ?, title = ?, body = ?, images = ?, updated_at = ? WHERE id = ?")
        .bind(board, title, body, JSON.stringify(images), now, cur.id).run();
      const before = parseArr(cur.images);
      const removed = before.filter((x) => !images.includes(x));
      if (removed.length) await db.prepare(`UPDATE images SET hidden = 1 WHERE id IN (${removed.map(() => "?").join(",")}) AND user_id = ?`).bind(...removed, me.id).run();
      if (images.length) await db.prepare(`UPDATE images SET post_id = ? WHERE id IN (${images.map(() => "?").join(",")}) AND user_id = ?`).bind(cur.id, ...images, me.id).run();
      return json({ ok: true, id: cur.id });
    }

    /* ---------- 글 지우기 ---------- */
    if (route === "delete") {
      const p = await db.prepare("SELECT id, user_id, images FROM board_posts WHERE id = ? AND deleted = 0").bind(safeText(b.id, 20)).first();
      if (!p) return json({ ok: true });
      if (p.user_id !== me.id) return bad("내가 쓴 글만 지울 수 있어요.", 403);
      await db.batch([
        db.prepare("UPDATE board_posts SET deleted = 1, updated_at = ? WHERE id = ?").bind(Date.now(), p.id),
        db.prepare("UPDATE images SET hidden = 1 WHERE post_id = ?").bind(p.id),
      ]);
      await revoke(env, me.id, "post", p.id, "글을 지워 점수를 돌려받았어요.");
      return json({ ok: true });
    }

    /* ---------- 댓글 ---------- */
    if (route === "comment") {
      const p = await db.prepare("SELECT id, user_id, title, hidden, deleted FROM board_posts WHERE id = ?").bind(safeText(b.postId, 20)).first();
      if (!p || p.deleted || p.hidden) return bad("지워졌거나 가려진 글이에요.", 404);
      const body = String(b.body == null ? "" : b.body).replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, 500);
      if (!body) return bad("댓글 내용을 적어 주세요.");
      const g = textGuard(body, cfg);
      if (g) return bad(g);
      const now = Date.now();
      const burst = await db.prepare("SELECT COUNT(*) c FROM board_comments WHERE user_id = ? AND created_at > ?").bind(me.id, now - 5 * 60e3).first();
      if ((burst && burst.c) >= 8) return bad("댓글을 너무 빨리 달고 있어요. 잠깐 쉬었다 해 주세요.", 429);

      let parent = null;
      if (b.parentId) {
        parent = await db.prepare("SELECT id, parent_id, user_id, post_id FROM board_comments WHERE id = ?").bind(safeText(b.parentId, 20)).first();
        if (!parent || parent.post_id !== p.id) return bad("답글을 달 댓글을 찾지 못했어요.");
        if (parent.parent_id) parent = await db.prepare("SELECT id, parent_id, user_id, post_id FROM board_comments WHERE id = ?").bind(parent.parent_id).first() || parent;
      }
      const id = rid(10);
      await db.batch([
        db.prepare("INSERT INTO board_comments (id, post_id, parent_id, user_id, nick, body, created_at) VALUES (?,?,?,?,?,?,?)")
          .bind(id, p.id, parent ? parent.id : null, me.id, me.nickname, body, now),
        db.prepare("UPDATE board_posts SET comments = comments + 1 WHERE id = ?").bind(p.id),
      ]);
      const link = `/board/${p.id}#c-${id}`;
      if (p.user_id && p.user_id !== me.id)
        await notify(env, p.user_id, "comment", `${me.nickname}님이 내 글 「${p.title}」에 댓글을 남겼어요.`, link);
      if (parent && parent.user_id && parent.user_id !== me.id && parent.user_id !== p.user_id)
        await notify(env, parent.user_id, "reply", `${me.nickname}님이 내 댓글에 답글을 남겼어요.`, link);
      const gained = plain(body).length >= 5 ? await award(env, me.id, "comment", { ref: id, cfg }) : null;
      const badges = await checkBadges(env, me.id, ["comment"]);
      return json({ ok: true, id, gained, badges }, 201);
    }

    if (route === "comment/delete") {
      const c = await db.prepare("SELECT id, user_id, post_id, deleted FROM board_comments WHERE id = ?").bind(safeText(b.id, 20)).first();
      if (!c || c.deleted) return json({ ok: true });
      if (c.user_id !== me.id) return bad("내가 쓴 댓글만 지울 수 있어요.", 403);
      await db.batch([
        db.prepare("UPDATE board_comments SET deleted = 1 WHERE id = ?").bind(c.id),
        db.prepare("UPDATE board_posts SET comments = MAX(0, comments - 1) WHERE id = ?").bind(c.post_id),
      ]);
      await revoke(env, me.id, "comment", c.id, "댓글을 지워 점수를 돌려받았어요.");
      return json({ ok: true });
    }

    /* ---------- 공감 ---------- */
    if (route === "like") {
      const kind = b.kind === "comment" ? "comment" : "post";
      const id = safeText(b.id, 20);
      const t = kind === "post"
        ? await db.prepare("SELECT id, user_id, title, likes, hidden, deleted FROM board_posts WHERE id = ?").bind(id).first()
        : await db.prepare("SELECT c.id, c.user_id, c.likes, c.hidden, c.deleted, c.post_id, p.title FROM board_comments c JOIN board_posts p ON p.id = c.post_id WHERE c.id = ?").bind(id).first();
      if (!t || t.deleted || t.hidden) return bad("지워졌거나 가려진 글이에요.", 404);
      if (t.user_id === me.id) return bad("내 글에는 공감을 누를 수 없어요.");
      const table = kind === "post" ? "board_posts" : "board_comments";
      const had = await db.prepare("SELECT 1 x FROM board_likes WHERE kind = ? AND target_id = ? AND user_id = ?").bind(kind, id, me.id).first();
      if (had) {
        await db.batch([
          db.prepare("DELETE FROM board_likes WHERE kind = ? AND target_id = ? AND user_id = ?").bind(kind, id, me.id),
          db.prepare(`UPDATE ${table} SET likes = MAX(0, likes - 1) WHERE id = ?`).bind(id),
        ]);
        return json({ ok: true, liked: false, likes: Math.max(0, t.likes - 1) });
      }
      await db.batch([
        db.prepare("INSERT OR IGNORE INTO board_likes (kind, target_id, user_id, created_at) VALUES (?,?,?,?)").bind(kind, id, me.id, Date.now()),
        db.prepare(`UPDATE ${table} SET likes = likes + 1 WHERE id = ?`).bind(id),
      ]);
      const likes = t.likes + 1;
      const gained = await award(env, me.id, "like_give", { ref: `${kind}:${id}`, cfg });
      if (t.user_id && t.user_id !== ADMIN_UID) {
        await award(env, t.user_id, "liked", { ref: `${kind}:${id}:${me.id}`, cfg });
        const postId = kind === "post" ? id : t.post_id;
        if (kind === "post" && likes === 1)
          await notify(env, t.user_id, "like", `내 글 「${t.title}」에 첫 공감이 달렸어요.`, `/board/${id}`);
        if (kind === "post" && likes >= 10) {
          const best = await award(env, t.user_id, "best_post", { ref: id, cfg });
          if (best) await notify(env, t.user_id, "best", `「${t.title}」 글이 공감 10개를 받아 인기글이 됐어요.`, `/board/${id}`);
        }
        if (kind === "comment" && likes === 1)
          await notify(env, t.user_id, "like", "내 댓글에 첫 공감이 달렸어요.", `/board/${postId}#c-${id}`);
        await checkBadges(env, t.user_id, ["liked"]);
      }
      return json({ ok: true, liked: true, likes, gained });
    }

    /* ---------- 스크랩 ---------- */
    if (route === "scrap") {
      const id = safeText(b.id, 20);
      const had = await db.prepare("SELECT 1 x FROM board_scraps WHERE post_id = ? AND user_id = ?").bind(id, me.id).first();
      if (had) {
        await db.prepare("DELETE FROM board_scraps WHERE post_id = ? AND user_id = ?").bind(id, me.id).run();
        return json({ ok: true, scrapped: false });
      }
      const p = await db.prepare("SELECT id FROM board_posts WHERE id = ? AND deleted = 0 AND hidden = 0").bind(id).first();
      if (!p) return bad("지워졌거나 가려진 글이에요.", 404);
      await db.prepare("INSERT OR IGNORE INTO board_scraps (post_id, user_id, created_at) VALUES (?,?,?)").bind(id, me.id, Date.now()).run();
      return json({ ok: true, scrapped: true });
    }

    /* ---------- 투표 ---------- */
    if (route === "vote") {
      const id = safeText(b.postId, 20);
      const idx = Number(b.idx);
      const p = await db.prepare("SELECT id, has_poll, deleted, hidden FROM board_posts WHERE id = ?").bind(id).first();
      if (!p || !p.has_poll || p.deleted || p.hidden) return bad("투표를 찾지 못했어요.", 404);
      const opt = await db.prepare("SELECT idx FROM poll_options WHERE post_id = ? AND idx = ?").bind(id, idx).first();
      if (!opt) return bad("항목을 다시 골라 주세요.");
      const r = await db.prepare("INSERT OR IGNORE INTO poll_votes (post_id, user_id, idx, created_at) VALUES (?,?,?,?)").bind(id, me.id, idx, Date.now()).run();
      let gained = null;
      if (r.meta && r.meta.changes) {
        await db.prepare("UPDATE poll_options SET votes = votes + 1 WHERE post_id = ? AND idx = ?").bind(id, idx).run();
        gained = await award(env, me.id, "vote", { ref: id, cfg });
        await checkBadges(env, me.id, ["vote"]);
      }
      const opts = (await db.prepare("SELECT idx, label, votes FROM poll_options WHERE post_id = ? ORDER BY idx").bind(id).all()).results || [];
      const mine = await db.prepare("SELECT idx FROM poll_votes WHERE post_id = ? AND user_id = ?").bind(id, me.id).first();
      return json({ ok: true, gained, poll: { options: opts, total: opts.reduce((a, o) => a + o.votes, 0), myVote: mine ? mine.idx : null } });
    }

    return json({ message: "없는 주소예요." }, 404);
  } catch (e) {
    return json({ message: "처리 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요.", detail: String((e && e.message) || e).slice(0, 160) }, 500);
  }
}

/* ---------- 사진 올리기 ----------
   화면에서 긴 변 1280px 이하 JPEG 로 줄여서 보냅니다. 900KB 를 넘으면 받지 않아요. */
async function uploadImage(request, env, me, myLv) {
  const block = writeBlock(me);
  if (block) return bad(block, me ? 403 : 401);
  if (myLv < MIN_LV_MEDIA) return bad("사진 첨부는 쿠키 등급(Lv.2)부터 할 수 있어요.", 403);
  const type = (request.headers.get("Content-Type") || "").split(";")[0].trim();
  if (!["image/jpeg", "image/png", "image/webp"].includes(type)) return bad("JPG·PNG·WEBP 사진만 올릴 수 있어요.");
  const buf = await request.arrayBuffer();
  if (!buf.byteLength) return bad("사진이 비어 있어요.");
  if (buf.byteLength > 900 * 1024) return bad("사진이 너무 커요. 조금 작은 사진으로 올려 주세요.");
  const h = new Uint8Array(buf.slice(0, 12));
  const isJpg = h[0] === 0xff && h[1] === 0xd8 && h[2] === 0xff;
  const isPng = h[0] === 0x89 && h[1] === 0x50 && h[2] === 0x4e && h[3] === 0x47;
  const isWebp = h[0] === 0x52 && h[1] === 0x49 && h[2] === 0x46 && h[3] === 0x46 && h[8] === 0x57 && h[9] === 0x45 && h[10] === 0x42 && h[11] === 0x50;
  const mime = isJpg ? "image/jpeg" : isPng ? "image/png" : isWebp ? "image/webp" : null;
  if (!mime) return bad("사진 파일이 아니에요.");

  const db = env.MINGLE_DB;
  const now = Date.now();
  const today = await db.prepare("SELECT COUNT(*) c FROM images WHERE user_id = ? AND created_at > ?").bind(me.id, now - 86400e3).first();
  if ((today && today.c) >= 20) return bad("사진은 하루 20장까지 올릴 수 있어요.", 429);
  // 글에 붙지 않은 채 하루가 지난 사진은 정리합니다.
  await db.prepare("DELETE FROM images WHERE user_id = ? AND post_id IS NULL AND created_at < ?").bind(me.id, now - 86400e3).run();

  const id = rid(14);
  const w = Number(request.headers.get("X-Width")) || null;
  const hh = Number(request.headers.get("X-Height")) || null;
  await db.prepare("INSERT INTO images (id, user_id, mime, data, w, h, bytes, created_at) VALUES (?,?,?,?,?,?,?,?)")
    .bind(id, me.id, mime, buf, w, hh, buf.byteLength, now).run();
  return json({ ok: true, id, url: `/api/img/${id}` }, 201);
}
