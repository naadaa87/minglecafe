/* ============================================================
   D1 테이블 자동 준비
   - 처음 요청이 들어올 때 필요한 테이블과 칸을 스스로 만듭니다. (터미널 작업 필요 없음)
   - 이미 있는 테이블·데이터는 건드리지 않습니다. 같은 내용을 schema.sql 에도 적어 두었습니다.
   - 버전 번호(SCHEMA_VERSION)를 올리면 다음 요청 때 한 번 더 점검합니다.
   ============================================================ */

export const SCHEMA_VERSION = "2026-12-03.1";

/* 기본 테이블 (schema.sql 과 같음) */
const BASE = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY, email TEXT UNIQUE, pw_hash TEXT, pw_salt TEXT, nickname TEXT NOT NULL,
    lang TEXT DEFAULT 'ko', interests TEXT DEFAULT '[]', level INTEGER DEFAULT 1, role TEXT DEFAULT 'member',
    provider TEXT, provider_uid TEXT, marketing INTEGER DEFAULT 0, created_at INTEGER NOT NULL, deleted_at INTEGER)`,
  `CREATE INDEX IF NOT EXISTS idx_users_provider ON users(provider, provider_uid)`,
  `CREATE INDEX IF NOT EXISTS idx_users_nick ON users(nickname)`,
  `CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)`,
  `CREATE TABLE IF NOT EXISTS reset_codes (email TEXT PRIMARY KEY, code_hash TEXT NOT NULL, expires_at INTEGER NOT NULL, tries INTEGER DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS meetups (
    id TEXT PRIMARY KEY, title TEXT NOT NULL, category TEXT NOT NULL, goal TEXT, place TEXT DEFAULT '밍글 건대화양점',
    starts_at INTEGER, duration INTEGER, capacity INTEGER DEFAULT 8, lang TEXT DEFAULT 'ko', fee INTEGER DEFAULT 0, detail TEXT,
    host_id TEXT NOT NULL, host_nick TEXT NOT NULL, status TEXT DEFAULT 'pending', created_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_meetups_status ON meetups(status, starts_at)`,
  `CREATE TABLE IF NOT EXISTS applications (
    id TEXT PRIMARY KEY, meetup_id TEXT NOT NULL, user_id TEXT NOT NULL, nickname TEXT NOT NULL, note TEXT,
    state TEXT DEFAULT 'applied', created_at INTEGER NOT NULL, UNIQUE (meetup_id, user_id))`,
  `CREATE INDEX IF NOT EXISTS idx_app_meetup ON applications(meetup_id)`,
  `CREATE INDEX IF NOT EXISTS idx_app_user ON applications(user_id)`,
  `CREATE TABLE IF NOT EXISTS checkins (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, day TEXT NOT NULL, source TEXT, created_at INTEGER NOT NULL, UNIQUE (user_id, day))`,
  `CREATE INDEX IF NOT EXISTS idx_checkin_user ON checkins(user_id)`,
  `CREATE TABLE IF NOT EXISTS rewards (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, kind TEXT NOT NULL, used_at INTEGER, created_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS reports (
    id TEXT PRIMARY KEY, target_type TEXT NOT NULL, target_id TEXT NOT NULL, reason TEXT NOT NULL, detail TEXT,
    reporter_id TEXT, state TEXT DEFAULT 'open', created_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_reports_state ON reports(state, created_at)`,
];

/* 회원 테이블에 새로 붙는 칸 */
const USER_COLUMNS = {
  points: "INTEGER DEFAULT 0",
  bio: "TEXT",
  avatar: "TEXT",
  color: "TEXT",
  badge_main: "TEXT DEFAULT '[]'",
  rank_hidden: "INTEGER DEFAULT 0",
  status: "TEXT DEFAULT 'active'",
  suspended_until: "INTEGER",
  status_memo: "TEXT",
  streak: "INTEGER DEFAULT 0",
  best_streak: "INTEGER DEFAULT 0",
  last_attend: "TEXT",
  agreed_at: "INTEGER",
  adult_ok: "INTEGER DEFAULT 0",
  last_seen: "INTEGER",
};

/* 커뮤니티 · 놀이 테이블 */
const COMMUNITY = [
  `CREATE TABLE IF NOT EXISTS mg_meta (k TEXT PRIMARY KEY, v TEXT)`,

  /* 소셜 로그인 연결 (한 회원이 카카오·구글을 함께 연결할 수 있어요) */
  `CREATE TABLE IF NOT EXISTS user_identities (
    provider TEXT NOT NULL, provider_uid TEXT NOT NULL, user_id TEXT NOT NULL, email TEXT, created_at INTEGER NOT NULL,
    PRIMARY KEY (provider, provider_uid))`,
  `CREATE INDEX IF NOT EXISTS idx_ident_user ON user_identities(user_id)`,

  /* 점수 기록 — ref 가 같은 기록은 한 번만 들어갑니다 */
  `CREATE TABLE IF NOT EXISTS points_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, kind TEXT NOT NULL, amount INTEGER NOT NULL,
    ref TEXT, memo TEXT, day TEXT NOT NULL, created_at INTEGER NOT NULL)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS ux_points_ref ON points_log(user_id, kind, ref) WHERE ref IS NOT NULL`,
  `CREATE INDEX IF NOT EXISTS idx_points_user_day ON points_log(user_id, day)`,
  `CREATE INDEX IF NOT EXISTS idx_points_day ON points_log(day)`,
  `CREATE INDEX IF NOT EXISTS idx_points_created ON points_log(created_at)`,

  /* 뱃지 */
  `CREATE TABLE IF NOT EXISTS user_badges (
    user_id TEXT NOT NULL, badge TEXT NOT NULL, awarded_at INTEGER NOT NULL, memo TEXT, PRIMARY KEY (user_id, badge))`,

  /* 게시판 */
  `CREATE TABLE IF NOT EXISTS board_posts (
    id TEXT PRIMARY KEY, board TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL,
    user_id TEXT, nick TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER,
    likes INTEGER DEFAULT 0, comments INTEGER DEFAULT 0, views INTEGER DEFAULT 0,
    pinned INTEGER DEFAULT 0, hidden INTEGER DEFAULT 0, deleted INTEGER DEFAULT 0,
    images TEXT DEFAULT '[]', has_poll INTEGER DEFAULT 0, legacy TEXT)`,
  `CREATE INDEX IF NOT EXISTS idx_bp_list ON board_posts(deleted, hidden, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_bp_board ON board_posts(board, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_bp_user ON board_posts(user_id, created_at)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS ux_bp_legacy ON board_posts(legacy) WHERE legacy IS NOT NULL`,
  `CREATE TABLE IF NOT EXISTS board_comments (
    id TEXT PRIMARY KEY, post_id TEXT NOT NULL, parent_id TEXT, user_id TEXT, nick TEXT NOT NULL, body TEXT NOT NULL,
    created_at INTEGER NOT NULL, likes INTEGER DEFAULT 0, hidden INTEGER DEFAULT 0, deleted INTEGER DEFAULT 0, legacy TEXT)`,
  `CREATE INDEX IF NOT EXISTS idx_bc_post ON board_comments(post_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_bc_user ON board_comments(user_id, created_at)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS ux_bc_legacy ON board_comments(legacy) WHERE legacy IS NOT NULL`,
  `CREATE TABLE IF NOT EXISTS board_likes (
    kind TEXT NOT NULL, target_id TEXT NOT NULL, user_id TEXT NOT NULL, created_at INTEGER NOT NULL,
    PRIMARY KEY (kind, target_id, user_id))`,
  `CREATE INDEX IF NOT EXISTS idx_bl_user ON board_likes(user_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS board_scraps (post_id TEXT NOT NULL, user_id TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (post_id, user_id))`,
  `CREATE TABLE IF NOT EXISTS poll_options (post_id TEXT NOT NULL, idx INTEGER NOT NULL, label TEXT NOT NULL, votes INTEGER DEFAULT 0, PRIMARY KEY (post_id, idx))`,
  `CREATE TABLE IF NOT EXISTS poll_votes (post_id TEXT NOT NULL, user_id TEXT NOT NULL, idx INTEGER NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (post_id, user_id))`,
  `CREATE INDEX IF NOT EXISTS idx_pv_user ON poll_votes(user_id)`,

  /* 사진 (작게 줄인 사진만 받습니다) */
  `CREATE TABLE IF NOT EXISTS images (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL, mime TEXT NOT NULL, data BLOB NOT NULL,
    w INTEGER, h INTEGER, bytes INTEGER, post_id TEXT, hidden INTEGER DEFAULT 0, created_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_img_user ON images(user_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_img_post ON images(post_id)`,

  /* 알림 */
  `CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, kind TEXT NOT NULL, text TEXT NOT NULL,
    link TEXT, is_read INTEGER DEFAULT 0, created_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_noti_user ON notifications(user_id, is_read, created_at)`,

  /* 놀이 기록 (출석·뽑기·퀴즈·집중 타이머) */
  `CREATE TABLE IF NOT EXISTS play_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, kind TEXT NOT NULL, day TEXT NOT NULL,
    value TEXT, created_at INTEGER NOT NULL)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS ux_play_daily ON play_log(user_id, kind, day) WHERE kind IN ('attend','draw','quiz')`,
  `CREATE INDEX IF NOT EXISTS idx_play_user ON play_log(user_id, kind, day)`,
  `CREATE TABLE IF NOT EXISTS card_collection (
    user_id TEXT NOT NULL, card TEXT NOT NULL, count INTEGER DEFAULT 1, first_at INTEGER NOT NULL, PRIMARY KEY (user_id, card))`,
];

let ready = false;
let pending = null;

/** 필요한 테이블과 칸이 있는지 확인하고 없으면 만듭니다. D1이 없으면 false. */
export async function ensureSchema(env) {
  const db = env && env.MINGLE_DB;
  if (!db) return false;
  if (ready) return true;
  if (pending) return pending;
  pending = (async () => {
    try {
      const v = await db.prepare("SELECT v FROM mg_meta WHERE k = 'schema'").first();
      if (v && v.v === SCHEMA_VERSION) { ready = true; return true; }
    } catch { /* mg_meta 가 아직 없음 */ }

    await db.batch(BASE.map((s) => db.prepare(s)));
    await db.batch(COMMUNITY.map((s) => db.prepare(s)));

    const cols = new Set(((await db.prepare("PRAGMA table_info(users)").all()).results || []).map((r) => r.name));
    const adds = Object.entries(USER_COLUMNS).filter(([name]) => !cols.has(name));
    for (const [name, type] of adds) {
      try { await db.prepare(`ALTER TABLE users ADD COLUMN ${name} ${type}`).run(); } catch { /* 동시에 다른 요청이 추가한 경우 */ }
    }
    await db.prepare("CREATE INDEX IF NOT EXISTS idx_users_points ON users(points)").run();

    /* 예전 방식(users.provider)으로 연결된 소셜 계정을 새 연결 표로 옮깁니다 */
    await db.prepare(
      `INSERT OR IGNORE INTO user_identities (provider, provider_uid, user_id, email, created_at)
       SELECT provider, provider_uid, id, email, created_at FROM users
        WHERE provider IN ('kakao','google') AND provider_uid IS NOT NULL AND deleted_at IS NULL`
    ).run();

    await db.prepare("INSERT OR REPLACE INTO mg_meta (k, v) VALUES ('schema', ?)").bind(SCHEMA_VERSION).run();
    ready = true;
    return true;
  })();
  try { return await pending; } finally { pending = null; }
}
