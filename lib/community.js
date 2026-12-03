/* ============================================================
   밍글 커뮤니티 엔진 — 점수 · 등급 · 뱃지 · 알림 · 글 검사
   functions/ 밖에 있어서 주소로 열리지 않습니다.
   ============================================================ */
import { ensureSchema } from "./schema.js";
import { mergeGame, gradeOf, BADGES, BADGE_MAP, CARDS, CARD_MAP } from "./game.js";
import { hasContactInfo, riskyIntent } from "./util.js";

export const ADMIN_UID = "__mingle_staff__";
export const ADMIN_NICK = "밍글 운영팀";

/* ---------- 시간 (한국 시간) ---------- */
export const kstDay = (ts = Date.now()) => new Date(ts + 9 * 3600e3).toISOString().slice(0, 10);
export const dayStart = (day) => Date.parse(day + "T00:00:00+09:00");
export function addDays(day, n) {
  return kstDay(dayStart(day) + n * 86400e3 + 3600e3);
}
/** 이번 주 월요일 */
export function weekStartDay(day = kstDay()) {
  const dow = new Date(dayStart(day) + 9 * 3600e3).getUTCDay(); // 0=일
  return addDays(day, -((dow + 6) % 7));
}
export const monthStartDay = (day = kstDay()) => day.slice(0, 8) + "01";

/* ---------- 조사 (을/를, 이/가, 은/는, 과/와) ---------- */
export function josa(word, pair) {
  const w = String(word || "");
  const last = w.charCodeAt(w.length - 1);
  const [a, b] = pair.split("/");
  if (last >= 0xac00 && last <= 0xd7a3) return w + ((last - 0xac00) % 28 ? a : b);
  if (/[0-9]$/.test(w)) return w + ("013678".includes(w.slice(-1)) ? a : b);
  return w + b;
}
/** 조사만 (예: particle("케이크", "이/가") → "가") */
export const particle = (word, pair) => josa(word, pair).slice(-1);
const cut = (s, n) => { const t = String(s || ""); return t.length > n ? t.slice(0, n - 1) + "…" : t; };

/* ---------- 놀이 규칙 (관리자 설정 반영, 1분 캐시) ---------- */
let cfgCache = null;
let cfgAt = 0;
export async function gameConfig(env, fresh = false) {
  if (!fresh && cfgCache && Date.now() - cfgAt < 60e3) return cfgCache;
  let over = null;
  try { over = env.MINGLE_KV ? await env.MINGLE_KV.get("cms:game", "json") : null; } catch {}
  cfgCache = mergeGame(over || {});
  cfgAt = Date.now();
  return cfgCache;
}
export function resetGameCache() { cfgCache = null; }

/* ---------- 글 검사 ---------- */
const DEFAULT_BANNED = [/씨\s*[0-9]*\s*발/, /시발(?!점)/, /ㅅ\s*ㅂ/, /병\s*신/, /좆/, /개\s*새\s*끼/, /니\s*애미/, /지랄/];

/** 올릴 수 없는 내용이면 안내 문구, 괜찮으면 null */
export function textGuard(text, cfg) {
  const t = String(text || "");
  if (hasContactInfo(t)) return "전화번호·카톡 아이디·SNS 계정 같은 개인 연락처는 올릴 수 없어요. 밍글 안에서 이야기해 주세요.";
  if (riskyIntent(t)) return "영업·투자·대출·데이트 목적의 글은 올릴 수 없어요. 커뮤니티 가이드를 한 번 봐 주세요.";
  if (DEFAULT_BANNED.some((re) => re.test(t))) return "고운 말로 다시 써 주세요. 욕설은 올릴 수 없어요.";
  const low = t.toLowerCase();
  const hit = (cfg && cfg.banned || []).find((w) => w && low.includes(w.toLowerCase()));
  if (hit) return "운영 정책상 쓸 수 없는 표현이 들어 있어요. 다른 말로 바꿔 주세요.";
  return null;
}

/* ---------- 알림 ---------- */
export async function notify(env, userId, kind, text, link = null) {
  if (!userId || userId === ADMIN_UID) return;
  try {
    await env.MINGLE_DB.prepare(
      "INSERT INTO notifications (user_id, kind, text, link, created_at) VALUES (?,?,?,?,?)"
    ).bind(userId, kind, cut(text, 200), link, Date.now()).run();
  } catch {}
}

/* ---------- 점수 ----------
   돌려주는 값: { amount, points, gradeUp } — 한도에 걸리거나 이미 받은 경우 null */
export async function award(env, userId, kind, opt = {}) {
  if (!userId || userId === ADMIN_UID || !env.MINGLE_DB) return null;
  const db = env.MINGLE_DB;
  const cfg = opt.cfg || (await gameConfig(env));
  const rule = cfg.rules[kind];
  if (rule && rule.off) return null;
  const amount = Math.round(opt.amount != null ? Number(opt.amount) : rule ? rule.amount : 0);
  if (!amount) return null;
  const day = kstDay();

  if (rule && rule.once) {
    const had = await db.prepare("SELECT 1 FROM points_log WHERE user_id = ? AND kind = ? LIMIT 1").bind(userId, kind).first();
    if (had) return null;
  }
  if (rule && rule.cap && amount > 0 && !opt.ignoreCap) {
    const c = await db.prepare("SELECT COUNT(*) c FROM points_log WHERE user_id = ? AND kind = ? AND day = ? AND amount > 0")
      .bind(userId, kind, day).first();
    if ((c && c.c) >= rule.cap) return null;
  }

  const ins = await db.prepare(
    "INSERT OR IGNORE INTO points_log (user_id, kind, amount, ref, memo, day, created_at) VALUES (?,?,?,?,?,?,?)"
  ).bind(userId, kind, amount, opt.ref == null ? null : String(opt.ref), opt.memo || null, day, Date.now()).run();
  if (!ins.meta || !ins.meta.changes) return null;

  const before = await db.prepare("SELECT COALESCE(points,0) p FROM users WHERE id = ?").bind(userId).first();
  const prev = before ? Number(before.p) : 0;
  const next = Math.max(0, prev + amount);
  await db.prepare("UPDATE users SET points = ? WHERE id = ?").bind(next, userId).run();

  const g0 = gradeOf(prev, cfg.grades);
  const g1 = gradeOf(next, cfg.grades);
  let gradeUp = null;
  if (g1.lv > g0.lv) {
    gradeUp = { lv: g1.lv, name: g1.name };
    await notify(env, userId, "grade", `${g1.name} 등급이 됐어요. 새로 열린 기능을 확인해 보세요.`, "/levels");
  }
  return { amount, points: next, gradeUp };
}

/** 이미 준 점수를 되돌립니다 (글을 지웠을 때 등). 한 번만 됩니다. */
export async function revoke(env, userId, kind, ref, memo) {
  if (!userId || !env.MINGLE_DB) return null;
  const given = await env.MINGLE_DB.prepare(
    "SELECT amount FROM points_log WHERE user_id = ? AND kind = ? AND ref = ?"
  ).bind(userId, kind, String(ref)).first();
  if (!given || given.amount <= 0) return null;
  return award(env, userId, "revoke", { amount: -given.amount, ref: `${kind}:${ref}`, memo, ignoreCap: true });
}

/* ---------- 뱃지 ---------- */
const SCOPE_STATS = {
  joined: ["joined", "joined2026"],
  profile: ["profile"],
  post: ["posts"],
  comment: ["comments"],
  liked: ["liked", "bestPost"],
  vote: ["votes"],
  checkin: ["checkins", "night", "dawn", "weekend"],
  attend: ["streak"],
  meetup: ["attended", "hosted"],
  cards: ["cards", "legend"],
  quiz: ["quiz"],
  focus: ["focus"],
};

async function readStats(env, userId, need) {
  const db = env.MINGLE_DB;
  const one = async (sql, ...b) => { try { const r = await db.prepare(sql).bind(...b).first(); return r ? Number(Object.values(r)[0]) || 0 : 0; } catch { return 0; } };
  const s = {};
  const u = await db.prepare("SELECT created_at, avatar, bio, interests, best_streak FROM users WHERE id = ?").bind(userId).first();
  if (!u) return s;
  if (need.has("joined")) s.joined = 1;
  if (need.has("joined2026")) s.joined2026 = Number(u.created_at) < Date.parse("2027-01-01T00:00:00+09:00") ? 1 : 0;
  if (need.has("profile")) {
    let ints = [];
    try { ints = JSON.parse(u.interests || "[]"); } catch {}
    s.profile = u.avatar && String(u.bio || "").trim().length >= 5 && ints.length ? 1 : 0;
  }
  if (need.has("streak")) s.streak = Number(u.best_streak) || 0;
  if (need.has("posts")) s.posts = await one("SELECT COUNT(*) c FROM board_posts WHERE user_id = ? AND deleted = 0", userId);
  if (need.has("comments")) s.comments = await one("SELECT COUNT(*) c FROM board_comments WHERE user_id = ? AND deleted = 0", userId);
  if (need.has("liked")) {
    s.liked = (await one("SELECT COALESCE(SUM(likes),0) c FROM board_posts WHERE user_id = ? AND deleted = 0", userId))
      + (await one("SELECT COALESCE(SUM(likes),0) c FROM board_comments WHERE user_id = ? AND deleted = 0", userId));
  }
  if (need.has("bestPost")) s.bestPost = await one("SELECT COALESCE(MAX(likes),0) c FROM board_posts WHERE user_id = ? AND deleted = 0", userId);
  if (need.has("votes")) s.votes = await one("SELECT COUNT(*) c FROM poll_votes WHERE user_id = ?", userId);
  if (["checkins", "night", "dawn", "weekend"].some((k) => need.has(k))) {
    try {
      const r = await db.prepare(
        `SELECT COUNT(*) c,
                SUM(CASE WHEN h < 5 THEN 1 ELSE 0 END) night,
                SUM(CASE WHEN h >= 5 AND h < 8 THEN 1 ELSE 0 END) dawn,
                SUM(CASE WHEN w IN (0, 6) THEN 1 ELSE 0 END) weekend
           FROM (SELECT CAST(strftime('%H', created_at / 1000 + 32400, 'unixepoch') AS INTEGER) h,
                        CAST(strftime('%w', day) AS INTEGER) w
                   FROM checkins WHERE user_id = ?)`
      ).bind(userId).first();
      s.checkins = Number(r && r.c) || 0; s.night = Number(r && r.night) || 0;
      s.dawn = Number(r && r.dawn) || 0; s.weekend = Number(r && r.weekend) || 0;
    } catch { s.checkins = 0; }
  }
  if (need.has("attended")) s.attended = await one("SELECT COUNT(*) c FROM applications WHERE user_id = ? AND state = 'attended'", userId);
  if (need.has("hosted")) s.hosted = await one("SELECT COUNT(*) c FROM meetups WHERE host_id = ? AND status IN ('open','closed','done')", userId);
  if (need.has("cards") || need.has("legend")) {
    const rows = ((await db.prepare("SELECT card FROM card_collection WHERE user_id = ?").bind(userId).all()).results || []).map((r) => r.card);
    s.cards = rows.filter((c) => CARD_MAP[c]).length;
    s.legend = rows.filter((c) => CARD_MAP[c] && CARD_MAP[c].rarity === "legend").length;
  }
  if (need.has("quiz")) s.quiz = await one("SELECT COUNT(*) c FROM play_log WHERE user_id = ? AND kind = 'quiz' AND value = '1'", userId);
  if (need.has("focus")) s.focus = await one("SELECT COUNT(*) c FROM play_log WHERE user_id = ? AND kind = 'focus_done'", userId);
  return s;
}

/** 조건을 채운 뱃지를 줍니다. 새로 받은 뱃지 목록을 돌려줍니다. */
export async function checkBadges(env, userId, scopes = []) {
  if (!userId || userId === ADMIN_UID || !env.MINGLE_DB) return [];
  try {
    const need = new Set(scopes.flatMap((sc) => SCOPE_STATS[sc] || []));
    if (!need.size) return [];
    const have = new Set(((await env.MINGLE_DB.prepare("SELECT badge FROM user_badges WHERE user_id = ?").bind(userId).all()).results || []).map((r) => r.badge));
    const cand = BADGES.filter((b) => !b.special && need.has(b.stat) && !have.has(b.id));
    if (!cand.length) return [];
    const stats = await readStats(env, userId, need);
    const out = [];
    for (const b of cand) {
      const goal = b.id === "cards_all" ? CARDS.length : b.n;
      if ((stats[b.stat] || 0) < goal) continue;
      const got = await giveBadge(env, userId, b.id);
      if (got) out.push({ id: b.id, name: b.name, glyph: b.glyph });
    }
    return out;
  } catch {
    return [];
  }
}

/** 뱃지 하나를 줍니다 (운영팀 수여 포함). 새로 받았으면 true */
export async function giveBadge(env, userId, badgeId, memo = null) {
  const b = BADGE_MAP[badgeId];
  if (!b || !userId) return false;
  const r = await env.MINGLE_DB.prepare(
    "INSERT OR IGNORE INTO user_badges (user_id, badge, awarded_at, memo) VALUES (?,?,?,?)"
  ).bind(userId, badgeId, Date.now(), memo).run();
  if (!r.meta || !r.meta.changes) return false;
  await notify(env, userId, "badge", `새 뱃지를 받았어요: ${b.glyph} ${b.name}`, "/account/me#badges");
  if (!b.noBonus) await award(env, userId, "badge", { ref: badgeId });
  return true;
}

/* ---------- 화면용 회원 정보 ---------- */
export function miniUser(row, cfg) {
  if (!row) return null;
  const pts = Number(row.points) || 0;
  const g = gradeOf(pts, cfg ? cfg.grades : undefined);
  let main = [];
  try { main = JSON.parse(row.badge_main || "[]"); } catch {}
  return {
    id: row.id,
    nick: row.nickname,
    lv: g.lv,
    grade: g.name,
    avatar: row.avatar || null,
    color: row.color || null,
    badge: (main[0] && BADGE_MAP[main[0]]) ? { id: main[0], glyph: BADGE_MAP[main[0]].glyph, name: BADGE_MAP[main[0]].name } : null,
  };
}

/** 운영팀 표시용 */
export const staffUser = () => ({ id: ADMIN_UID, nick: ADMIN_NICK, lv: 0, grade: "운영팀", avatar: "🧁", color: "#FFF1E6", badge: null, staff: true });

/** 등급 숫자만 필요할 때 */
export const lvOf = (points, cfg) => gradeOf(Number(points) || 0, cfg ? cfg.grades : undefined).lv;

/* ---------- 공용: 스키마 준비 + DB 확인 ---------- */
export async function ready(env) {
  if (!env.MINGLE_DB) return false;
  await ensureSchema(env);
  return true;
}
