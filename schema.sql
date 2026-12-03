-- ============================================================
-- MINGLE D1 스키마 (binding: MINGLE_DB / database: mingle-db)
-- 적용:  npx wrangler d1 execute mingle-db --remote --file=schema.sql
-- 여러 번 실행해도 안전합니다 (IF NOT EXISTS).
-- ============================================================

-- 회원 -------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  email         TEXT UNIQUE,
  pw_hash       TEXT,
  pw_salt       TEXT,
  nickname      TEXT NOT NULL,
  lang          TEXT DEFAULT 'ko',
  interests     TEXT DEFAULT '[]',
  level         INTEGER DEFAULT 1,      -- 1 회원 / 2 매장인증 / 4 신뢰회원 / 5 호스트
  role          TEXT DEFAULT 'member',  -- member | host | admin
  provider      TEXT,                   -- email | kakao | google
  provider_uid  TEXT,
  marketing     INTEGER DEFAULT 0,
  created_at    INTEGER NOT NULL,
  deleted_at    INTEGER
);
CREATE INDEX IF NOT EXISTS idx_users_provider ON users(provider, provider_uid);
CREATE INDEX IF NOT EXISTS idx_users_nick ON users(nickname);

-- 세션 -------------------------------------------------------
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

-- 비밀번호 재설정 코드 ---------------------------------------
CREATE TABLE IF NOT EXISTS reset_codes (
  email      TEXT PRIMARY KEY,
  code_hash  TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  tries      INTEGER DEFAULT 0
);

-- 모임 -------------------------------------------------------
CREATE TABLE IF NOT EXISTS meetups (
  id          TEXT PRIMARY KEY,
  title       TEXT NOT NULL,
  category    TEXT NOT NULL,   -- study | project | cowork | global | hobby
  goal        TEXT,            -- 한 줄 목표
  place       TEXT DEFAULT '밍글 건대화양점',
  starts_at   INTEGER,         -- 시작 시각(ms). 미정이면 NULL
  duration    INTEGER,         -- 분
  capacity    INTEGER DEFAULT 8,
  lang        TEXT DEFAULT 'ko',
  fee         INTEGER DEFAULT 0,
  detail      TEXT,
  host_id     TEXT NOT NULL,
  host_nick   TEXT NOT NULL,
  status      TEXT DEFAULT 'pending', -- pending | open | closed | done | blocked
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_meetups_status ON meetups(status, starts_at);

-- 모임 신청 ---------------------------------------------------
CREATE TABLE IF NOT EXISTS applications (
  id         TEXT PRIMARY KEY,
  meetup_id  TEXT NOT NULL,
  user_id    TEXT NOT NULL,
  nickname   TEXT NOT NULL,
  note       TEXT,
  state      TEXT DEFAULT 'applied', -- applied | approved | cancelled | attended | noshow
  created_at INTEGER NOT NULL,
  UNIQUE (meetup_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_app_meetup ON applications(meetup_id);
CREATE INDEX IF NOT EXISTS idx_app_user ON applications(user_id);

-- 매장 체크인 (스탬프) ---------------------------------------
CREATE TABLE IF NOT EXISTS checkins (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL,
  day        TEXT NOT NULL,   -- YYYY-MM-DD (KST)
  source     TEXT,            -- entrance | kiosk | table | event
  created_at INTEGER NOT NULL,
  UNIQUE (user_id, day)
);
CREATE INDEX IF NOT EXISTS idx_checkin_user ON checkins(user_id);

-- 스탬프 사용 기록 -------------------------------------------
CREATE TABLE IF NOT EXISTS rewards (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL,
  kind       TEXT NOT NULL,   -- stamp10
  used_at    INTEGER,
  created_at INTEGER NOT NULL
);

-- 신고 -------------------------------------------------------
CREATE TABLE IF NOT EXISTS reports (
  id          TEXT PRIMARY KEY,
  target_type TEXT NOT NULL,  -- post | comment | meetup | user
  target_id   TEXT NOT NULL,
  reason      TEXT NOT NULL,
  detail      TEXT,
  reporter_id TEXT,
  state       TEXT DEFAULT 'open', -- open | done
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_reports_state ON reports(state, created_at);


-- =============================================================
-- 커뮤니티 · 등급 · 놀이터 (2026-12)
-- 아래 내용은 기록용입니다. 실제 서버에서는 Functions가 처음 호출될 때
-- lib/schema.js의 ensureSchema()가 같은 테이블을 자동으로 만들고,
-- users 테이블에 빠진 열을 자동으로 추가합니다. 터미널 작업은 필요 없어요.
-- =============================================================

-- users 테이블에 자동으로 추가되는 열
--   ALTER TABLE users ADD COLUMN points INTEGER DEFAULT 0;
--   ALTER TABLE users ADD COLUMN bio TEXT;
--   ALTER TABLE users ADD COLUMN avatar TEXT;
--   ALTER TABLE users ADD COLUMN color TEXT;
--   ALTER TABLE users ADD COLUMN badge_main TEXT DEFAULT '[]';
--   ALTER TABLE users ADD COLUMN rank_hidden INTEGER DEFAULT 0;
--   ALTER TABLE users ADD COLUMN status TEXT DEFAULT 'active';
--   ALTER TABLE users ADD COLUMN suspended_until INTEGER;
--   ALTER TABLE users ADD COLUMN status_memo TEXT;
--   ALTER TABLE users ADD COLUMN streak INTEGER DEFAULT 0;
--   ALTER TABLE users ADD COLUMN best_streak INTEGER DEFAULT 0;
--   ALTER TABLE users ADD COLUMN last_attend TEXT;
--   ALTER TABLE users ADD COLUMN agreed_at INTEGER;
--   ALTER TABLE users ADD COLUMN adult_ok INTEGER DEFAULT 0;
--   ALTER TABLE users ADD COLUMN last_seen INTEGER;

CREATE TABLE IF NOT EXISTS mg_meta (k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS user_identities (
    provider TEXT NOT NULL, provider_uid TEXT NOT NULL, user_id TEXT NOT NULL, email TEXT, created_at INTEGER NOT NULL,
    PRIMARY KEY (provider, provider_uid));
CREATE INDEX IF NOT EXISTS idx_ident_user ON user_identities(user_id);
CREATE TABLE IF NOT EXISTS points_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, kind TEXT NOT NULL, amount INTEGER NOT NULL,
    ref TEXT, memo TEXT, day TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS ux_points_ref ON points_log(user_id, kind, ref) WHERE ref IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_points_user_day ON points_log(user_id, day);
CREATE INDEX IF NOT EXISTS idx_points_day ON points_log(day);
CREATE INDEX IF NOT EXISTS idx_points_created ON points_log(created_at);
CREATE TABLE IF NOT EXISTS user_badges (
    user_id TEXT NOT NULL, badge TEXT NOT NULL, awarded_at INTEGER NOT NULL, memo TEXT, PRIMARY KEY (user_id, badge));
CREATE TABLE IF NOT EXISTS board_posts (
    id TEXT PRIMARY KEY, board TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL,
    user_id TEXT, nick TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER,
    likes INTEGER DEFAULT 0, comments INTEGER DEFAULT 0, views INTEGER DEFAULT 0,
    pinned INTEGER DEFAULT 0, hidden INTEGER DEFAULT 0, deleted INTEGER DEFAULT 0,
    images TEXT DEFAULT '[]', has_poll INTEGER DEFAULT 0, legacy TEXT);
CREATE INDEX IF NOT EXISTS idx_bp_list ON board_posts(deleted, hidden, created_at);
CREATE INDEX IF NOT EXISTS idx_bp_board ON board_posts(board, created_at);
CREATE INDEX IF NOT EXISTS idx_bp_user ON board_posts(user_id, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS ux_bp_legacy ON board_posts(legacy) WHERE legacy IS NOT NULL;
CREATE TABLE IF NOT EXISTS board_comments (
    id TEXT PRIMARY KEY, post_id TEXT NOT NULL, parent_id TEXT, user_id TEXT, nick TEXT NOT NULL, body TEXT NOT NULL,
    created_at INTEGER NOT NULL, likes INTEGER DEFAULT 0, hidden INTEGER DEFAULT 0, deleted INTEGER DEFAULT 0, legacy TEXT);
CREATE INDEX IF NOT EXISTS idx_bc_post ON board_comments(post_id, created_at);
CREATE INDEX IF NOT EXISTS idx_bc_user ON board_comments(user_id, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS ux_bc_legacy ON board_comments(legacy) WHERE legacy IS NOT NULL;
CREATE TABLE IF NOT EXISTS board_likes (
    kind TEXT NOT NULL, target_id TEXT NOT NULL, user_id TEXT NOT NULL, created_at INTEGER NOT NULL,
    PRIMARY KEY (kind, target_id, user_id));
CREATE INDEX IF NOT EXISTS idx_bl_user ON board_likes(user_id, created_at);
CREATE TABLE IF NOT EXISTS board_scraps (post_id TEXT NOT NULL, user_id TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (post_id, user_id));
CREATE TABLE IF NOT EXISTS poll_options (post_id TEXT NOT NULL, idx INTEGER NOT NULL, label TEXT NOT NULL, votes INTEGER DEFAULT 0, PRIMARY KEY (post_id, idx));
CREATE TABLE IF NOT EXISTS poll_votes (post_id TEXT NOT NULL, user_id TEXT NOT NULL, idx INTEGER NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (post_id, user_id));
CREATE INDEX IF NOT EXISTS idx_pv_user ON poll_votes(user_id);
CREATE TABLE IF NOT EXISTS images (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL, mime TEXT NOT NULL, data BLOB NOT NULL,
    w INTEGER, h INTEGER, bytes INTEGER, post_id TEXT, hidden INTEGER DEFAULT 0, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_img_user ON images(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_img_post ON images(post_id);
CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, kind TEXT NOT NULL, text TEXT NOT NULL,
    link TEXT, is_read INTEGER DEFAULT 0, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_noti_user ON notifications(user_id, is_read, created_at);
CREATE TABLE IF NOT EXISTS play_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, kind TEXT NOT NULL, day TEXT NOT NULL,
    value TEXT, created_at INTEGER NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS ux_play_daily ON play_log(user_id, kind, day) WHERE kind IN ('attend','draw','quiz');
CREATE INDEX IF NOT EXISTS idx_play_user ON play_log(user_id, kind, day);
CREATE TABLE IF NOT EXISTS card_collection (
    user_id TEXT NOT NULL, card TEXT NOT NULL, count INTEGER DEFAULT 1, first_at INTEGER NOT NULL, PRIMARY KEY (user_id, card));
