/**
 * 밍글 놀이터 · 등급 · 랭킹 · 알림 API — /api/game/*
 *
 *  GET  config                 등급·점수 규칙·뱃지·카드 (관리자 설정 반영)
 *  GET  me                     내 점수·등급·뱃지·출석·카드·오늘 한 것
 *  POST attend                 출석 체크 (하루 한 번)
 *  POST draw                   디저트 뽑기 (하루 한 번)
 *  GET  quiz / POST quiz       오늘의 퀴즈 (하루 한 번)
 *  POST focus/start · focus/done   집중 타이머
 *  GET  rank?period=week|month|all&kind=points|checkin|post|liked
 *  GET  profile?id=            회원 공개 프로필
 *  GET  points?page=           내 점수 기록
 *  GET  notifications · POST notifications/read
 */
import { json, bad, currentUser, safeText } from "../../../lib/util.js";
import {
  ready, gameConfig, award, checkBadges, kstDay, addDays, weekStartDay, monthStartDay, dayStart, miniUser,
} from "../../../lib/community.js";
import { publicGame, progressOf, CARDS, CARD_MAP, RARITY, FORTUNES, QUIZ, QUIZ_WRONG_POINTS, FOCUS_POINTS, BADGE_MAP, RULES, logLabel } from "../../../lib/game.js";

const parseArr = (v) => { try { const a = JSON.parse(v || "[]"); return Array.isArray(a) ? a : []; } catch { return []; } };
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

async function quizBank(env) {
  try {
    const v = env.MINGLE_KV ? await env.MINGLE_KV.get("cms:quiz", "json") : null;
    if (v && Array.isArray(v.items) && v.items.length) return v.items;
  } catch {}
  return QUIZ;
}
function quizFor(bank, day) {
  const n = Math.floor(dayStart(day) / 86400e3);
  return { idx: n % bank.length, item: bank[n % bank.length] };
}

export async function onRequest(context) {
  const { request, env, params } = context;
  const route = (Array.isArray(params.route) ? params.route : [params.route || ""]).join("/");
  const method = request.method;
  const url = new URL(request.url);

  try {
    /* 규칙은 D1 없이도 보여 줍니다 */
    if (route === "config" && method === "GET") {
      const cfg = await gameConfig(env);
      return json(publicGame(cfg), 200, { "Cache-Control": "public, max-age=60" });
    }
    if (!env.MINGLE_DB) return json({ message: "회원 기능이 아직 연결되지 않았어요. (D1 바인딩 MINGLE_DB 필요)" }, 503);
    await ready(env);
    const db = env.MINGLE_DB;
    const cfg = await gameConfig(env);
    const me = await currentUser(request, env);
    const day = kstDay();

    /* ---------- 랭킹 (로그인 없이 볼 수 있어요) ---------- */
    if (route === "rank" && method === "GET") return rank(env, url, me, cfg);

    /* ---------- 공개 프로필 ---------- */
    if (route === "profile" && method === "GET") {
      const id = safeText(url.searchParams.get("id"), 60);
      const u = await db.prepare(
        "SELECT id, nickname, points, avatar, color, badge_main, bio, interests, created_at, best_streak, role, status FROM users WHERE id = ? AND deleted_at IS NULL"
      ).bind(id).first();
      if (!u) return json({ message: "탈퇴했거나 없는 회원이에요." }, 404);
      const [badges, posts, stats] = await Promise.all([
        db.prepare("SELECT badge, awarded_at FROM user_badges WHERE user_id = ? ORDER BY awarded_at DESC").bind(id).all(),
        db.prepare("SELECT id, board, title, created_at, likes, comments FROM board_posts WHERE user_id = ? AND deleted = 0 AND hidden = 0 ORDER BY created_at DESC LIMIT 10").bind(id).all(),
        db.prepare(
          `SELECT (SELECT COUNT(*) FROM board_posts WHERE user_id = ?1 AND deleted = 0 AND hidden = 0) posts,
                  (SELECT COUNT(*) FROM board_comments WHERE user_id = ?1 AND deleted = 0 AND hidden = 0) comments,
                  (SELECT COALESCE(SUM(likes),0) FROM board_posts WHERE user_id = ?1 AND deleted = 0) +
                  (SELECT COALESCE(SUM(likes),0) FROM board_comments WHERE user_id = ?1 AND deleted = 0) liked,
                  (SELECT COUNT(*) FROM card_collection WHERE user_id = ?1) cards`
        ).bind(id).first(),
      ]);
      const pr = progressOf(Number(u.points) || 0, cfg.grades);
      return json({
        user: { ...miniUser(u, cfg), bio: u.bio || "", interests: parseArr(u.interests), joinedAt: u.created_at, points: Number(u.points) || 0, bestStreak: Number(u.best_streak) || 0, host: u.role === "host", mine: !!(me && me.id === u.id) },
        progress: { pct: pr.pct, next: pr.next ? pr.next.name : null, need: pr.need },
        badgeMain: parseArr(u.badge_main).filter((b) => BADGE_MAP[b]),
        badges: (badges.results || []).filter((b) => BADGE_MAP[b.badge]).map((b) => ({ id: b.badge, at: b.awarded_at })),
        posts: (posts.results || []).map((p) => ({ id: p.id, board: p.board, title: p.title, createdAt: p.created_at, likes: p.likes, comments: p.comments })),
        stats: { posts: Number(stats.posts) || 0, comments: Number(stats.comments) || 0, liked: Number(stats.liked) || 0, cards: Number(stats.cards) || 0, cardsTotal: CARDS.length },
      });
    }

    /* ---------- 오늘의 퀴즈 문제 (로그인 없이도 볼 수 있어요) ---------- */
    if (route === "quiz" && method === "GET") {
      const bank = await quizBank(env);
      const { idx, item } = quizFor(bank, day);
      let mine = null;
      if (me) {
        const r = await db.prepare("SELECT value FROM play_log WHERE user_id = ? AND kind = 'quiz' AND day = ?").bind(me.id, day).first();
        if (r) {
          const [ok, choice] = String(r.value || "").split("|");
          mine = { correct: ok === "1", choice: Number(choice), answer: item.a, explain: item.e || "", link: item.link || "" };
        }
      }
      return json({ day, no: idx + 1, q: item.q, options: item.o, answered: mine, signedIn: !!me });
    }

    if (!me) return bad("로그인이 필요해요.", 401);

    /* ---------- 내 놀이 현황 ---------- */
    if (route === "me" && method === "GET") {
      const ms = monthStartDay(day);
      const [badges, cards, today, attendDays, weekPts, unread] = await Promise.all([
        db.prepare("SELECT badge, awarded_at FROM user_badges WHERE user_id = ? ORDER BY awarded_at DESC").bind(me.id).all(),
        db.prepare("SELECT card, count, first_at FROM card_collection WHERE user_id = ?").bind(me.id).all(),
        db.prepare("SELECT kind, value FROM play_log WHERE user_id = ? AND day = ? AND kind IN ('attend','draw','quiz')").bind(me.id, day).all(),
        db.prepare("SELECT day FROM play_log WHERE user_id = ? AND kind = 'attend' AND day >= ? ORDER BY day").bind(me.id, ms).all(),
        db.prepare("SELECT COALESCE(SUM(amount),0) s FROM points_log WHERE user_id = ? AND created_at >= ?").bind(me.id, dayStart(weekStartDay(day))).first(),
        db.prepare("SELECT COUNT(*) c FROM notifications WHERE user_id = ? AND is_read = 0").bind(me.id).first(),
      ]);
      const t = Object.fromEntries((today.results || []).map((r) => [r.kind, r.value]));
      const pts = Number(me.points) || 0;
      const pr = progressOf(pts, cfg.grades);
      const focusToday = await db.prepare("SELECT COUNT(*) c FROM play_log WHERE user_id = ? AND kind = 'focus_done' AND day = ?").bind(me.id, day).first();
      let drew = null;
      if (t.draw) { const [cid, fi] = String(t.draw).split("|"); drew = { card: CARD_MAP[cid] || null, fortune: FORTUNES[Number(fi)] || "" }; }
      return json({
        points: pts, weekPoints: Number(weekPts.s) || 0,
        grade: { lv: pr.grade.lv, name: pr.grade.name, color: pr.grade.color, glyph: pr.grade.glyph },
        next: pr.next ? { lv: pr.next.lv, name: pr.next.name, min: pr.next.min } : null, need: pr.need, pct: pr.pct,
        streak: me.last_attend === day || me.last_attend === addDays(day, -1) ? Number(me.streak) || 0 : 0,
        bestStreak: Number(me.best_streak) || 0,
        today: { attended: "attend" in t, drew, quiz: t.quiz ? String(t.quiz).split("|")[0] === "1" ? "correct" : "wrong" : null, focus: Number(focusToday.c) || 0, focusCap: cfg.rules.focus.cap },
        attendDays: (attendDays.results || []).map((r) => r.day),
        badges: (badges.results || []).filter((b) => BADGE_MAP[b.badge]).map((b) => ({ id: b.badge, at: b.awarded_at })),
        badgeMain: parseArr(me.badge_main),
        cards: Object.fromEntries((cards.results || []).map((c) => [c.card, c.count])),
        unread: Number(unread.c) || 0,
        day,
      });
    }

    /* ---------- 내 점수 기록 ---------- */
    if (route === "points" && method === "GET") {
      const page = Math.max(1, Number(url.searchParams.get("page")) || 1);
      const r = (await db.prepare("SELECT kind, amount, memo, ref, created_at FROM points_log WHERE user_id = ? ORDER BY id DESC LIMIT 31 OFFSET ?")
        .bind(me.id, (page - 1) * 30).all()).results || [];
      return json({
        items: r.slice(0, 30).map((x) => ({ kind: x.kind, label: logLabel(x.kind, x.ref), amount: x.amount, memo: x.memo || "", at: x.created_at })),
        hasMore: r.length > 30,
      });
    }

    /* ---------- 알림 ---------- */
    if (route === "notifications" && method === "GET") {
      await db.prepare("DELETE FROM notifications WHERE user_id = ? AND created_at < ?").bind(me.id, Date.now() - 120 * 86400e3).run();
      const r = (await db.prepare("SELECT id, kind, text, link, is_read, created_at FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 50").bind(me.id).all()).results || [];
      return json({ items: r.map((n) => ({ id: n.id, kind: n.kind, text: n.text, link: n.link, read: !!n.is_read, at: n.created_at })), unread: r.filter((n) => !n.is_read).length });
    }
    if (route === "notifications/read" && method === "POST") {
      const b = await request.json().catch(() => ({}));
      if (b.id) await db.prepare("UPDATE notifications SET is_read = 1 WHERE user_id = ? AND id = ?").bind(me.id, Number(b.id)).run();
      else await db.prepare("UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0").bind(me.id).run();
      return json({ ok: true });
    }

    if (method !== "POST") return json({ message: "없는 주소예요." }, 404);
    const b = await request.json().catch(() => ({}));

    /* ---------- 출석 체크 ---------- */
    if (route === "attend") {
      const ins = await db.prepare("INSERT OR IGNORE INTO play_log (user_id, kind, day, created_at) VALUES (?, 'attend', ?, ?)").bind(me.id, day, Date.now()).run();
      if (!ins.meta || !ins.meta.changes) return json({ ok: true, already: true, streak: Number(me.streak) || 0 });
      const streak = me.last_attend === addDays(day, -1) ? (Number(me.streak) || 0) + 1 : 1;
      const best = Math.max(streak, Number(me.best_streak) || 0);
      await db.prepare("UPDATE users SET streak = ?, best_streak = ?, last_attend = ? WHERE id = ?").bind(streak, best, day, me.id).run();
      const gains = [];
      const a = await award(env, me.id, "attend", { ref: day, cfg });
      if (a) gains.push({ label: "출석", amount: a.amount });
      let bonus = null;
      if (streak % 7 === 0) {
        bonus = await award(env, me.id, "streak7", { ref: day, cfg });
        if (bonus) gains.push({ label: `${streak}일 연속 출석`, amount: bonus.amount });
      }
      const badges = await checkBadges(env, me.id, ["attend", "joined"]);
      const last = bonus || a;
      return json({ ok: true, streak, best, gains, badges, gradeUp: (a && a.gradeUp) || (bonus && bonus.gradeUp) || null, points: last ? last.points : Number(me.points) || 0 });
    }

    /* ---------- 디저트 뽑기 ---------- */
    if (route === "draw") {
      const old = await db.prepare("SELECT value FROM play_log WHERE user_id = ? AND kind = 'draw' AND day = ?").bind(me.id, day).first();
      if (old) {
        const [cid, fi] = String(old.value).split("|");
        return json({ ok: true, already: true, card: CARD_MAP[cid] || null, fortune: FORTUNES[Number(fi)] || "" });
      }
      const roll = Math.random() * 100;
      const rarity = roll < RARITY.legend.weight ? "legend" : roll < RARITY.legend.weight + RARITY.rare.weight ? "rare" : "common";
      const card = pick(CARDS.filter((c) => c.rarity === rarity));
      const fi = Math.floor(Math.random() * FORTUNES.length);
      const ins = await db.prepare("INSERT OR IGNORE INTO play_log (user_id, kind, day, value, created_at) VALUES (?, 'draw', ?, ?, ?)")
        .bind(me.id, day, `${card.id}|${fi}`, Date.now()).run();
      if (!ins.meta || !ins.meta.changes) return bad("이미 오늘 뽑았어요. 화면을 새로 고쳐 주세요.");
      const had = await db.prepare("SELECT count FROM card_collection WHERE user_id = ? AND card = ?").bind(me.id, card.id).first();
      await db.prepare(
        `INSERT INTO card_collection (user_id, card, count, first_at) VALUES (?,?,1,?)
         ON CONFLICT(user_id, card) DO UPDATE SET count = count + 1`
      ).bind(me.id, card.id, Date.now()).run();
      const gained = await award(env, me.id, "draw", { ref: day, amount: cfg.draw[rarity], cfg });
      const badges = await checkBadges(env, me.id, ["cards"]);
      const total = await db.prepare("SELECT COUNT(*) c FROM card_collection WHERE user_id = ?").bind(me.id).first();
      return json({ ok: true, card, fortune: FORTUNES[fi], isNew: !had, count: had ? had.count + 1 : 1, collected: Number(total.c) || 0, totalCards: CARDS.length, gained, badges });
    }

    /* ---------- 오늘의 퀴즈 답 ---------- */
    if (route === "quiz") {
      const bank = await quizBank(env);
      const { item } = quizFor(bank, day);
      const choice = Number(b.choice);
      if (!(choice >= 0 && choice < item.o.length)) return bad("답을 골라 주세요.");
      const ok = choice === Number(item.a);
      const ins = await db.prepare("INSERT OR IGNORE INTO play_log (user_id, kind, day, value, created_at) VALUES (?, 'quiz', ?, ?, ?)")
        .bind(me.id, day, `${ok ? 1 : 0}|${choice}`, Date.now()).run();
      if (!ins.meta || !ins.meta.changes) return bad("오늘 퀴즈는 이미 풀었어요. 내일 새 문제가 나와요.");
      const gained = await award(env, me.id, "quiz", { ref: day, amount: ok ? cfg.rules.quiz.amount : QUIZ_WRONG_POINTS, cfg });
      const badges = ok ? await checkBadges(env, me.id, ["quiz"]) : [];
      return json({ ok: true, correct: ok, answer: item.a, explain: item.e || "", link: item.link || "", gained, badges });
    }

    /* ---------- 집중 타이머 ---------- */
    if (route === "focus/start") {
      const m = Number(b.minutes) === 50 ? 50 : 25;
      const r = await db.prepare("INSERT INTO play_log (user_id, kind, day, value, created_at) VALUES (?, 'focus_start', ?, ?, ?) RETURNING id")
        .bind(me.id, day, String(m), Date.now()).first();
      return json({ ok: true, id: r.id, minutes: m, startedAt: Date.now() });
    }
    if (route === "focus/done") {
      const id = Number(b.id);
      const s = await db.prepare("SELECT id, value, created_at FROM play_log WHERE id = ? AND user_id = ? AND kind = 'focus_start'").bind(id, me.id).first();
      if (!s) return bad("타이머 기록을 찾지 못했어요.");
      const m = Number(s.value) === 50 ? 50 : 25;
      if (Date.now() - s.created_at < m * 60e3 - 20e3) return bad("아직 시간이 남았어요. 끝까지 마치면 점수를 드려요.");
      if (Date.now() - s.created_at > (m + 180) * 60e3) return bad("타이머가 너무 오래 전에 시작됐어요. 다시 시작해 주세요.");
      const done = await db.prepare("UPDATE play_log SET kind = 'focus_closed' WHERE id = ? AND kind = 'focus_start'").bind(id).run();
      if (!done.meta || !done.meta.changes) return bad("이미 점수를 받은 타이머예요.");
      await db.prepare("INSERT INTO play_log (user_id, kind, day, value, created_at) VALUES (?, 'focus_done', ?, ?, ?)").bind(me.id, day, String(m), Date.now()).run();
      const gained = await award(env, me.id, "focus", { ref: `focus:${id}`, amount: FOCUS_POINTS[m], cfg });
      const badges = await checkBadges(env, me.id, ["focus"]);
      return json({ ok: true, minutes: m, gained, badges, capped: !gained });
    }

    return json({ message: "없는 주소예요." }, 404);
  } catch (e) {
    return json({ message: "처리 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요.", detail: String((e && e.message) || e).slice(0, 160) }, 500);
  }
}

/* ============================================================
   랭킹
   ============================================================ */
async function rank(env, url, me, cfg) {
  const db = env.MINGLE_DB;
  const period = ["week", "month", "all"].includes(url.searchParams.get("period")) ? url.searchParams.get("period") : "week";
  const kind = ["points", "checkin", "post", "liked"].includes(url.searchParams.get("kind")) ? url.searchParams.get("kind") : "points";
  const day = kstDay();
  const fromDay = period === "week" ? weekStartDay(day) : period === "month" ? monthStartDay(day) : "2000-01-01";
  const from = dayStart(fromDay);

  let sub, binds;
  if (kind === "points") {
    if (period === "all") { sub = "SELECT id user_id, COALESCE(points,0) s FROM users"; binds = []; }
    else { sub = "SELECT user_id, SUM(amount) s FROM points_log WHERE created_at >= ? GROUP BY user_id"; binds = [from]; }
  } else if (kind === "checkin") {
    sub = "SELECT user_id, COUNT(*) s FROM checkins WHERE day >= ? GROUP BY user_id"; binds = [fromDay];
  } else if (kind === "post") {
    sub = "SELECT user_id, COUNT(*) s FROM board_posts WHERE created_at >= ? AND deleted = 0 AND hidden = 0 AND user_id IS NOT NULL GROUP BY user_id"; binds = [from];
  } else {
    sub = `SELECT uid user_id, COUNT(*) s FROM (
             SELECT p.user_id uid FROM board_likes l JOIN board_posts p ON l.kind = 'post' AND p.id = l.target_id WHERE l.created_at >= ? AND p.deleted = 0
             UNION ALL
             SELECT c.user_id uid FROM board_likes l JOIN board_comments c ON l.kind = 'comment' AND c.id = l.target_id WHERE l.created_at >= ? AND c.deleted = 0
           ) GROUP BY uid`;
    binds = [from, from];
  }
  const filt = "u.deleted_at IS NULL AND COALESCE(u.rank_hidden,0) = 0 AND COALESCE(u.status,'active') <> 'suspended' AND t.s > 0";
  const rows = (await db.prepare(
    `SELECT u.id, u.nickname, u.points, u.avatar, u.color, u.badge_main, t.s FROM (${sub}) t JOIN users u ON u.id = t.user_id
      WHERE ${filt} ORDER BY t.s DESC, u.points DESC LIMIT 50`
  ).bind(...binds).all()).results || [];

  let mine = null;
  if (me) {
    const my = await db.prepare(`SELECT t.s FROM (${sub}) t WHERE t.user_id = ?`).bind(...binds, me.id).first();
    const val = my ? Number(my.s) || 0 : 0;
    let pos = null;
    if (val > 0 && !me.rank_hidden) {
      const above = await db.prepare(`SELECT COUNT(*) c FROM (${sub}) t JOIN users u ON u.id = t.user_id WHERE ${filt} AND t.s > ?`).bind(...binds, val).first();
      pos = (Number(above.c) || 0) + 1;
    }
    mine = { value: val, rank: pos, hidden: !!me.rank_hidden };
  }

  const top = cfg.grades[cfg.grades.length - 1];
  const hall = (await db.prepare(
    `SELECT id, nickname, points, avatar, color, badge_main FROM users
      WHERE deleted_at IS NULL AND COALESCE(rank_hidden,0) = 0 AND COALESCE(points,0) >= ? ORDER BY points DESC LIMIT 30`
  ).bind(top.min).all()).results || [];

  return json({
    period, kind, from: fromDay, to: day,
    items: rows.map((r, i) => ({ rank: i + 1, value: Number(r.s) || 0, user: miniUser(r, cfg) })),
    me: mine,
    hall: hall.map((r) => miniUser(r, cfg)),
    hallGrade: top.name,
  }, 200, { "Cache-Control": "no-store" });
}
