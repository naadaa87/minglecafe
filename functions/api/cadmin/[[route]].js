/**
 * 커뮤니티 관리자 API — /api/cadmin/*   (로그인: 기존 관리자 PIN 쿠키)
 *
 *  GET  overview                              오늘 숫자
 *  GET  members?q&sort&status&page · member?id
 *  POST member/points {id,amount,memo}        점수 지급·차감
 *  POST member/badge  {id,badge,remove}       특별 뱃지 수여·회수
 *  POST member/status {id,status,days,memo}   활동 정지·해제
 *  POST member/role   {id,role,level}         호스트 지정·신뢰 단계
 *  POST member/message {id,text}              운영팀 알림 보내기
 *  GET  posts?board&state&q&page · comments?postId&q&page
 *  POST post/set {id,pinned,hidden,board} · post/delete {id,restore}
 *  POST comment/set {id,hidden}
 *  POST notice {id?,board,title,body,pinned,poll[]}   운영팀 이름으로 글 쓰기·고치기
 *  GET/POST game                              점수 규칙·등급 기준·금지어
 *  GET/POST quiz                              오늘의 퀴즈 문제
 *  GET  rank?month · POST rank/award {month,top,bonus}   이달의 이웃 시상
 *  GET  meetup?id · POST meetup/attend {id,userId,undo}  모임 참석 확인
 *  GET  report-target?type&id                 신고된 글 미리보기
 *  GET  legacy · POST legacy/migrate          예전 밍글보드(KV) 글 옮기기
 */
import { json, bad, safeText } from "../../../lib/util.js";
import { isAdmin, logAction } from "../../../lib/cms.js";
import {
  ready, gameConfig, resetGameCache, award, revoke, giveBadge, notify, checkBadges, miniUser, staffUser,
  kstDay, dayStart, weekStartDay, ADMIN_UID, ADMIN_NICK, particle,
} from "../../../lib/community.js";
import { BADGE_MAP, BADGES, BOARD_MAP, RULES, GRADES, QUIZ, mergeGame, publicGame, gradeOf, logLabel } from "../../../lib/game.js";

const PAGE = 30;
const rid = (n = 10) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (x) => "abcdefghijkmnpqrstuvwxyz23456789"[x % 32]).join("");
const parseArr = (v) => { try { const a = JSON.parse(v || "[]"); return Array.isArray(a) ? a : []; } catch { return []; } };
const n = (v) => Number(v) || 0;

export async function onRequest(context) {
  const { request, env, params } = context;
  if (!(await isAdmin(request, env))) return bad("관리자 로그인이 필요해요.", 401);
  if (!env.MINGLE_DB) return json({ message: "D1(MINGLE_DB)이 연결되지 않았어요." }, 503);
  const route = (Array.isArray(params.route) ? params.route : [params.route || ""]).join("/");
  const method = request.method;
  const url = new URL(request.url);

  try {
    await ready(env);
    const db = env.MINGLE_DB;
    const cfg = await gameConfig(env, true);
    const day = kstDay();
    const b = method === "POST" ? await request.json().catch(() => ({})) : {};

    /* ---------------- 오늘 숫자 ---------------- */
    if (route === "overview") {
      const t0 = dayStart(day);
      const one = async (sql, ...x) => n((await db.prepare(sql).bind(...x).first() || {}).c);
      const [members, signups, posts, comments, active, hidden, reportsOpen, likes] = await Promise.all([
        one("SELECT COUNT(*) c FROM users WHERE deleted_at IS NULL"),
        one("SELECT COUNT(*) c FROM users WHERE created_at >= ?", t0),
        one("SELECT COUNT(*) c FROM board_posts WHERE created_at >= ? AND deleted = 0", t0),
        one("SELECT COUNT(*) c FROM board_comments WHERE created_at >= ? AND deleted = 0", t0),
        one("SELECT COUNT(DISTINCT user_id) c FROM points_log WHERE day = ?", day),
        one("SELECT COUNT(*) c FROM board_posts WHERE hidden = 1 AND deleted = 0"),
        one("SELECT COUNT(*) c FROM reports WHERE state = 'open'"),
        one("SELECT COUNT(*) c FROM board_likes WHERE created_at >= ?", t0),
      ]);
      const week = (await db.prepare(
        `SELECT u.id, u.nickname, u.points, u.avatar, u.color, u.badge_main, t.s FROM
           (SELECT user_id, SUM(amount) s FROM points_log WHERE created_at >= ? GROUP BY user_id) t
           JOIN users u ON u.id = t.user_id WHERE u.deleted_at IS NULL AND t.s > 0 ORDER BY t.s DESC LIMIT 5`
      ).bind(dayStart(weekStartDay(day))).all()).results || [];
      const grades = (await db.prepare("SELECT COALESCE(points,0) p FROM users WHERE deleted_at IS NULL").all()).results || [];
      const dist = cfg.grades.map((g) => ({ lv: g.lv, name: g.name, count: 0 }));
      for (const r of grades) dist[gradeOf(n(r.p), cfg.grades).lv - 1].count++;
      return json({ members, signups, posts, comments, active, hidden, reportsOpen, likes, week: week.map((r) => ({ ...miniUser(r, cfg), value: n(r.s) })), grades: dist });
    }

    /* ---------------- 회원 ---------------- */
    if (route === "members") {
      const q = safeText(url.searchParams.get("q"), 40);
      const status = url.searchParams.get("status") || "";
      const sorts = {
        points: "COALESCE(u.points,0) DESC", recent: "u.created_at DESC", seen: "COALESCE(u.last_seen,0) DESC",
        posts: "posts DESC", name: "u.nickname COLLATE NOCASE",
      };
      const sort = sorts[url.searchParams.get("sort")] ? url.searchParams.get("sort") : "points";
      const page = Math.max(1, n(url.searchParams.get("page")) || 1);
      const where = ["u.deleted_at IS NULL"];
      const binds = [];
      if (q) { where.push("(u.nickname LIKE ? OR u.email LIKE ?)"); binds.push(`%${q}%`, `%${q}%`); }
      if (status === "suspended") where.push("u.status = 'suspended'");
      if (status === "host") where.push("u.role = 'host'");
      const rows = (await db.prepare(
        `SELECT u.id, u.nickname, u.email, u.provider, u.points, u.avatar, u.color, u.badge_main, u.role, u.level, u.status,
                u.suspended_until, u.created_at, u.last_seen, u.streak,
                (SELECT COUNT(*) FROM board_posts p WHERE p.user_id = u.id AND p.deleted = 0) posts,
                (SELECT COUNT(*) FROM board_comments c WHERE c.user_id = u.id AND c.deleted = 0) comments,
                (SELECT COUNT(*) FROM user_badges g WHERE g.user_id = u.id) badges,
                (SELECT COUNT(*) FROM checkins k WHERE k.user_id = u.id) checkins
           FROM users u WHERE ${where.join(" AND ")} ORDER BY ${sorts[sort]} LIMIT ? OFFSET ?`
      ).bind(...binds, PAGE + 1, (page - 1) * PAGE).all()).results || [];
      const total = n((await db.prepare(`SELECT COUNT(*) c FROM users u WHERE ${where.join(" AND ")}`).bind(...binds).first() || {}).c);
      return json({
        total, page, hasMore: rows.length > PAGE,
        items: rows.slice(0, PAGE).map((r) => ({
          ...miniUser(r, cfg), email: r.email || "", provider: r.provider || "email", points: n(r.points), role: r.role || "member",
          level: n(r.level) || 1, status: r.status === "suspended" && (!r.suspended_until || r.suspended_until > Date.now()) ? "suspended" : "active",
          suspendedUntil: r.suspended_until || null, createdAt: r.created_at, lastSeen: r.last_seen || null, streak: n(r.streak),
          posts: n(r.posts), comments: n(r.comments), badges: n(r.badges), checkins: n(r.checkins),
        })),
      });
    }

    if (route === "member") {
      const id = safeText(url.searchParams.get("id"), 60);
      const u = await db.prepare("SELECT * FROM users WHERE id = ?").bind(id).first();
      if (!u) return bad("회원을 찾지 못했어요.", 404);
      const [ids, log, badges, posts, comments, ck, reports, apps] = await Promise.all([
        db.prepare("SELECT provider, email, created_at FROM user_identities WHERE user_id = ?").bind(id).all(),
        db.prepare("SELECT kind, amount, memo, ref, created_at FROM points_log WHERE user_id = ? ORDER BY id DESC LIMIT 60").bind(id).all(),
        db.prepare("SELECT badge, awarded_at, memo FROM user_badges WHERE user_id = ? ORDER BY awarded_at DESC").bind(id).all(),
        db.prepare("SELECT id, board, title, created_at, likes, comments, hidden, deleted FROM board_posts WHERE user_id = ? ORDER BY created_at DESC LIMIT 20").bind(id).all(),
        db.prepare("SELECT c.id, c.body, c.created_at, c.hidden, c.deleted, c.post_id FROM board_comments c WHERE c.user_id = ? ORDER BY c.created_at DESC LIMIT 20").bind(id).all(),
        db.prepare("SELECT COUNT(*) c, MAX(day) last FROM checkins WHERE user_id = ?").bind(id).first(),
        db.prepare(
          `SELECT r.reason, r.created_at, r.state, r.target_type FROM reports r
            WHERE (r.target_type = 'user' AND r.target_id = ?1)
               OR (r.target_type = 'post' AND r.target_id IN (SELECT id FROM board_posts WHERE user_id = ?1))
               OR (r.target_type = 'comment' AND r.target_id IN (SELECT id FROM board_comments WHERE user_id = ?1))
            ORDER BY r.created_at DESC LIMIT 20`
        ).bind(id).all(),
        db.prepare("SELECT a.state, m.title, m.id FROM applications a JOIN meetups m ON m.id = a.meetup_id WHERE a.user_id = ? ORDER BY a.created_at DESC LIMIT 20").bind(id).all(),
      ]);
      return json({
        user: {
          ...miniUser(u, cfg), email: u.email || "", provider: u.provider || "email", points: n(u.points), role: u.role || "member",
          level: n(u.level) || 1, status: u.status || "active", suspendedUntil: u.suspended_until || null, statusMemo: u.status_memo || "",
          bio: u.bio || "", interests: parseArr(u.interests), createdAt: u.created_at, lastSeen: u.last_seen || null, deleted: !!u.deleted_at,
          streak: n(u.streak), bestStreak: n(u.best_streak), marketing: !!u.marketing, rankHidden: !!u.rank_hidden,
          checkins: n(ck && ck.c), lastCheckin: (ck && ck.last) || null,
        },
        identities: (ids.results || []).map((r) => ({ provider: r.provider, email: r.email || "", at: r.created_at })),
        points: (log.results || []).map((r) => ({ kind: r.kind, label: logLabel(r.kind, r.ref), amount: r.amount, memo: r.memo || "", at: r.created_at })),
        badges: (badges.results || []).map((r) => ({ id: r.badge, name: (BADGE_MAP[r.badge] || {}).name || r.badge, glyph: (BADGE_MAP[r.badge] || {}).glyph || "", at: r.awarded_at, memo: r.memo || "" })),
        posts: (posts.results || []).map((p) => ({ id: p.id, board: p.board, title: p.title, at: p.created_at, likes: p.likes, comments: p.comments, hidden: !!p.hidden, deleted: !!p.deleted })),
        comments: (comments.results || []).map((c) => ({ id: c.id, body: c.body, at: c.created_at, hidden: !!c.hidden, deleted: !!c.deleted, postId: c.post_id })),
        reports: reports.results || [],
        meetups: (apps.results || []).map((a) => ({ id: a.id, title: a.title, state: a.state })),
      });
    }

    if (route === "member/points" && method === "POST") {
      const id = safeText(b.id, 60);
      const amount = Math.round(n(b.amount));
      const memo = safeText(b.memo, 80);
      if (!amount || Math.abs(amount) > 10000) return bad("점수를 -10000 ~ 10000 사이로 적어 주세요.");
      if (!memo) return bad("이유를 적어 주세요. 회원에게도 보여요.");
      const r = await award(env, id, "admin", { amount, memo, ignoreCap: true, cfg });
      if (!r) return bad("점수를 바꾸지 못했어요.");
      await notify(env, id, "admin", `운영팀이 ${amount > 0 ? "+" + amount : amount}점을 ${amount > 0 ? "드렸어요" : "조정했어요"}. 이유: ${memo}`, "/account/me#points");
      await logAction(env, "회원 점수 " + (amount > 0 ? "지급" : "차감"), `${amount}점 · ${memo}`);
      return json({ ok: true, points: r.points });
    }

    if (route === "member/badge" && method === "POST") {
      const id = safeText(b.id, 60);
      const badge = String(b.badge || "");
      if (!BADGE_MAP[badge]) return bad("뱃지를 골라 주세요.");
      if (b.remove) {
        await db.prepare("DELETE FROM user_badges WHERE user_id = ? AND badge = ?").bind(id, badge).run();
        await logAction(env, "뱃지 회수", BADGE_MAP[badge].name);
        return json({ ok: true });
      }
      const ok = await giveBadge(env, id, badge, safeText(b.memo, 80) || "운영팀 수여");
      await logAction(env, "뱃지 수여", BADGE_MAP[badge].name);
      return json({ ok: true, already: !ok });
    }

    if (route === "member/status" && method === "POST") {
      const id = safeText(b.id, 60);
      const memo = safeText(b.memo, 120);
      if (b.status === "suspended") {
        const days = Math.max(0, Math.min(3650, n(b.days)));
        const until = days ? Date.now() + days * 86400e3 : null;
        await db.prepare("UPDATE users SET status = 'suspended', suspended_until = ?, status_memo = ? WHERE id = ?").bind(until, memo, id).run();
        await notify(env, id, "admin", `커뮤니티 활동이 ${days ? days + "일 동안" : "당분간"} 제한됐어요.${memo ? " 사유: " + memo : ""} 궁금한 점은 카카오톡 채널로 문의해 주세요.`, null);
        await logAction(env, "회원 활동 정지", `${days ? days + "일" : "기한 없음"} · ${memo}`);
      } else {
        await db.prepare("UPDATE users SET status = 'active', suspended_until = NULL, status_memo = ? WHERE id = ?").bind(memo, id).run();
        await notify(env, id, "admin", "커뮤니티 활동 제한이 풀렸어요. 다시 반가워요.", "/community");
        await logAction(env, "회원 활동 정지 해제", memo);
      }
      return json({ ok: true });
    }

    if (route === "member/role" && method === "POST") {
      const id = safeText(b.id, 60);
      const role = ["member", "host"].includes(b.role) ? b.role : "member";
      const level = Math.max(1, Math.min(5, n(b.level) || 1));
      await db.prepare("UPDATE users SET role = ?, level = ? WHERE id = ?").bind(role, level, id).run();
      if (role === "host") await notify(env, id, "admin", "밍글 호스트가 됐어요. 이제 여는 모임이 바로 공개돼요.", "/community#meetups");
      await logAction(env, "회원 역할 변경", `${role} · 단계 ${level}`);
      return json({ ok: true });
    }

    if (route === "member/message" && method === "POST") {
      const id = safeText(b.id, 60);
      const text = safeText(b.text, 180);
      if (text.length < 2) return bad("보낼 내용을 적어 주세요.");
      await notify(env, id, "admin", "운영팀: " + text, safeText(b.link, 120) || null);
      await logAction(env, "회원에게 알림 보냄", text.slice(0, 60));
      return json({ ok: true });
    }

    /* ---------------- 게시판 ---------------- */
    if (route === "posts") {
      const board = url.searchParams.get("board") || "";
      const state = url.searchParams.get("state") || "all";
      const q = safeText(url.searchParams.get("q"), 40);
      const page = Math.max(1, n(url.searchParams.get("page")) || 1);
      const where = [];
      const binds = [];
      if (state === "hidden") where.push("p.hidden = 1 AND p.deleted = 0");
      else if (state === "deleted") where.push("p.deleted = 1");
      else if (state === "pinned") where.push("p.pinned = 1 AND p.deleted = 0");
      else if (state === "reported") where.push("p.id IN (SELECT target_id FROM reports WHERE target_type = 'post' AND state = 'open')");
      else where.push("p.deleted = 0");
      if (board && BOARD_MAP[board]) { where.push("p.board = ?"); binds.push(board); }
      if (q) { where.push("(p.title LIKE ? OR p.body LIKE ? OR p.nick LIKE ?)"); binds.push(`%${q}%`, `%${q}%`, `%${q}%`); }
      const rows = (await db.prepare(
        `SELECT p.id, p.board, p.title, substr(p.body,1,140) excerpt, p.user_id, p.nick, p.created_at, p.likes, p.comments, p.views,
                p.pinned, p.hidden, p.deleted, p.images, p.has_poll, p.legacy,
                (SELECT COUNT(*) FROM reports r WHERE r.target_type = 'post' AND r.target_id = p.id AND r.state = 'open') reports
           FROM board_posts p WHERE ${where.join(" AND ")} ORDER BY p.created_at DESC LIMIT ? OFFSET ?`
      ).bind(...binds, PAGE + 1, (page - 1) * PAGE).all()).results || [];
      return json({
        page, hasMore: rows.length > PAGE,
        items: rows.slice(0, PAGE).map((p) => ({
          id: p.id, board: p.board, title: p.title, excerpt: p.excerpt, userId: p.user_id, nick: p.nick, at: p.created_at,
          likes: p.likes, comments: p.comments, views: p.views, pinned: !!p.pinned, hidden: !!p.hidden, deleted: !!p.deleted,
          images: parseArr(p.images).length, poll: !!p.has_poll, legacy: !!p.legacy, reports: n(p.reports), staff: p.user_id === ADMIN_UID,
        })),
      });
    }

    if (route === "post/set" && method === "POST") {
      const id = safeText(b.id, 20);
      const p = await db.prepare("SELECT id, user_id, title, hidden FROM board_posts WHERE id = ?").bind(id).first();
      if (!p) return bad("글을 찾지 못했어요.", 404);
      if (b.pinned !== undefined) await db.prepare("UPDATE board_posts SET pinned = ? WHERE id = ?").bind(b.pinned ? 1 : 0, id).run();
      if (b.board !== undefined && BOARD_MAP[b.board]) await db.prepare("UPDATE board_posts SET board = ? WHERE id = ?").bind(b.board, id).run();
      if (b.hidden !== undefined) {
        await db.prepare("UPDATE board_posts SET hidden = ? WHERE id = ?").bind(b.hidden ? 1 : 0, id).run();
        await db.prepare("UPDATE images SET hidden = ? WHERE post_id = ?").bind(b.hidden ? 1 : 0, id).run();
        if (b.hidden && !p.hidden && p.user_id)
          await notify(env, p.user_id, "admin", `내 글 「${p.title}」${particle(p.title, "이/가")} 운영 정책에 따라 가려졌어요. 궁금한 점은 카카오톡 채널로 문의해 주세요.`, null);
        if (b.resolveReports) await db.prepare("UPDATE reports SET state = 'done' WHERE target_type = 'post' AND target_id = ?").bind(id).run();
      }
      await logAction(env, "게시글 상태 변경", `${p.title} · ${JSON.stringify({ pinned: b.pinned, hidden: b.hidden, board: b.board })}`);
      return json({ ok: true });
    }

    if (route === "post/delete" && method === "POST") {
      const id = safeText(b.id, 20);
      const p = await db.prepare("SELECT id, user_id, title FROM board_posts WHERE id = ?").bind(id).first();
      if (!p) return bad("글을 찾지 못했어요.", 404);
      if (b.restore) {
        await db.prepare("UPDATE board_posts SET deleted = 0 WHERE id = ?").bind(id).run();
        await db.prepare("UPDATE images SET hidden = 0 WHERE post_id = ?").bind(id).run();
        await logAction(env, "게시글 되살림", p.title);
        return json({ ok: true });
      }
      await db.batch([
        db.prepare("UPDATE board_posts SET deleted = 1 WHERE id = ?").bind(id),
        db.prepare("UPDATE images SET hidden = 1 WHERE post_id = ?").bind(id),
        db.prepare("UPDATE reports SET state = 'done' WHERE target_type = 'post' AND target_id = ?").bind(id),
      ]);
      if (p.user_id && p.user_id !== ADMIN_UID) {
        await revoke(env, p.user_id, "post", id, "운영 정책에 따라 지워진 글의 점수를 회수했어요.");
        if (b.notify !== false) await notify(env, p.user_id, "admin", `내 글 「${p.title}」${particle(p.title, "이/가")} 운영 정책에 따라 삭제됐어요.`, null);
      }
      await logAction(env, "게시글 삭제", p.title);
      return json({ ok: true });
    }

    if (route === "comments") {
      const postId = safeText(url.searchParams.get("postId"), 20);
      const q = safeText(url.searchParams.get("q"), 40);
      const page = Math.max(1, n(url.searchParams.get("page")) || 1);
      const where = ["1 = 1"];
      const binds = [];
      if (postId) { where.push("c.post_id = ?"); binds.push(postId); }
      if (q) { where.push("(c.body LIKE ? OR c.nick LIKE ?)"); binds.push(`%${q}%`, `%${q}%`); }
      if (url.searchParams.get("state") === "reported") where.push("c.id IN (SELECT target_id FROM reports WHERE target_type = 'comment' AND state = 'open')");
      const rows = (await db.prepare(
        `SELECT c.id, c.post_id, c.user_id, c.nick, c.body, c.created_at, c.likes, c.hidden, c.deleted, p.title,
                (SELECT COUNT(*) FROM reports r WHERE r.target_type = 'comment' AND r.target_id = c.id AND r.state = 'open') reports
           FROM board_comments c LEFT JOIN board_posts p ON p.id = c.post_id
          WHERE ${where.join(" AND ")} ORDER BY c.created_at DESC LIMIT ? OFFSET ?`
      ).bind(...binds, PAGE + 1, (page - 1) * PAGE).all()).results || [];
      return json({
        page, hasMore: rows.length > PAGE,
        items: rows.slice(0, PAGE).map((c) => ({ id: c.id, postId: c.post_id, postTitle: c.title || "", userId: c.user_id, nick: c.nick, body: c.body, at: c.created_at, likes: c.likes, hidden: !!c.hidden, deleted: !!c.deleted, reports: n(c.reports) })),
      });
    }

    if (route === "comment/set" && method === "POST") {
      const id = safeText(b.id, 20);
      const c = await db.prepare("SELECT id, user_id FROM board_comments WHERE id = ?").bind(id).first();
      if (!c) return bad("댓글을 찾지 못했어요.", 404);
      await db.prepare("UPDATE board_comments SET hidden = ? WHERE id = ?").bind(b.hidden ? 1 : 0, id).run();
      if (b.hidden) {
        await db.prepare("UPDATE reports SET state = 'done' WHERE target_type = 'comment' AND target_id = ?").bind(id).run();
        if (c.user_id && c.user_id !== ADMIN_UID) await revoke(env, c.user_id, "comment", id, "운영 정책에 따라 가려진 댓글의 점수를 회수했어요.");
      }
      await logAction(env, b.hidden ? "댓글 가림" : "댓글 다시 보임", id);
      return json({ ok: true });
    }

    /* 운영팀 이름으로 글 쓰기 (공지·투표) */
    if (route === "notice" && method === "POST") {
      const board = BOARD_MAP[b.board] ? b.board : "notice";
      const title = safeText(b.title, 60);
      const body = String(b.body || "").replace(/\r\n?/g, "\n").trim().slice(0, 5000);
      if (title.length < 2 || body.length < 2) return bad("제목과 내용을 적어 주세요.");
      const now = Date.now();
      if (b.id) {
        const cur = await db.prepare("SELECT id FROM board_posts WHERE id = ? AND user_id = ?").bind(safeText(b.id, 20), ADMIN_UID).first();
        if (!cur) return bad("운영팀 글만 여기서 고칠 수 있어요.");
        await db.prepare("UPDATE board_posts SET board = ?, title = ?, body = ?, pinned = ?, updated_at = ? WHERE id = ?")
          .bind(board, title, body, b.pinned ? 1 : 0, now, cur.id).run();
        await logAction(env, "운영팀 글 고침", title);
        return json({ ok: true, id: cur.id });
      }
      const poll = Array.isArray(b.poll) ? b.poll.map((x) => safeText(x, 40)).filter(Boolean).slice(0, 6) : [];
      if (poll.length === 1) return bad("투표 항목은 두 개 이상 적어 주세요.");
      const id = rid(10);
      const stmts = [db.prepare(
        "INSERT INTO board_posts (id, board, title, body, user_id, nick, created_at, pinned, has_poll) VALUES (?,?,?,?,?,?,?,?,?)"
      ).bind(id, board, title, body, ADMIN_UID, ADMIN_NICK, now, b.pinned ? 1 : 0, poll.length ? 1 : 0)];
      poll.forEach((label, i) => stmts.push(db.prepare("INSERT INTO poll_options (post_id, idx, label) VALUES (?,?,?)").bind(id, i, label)));
      await db.batch(stmts);
      await logAction(env, "운영팀 글 씀", `[${BOARD_MAP[board].name}] ${title}`);
      return json({ ok: true, id }, 201);
    }

    /* ---------------- 점수 규칙 · 등급 · 금지어 ---------------- */
    if (route === "game" && method === "GET") {
      const raw = env.MINGLE_KV ? await env.MINGLE_KV.get("cms:game", "json") : null;
      return json({ config: cfg, defaults: { rules: RULES, grades: GRADES }, raw: raw || {}, public: publicGame(cfg) });
    }
    if (route === "game" && method === "POST") {
      if (!env.MINGLE_KV) return json({ message: "KV가 연결되지 않았어요." }, 503);
      const rules = {};
      for (const k of Object.keys(RULES)) {
        const x = (b.rules || {})[k];
        if (!x) continue;
        rules[k] = { amount: x.amount === "" ? "" : n(x.amount), cap: x.cap === "" ? "" : n(x.cap), off: !!x.off };
      }
      const grades = {};
      for (const g of GRADES) {
        const x = (b.grades || {})[g.lv];
        if (!x) continue;
        grades[g.lv] = { min: x.min === "" ? "" : n(x.min), perkText: safeText(x.perkText, 120) };
      }
      const banned = Array.isArray(b.banned) ? b.banned : String(b.banned || "").split(/[\n,]/);
      const save = { rules, grades, draw: b.draw || {}, banned: banned.map((w) => safeText(w, 30)).filter(Boolean).slice(0, 200), updatedAt: Date.now() };
      const merged = mergeGame(save);
      await env.MINGLE_KV.put("cms:game", JSON.stringify(save));
      resetGameCache();
      await logAction(env, "등급·점수 규칙 저장", `금지어 ${save.banned.length}개`);
      return json({ ok: true, config: merged });
    }

    /* ---------------- 퀴즈 ---------------- */
    if (route === "quiz" && method === "GET") {
      const v = env.MINGLE_KV ? await env.MINGLE_KV.get("cms:quiz", "json") : null;
      return json({ items: (v && v.items) || QUIZ, custom: !!(v && v.items), defaults: QUIZ.length });
    }
    if (route === "quiz" && method === "POST") {
      if (!env.MINGLE_KV) return json({ message: "KV가 연결되지 않았어요." }, 503);
      if (b.reset) { await env.MINGLE_KV.delete("cms:quiz"); await logAction(env, "퀴즈 기본값으로 되돌림"); return json({ ok: true, items: QUIZ }); }
      const items = (Array.isArray(b.items) ? b.items : []).slice(0, 200).map((x) => ({
        q: safeText(x.q, 120), o: (Array.isArray(x.o) ? x.o : []).map((o) => safeText(o, 60)).filter(Boolean).slice(0, 4),
        a: Math.max(0, n(x.a)), e: safeText(x.e, 200), link: /^\/[^\s]*$/.test(String(x.link || "")) ? safeText(x.link, 120) : "",
      })).filter((x) => x.q && x.o.length >= 2 && x.a < x.o.length);
      if (!items.length) return bad("문제가 하나 이상 있어야 해요.");
      await env.MINGLE_KV.put("cms:quiz", JSON.stringify({ items, updatedAt: Date.now() }));
      await logAction(env, "퀴즈 저장", `${items.length}문제`);
      return json({ ok: true, items });
    }

    /* ---------------- 랭킹 · 이달의 이웃 ---------------- */
    if (route === "rank") {
      const month = /^\d{4}-\d{2}$/.test(url.searchParams.get("month") || "") ? url.searchParams.get("month") : day.slice(0, 7);
      const [y, m] = month.split("-").map(Number);
      const from = Date.parse(`${month}-01T00:00:00+09:00`);
      const to = Date.parse(`${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, "0")}-01T00:00:00+09:00`);
      const rows = (await db.prepare(
        `SELECT u.id, u.nickname, u.points, u.avatar, u.color, u.badge_main, u.rank_hidden, u.status, t.s,
                (SELECT 1 FROM user_badges g WHERE g.user_id = u.id AND g.badge = 'neighbor_month') has_badge
           FROM (SELECT user_id, SUM(amount) s FROM points_log WHERE created_at >= ? AND created_at < ? AND kind <> 'admin' GROUP BY user_id) t
           JOIN users u ON u.id = t.user_id WHERE u.deleted_at IS NULL AND t.s > 0 ORDER BY t.s DESC LIMIT 30`
      ).bind(from, to).all()).results || [];
      const awarded = env.MINGLE_KV ? await env.MINGLE_KV.get("cms:monthaward:" + month, "json") : null;
      return json({ month, awarded, items: rows.map((r, i) => ({ rank: i + 1, value: n(r.s), hidden: !!r.rank_hidden, suspended: r.status === "suspended", hasBadge: !!r.has_badge, ...miniUser(r, cfg) })) });
    }
    if (route === "rank/award" && method === "POST") {
      const month = /^\d{4}-\d{2}$/.test(b.month || "") ? b.month : null;
      if (!month) return bad("어느 달인지 골라 주세요.");
      const ids = (Array.isArray(b.ids) ? b.ids : []).map((x) => safeText(x, 60)).filter(Boolean).slice(0, 10);
      if (!ids.length) return bad("시상할 회원을 골라 주세요.");
      const bonus = Math.max(0, Math.min(1000, n(b.bonus)));
      const done = [];
      for (const id of ids) {
        await giveBadge(env, id, "neighbor_month", `${month} 이달의 이웃`);
        if (bonus) await award(env, id, "admin", { amount: bonus, ref: `month:${month}`, memo: `${month} 이달의 이웃`, ignoreCap: true, cfg });
        await notify(env, id, "admin", `${Number(month.slice(5))}월 이달의 이웃으로 뽑혔어요. 고마워요.${bonus ? ` 보너스 ${bonus}점을 드렸어요.` : ""}`, "/rank");
        done.push(id);
      }
      if (env.MINGLE_KV) await env.MINGLE_KV.put("cms:monthaward:" + month, JSON.stringify({ ids: done, bonus, at: Date.now() }));
      await logAction(env, "이달의 이웃 시상", `${month} · ${done.length}명`);
      return json({ ok: true, count: done.length });
    }

    /* ---------------- 모임 신청자 · 참석 확인 ---------------- */
    if (route === "meetup") {
      const id = safeText(url.searchParams.get("id"), 60);
      const m = await db.prepare("SELECT * FROM meetups WHERE id = ?").bind(id).first();
      if (!m) return bad("모임을 찾지 못했어요.", 404);
      const r = (await db.prepare("SELECT user_id, nickname, note, state, created_at FROM applications WHERE meetup_id = ? ORDER BY created_at").bind(id).all()).results || [];
      return json({ meetup: m, items: r.map((x) => ({ userId: x.user_id, nickname: x.nickname, note: x.note || "", state: x.state, at: x.created_at })) });
    }
    if (route === "meetup/attend" && method === "POST") {
      const mid = safeText(b.id, 60);
      const uid = safeText(b.userId, 60);
      const m = await db.prepare("SELECT id, title FROM meetups WHERE id = ?").bind(mid).first();
      if (!m) return bad("모임을 찾지 못했어요.", 404);
      const state = b.undo ? "approved" : b.noshow ? "noshow" : "attended";
      await db.prepare("UPDATE applications SET state = ? WHERE meetup_id = ? AND user_id = ?").bind(state, mid, uid).run();
      if (state === "attended") {
        await award(env, uid, "meetup_attend", { ref: mid, cfg });
        await notify(env, uid, "meetup", `모임 「${m.title}」 참석이 확인됐어요.`, "/account/me#activity");
        await checkBadges(env, uid, ["meetup"]);
      }
      await logAction(env, "모임 참석 확인", `${m.title} · ${state}`);
      return json({ ok: true, state });
    }

    /* ---------------- 신고 대상 미리보기 ---------------- */
    if (route === "report-target") {
      const type = url.searchParams.get("type");
      const id = safeText(url.searchParams.get("id"), 120);
      if (type === "post") {
        const p = await db.prepare("SELECT id, board, title, body, nick, user_id, hidden, deleted, created_at FROM board_posts WHERE id = ?").bind(id).first();
        if (p) return json({ kind: "post", id: p.id, title: p.title, body: p.body.slice(0, 400), nick: p.nick, userId: p.user_id, hidden: !!p.hidden, deleted: !!p.deleted, link: `/board/${p.id}` });
      }
      if (type === "comment") {
        const c = await db.prepare("SELECT id, post_id, body, nick, user_id, hidden, deleted FROM board_comments WHERE id = ?").bind(id).first();
        if (c) return json({ kind: "comment", id: c.id, body: c.body, nick: c.nick, userId: c.user_id, hidden: !!c.hidden, deleted: !!c.deleted, link: `/board/${c.post_id}#c-${c.id}` });
      }
      if (type === "user") {
        const u = await db.prepare("SELECT id, nickname FROM users WHERE id = ?").bind(id).first();
        if (u) return json({ kind: "user", id: u.id, nick: u.nickname, userId: u.id, link: `/profile?id=${u.id}` });
      }
      if (type === "meetup") {
        const m = await db.prepare("SELECT id, title, host_nick, host_id, status FROM meetups WHERE id = ?").bind(id).first();
        if (m) return json({ kind: "meetup", id: m.id, title: m.title, nick: m.host_nick, userId: m.host_id, status: m.status });
      }
      return json({ kind: type, missing: true, legacy: id.startsWith("post:") });
    }

    /* ---------------- 예전 밍글보드(KV) 글 옮기기 ---------------- */
    if (route === "legacy") {
      if (!env.MINGLE_KV) return json({ posts: 0, moved: 0 });
      const keys = await kvKeys(env, "post:");
      const moved = n((await db.prepare("SELECT COUNT(*) c FROM board_posts WHERE legacy IS NOT NULL").first() || {}).c);
      return json({ posts: keys.length, moved });
    }
    if (route === "legacy/migrate" && method === "POST") {
      if (!env.MINGLE_KV) return json({ message: "KV가 연결되지 않았어요." }, 503);
      const CAT = { "동네 소식": "free", "추천·후기": "review", "질문·도움": "ask", "나눔·교환": "share", "분실·습득": "lost", "같이 하실 분": "together" };
      const keys = await kvKeys(env, "post:");
      let posts = 0, comments = 0, skipped = 0;
      for (const key of keys) {
        const raw = await env.MINGLE_KV.get(key);
        if (!raw) continue;
        let p; try { p = JSON.parse(raw); } catch { continue; }
        const exists = await db.prepare("SELECT id FROM board_posts WHERE legacy = ?").bind(key).first();
        let postId = exists && exists.id;
        if (!postId) {
          postId = rid(10);
          const body = String(p.content || "").trim();
          const firstLine = body.split("\n")[0].replace(/\s+/g, " ").trim();
          const title = firstLine.length > 30 ? firstLine.slice(0, 29) + "…" : firstLine || "제목 없음";
          let uid = p.uid || null;
          if (uid) { const u = await db.prepare("SELECT id FROM users WHERE id = ?").bind(uid).first(); if (!u) uid = null; }
          await db.prepare(
            `INSERT OR IGNORE INTO board_posts (id, board, title, body, user_id, nick, created_at, likes, comments, hidden, legacy)
             VALUES (?,?,?,?,?,?,?,?,?,?,?)`
          ).bind(postId, CAT[p.cat] || "free", title, body || title, uid, String(p.nick || "이웃").slice(0, 12), Number(p.ts) || Date.now(), n(p.ups), 0, p.hidden ? 1 : 0, key).run();
          posts++;
        } else skipped++;
        const cks = await kvKeys(env, "cmt:" + key + ":");
        for (const ck of cks) {
          const cr = await env.MINGLE_KV.get(ck);
          if (!cr) continue;
          let c; try { c = JSON.parse(cr); } catch { continue; }
          const r = await db.prepare(
            `INSERT OR IGNORE INTO board_comments (id, post_id, user_id, nick, body, created_at, legacy) VALUES (?,?,?,?,?,?,?)`
          ).bind(rid(10), postId, c.uid || null, String(c.nick || "이웃").slice(0, 12), String(c.content || "").slice(0, 500), Number(c.ts) || Date.now(), ck).run();
          if (r.meta && r.meta.changes) comments++;
        }
        await db.prepare("UPDATE board_posts SET comments = (SELECT COUNT(*) FROM board_comments WHERE post_id = ? AND deleted = 0) WHERE id = ?").bind(postId, postId).run();
      }
      await logAction(env, "예전 밍글보드 글 옮김", `글 ${posts}개 · 댓글 ${comments}개`);
      return json({ ok: true, posts, comments, skipped });
    }

    return json({ message: "없는 주소예요." }, 404);
  } catch (e) {
    return json({ message: "처리 중 문제가 생겼어요.", detail: String((e && e.message) || e).slice(0, 200) }, 500);
  }
}

async function kvKeys(env, prefix) {
  const out = [];
  let cursor;
  do {
    const r = await env.MINGLE_KV.list({ prefix, limit: 1000, cursor });
    for (const k of r.keys) out.push(k.name);
    cursor = r.list_complete ? null : r.cursor;
  } while (cursor && out.length < 5000);
  return out;
}
