/**
 * 밍글 회원 API  —  /api/auth/*
 * 저장소: Cloudflare D1 (binding: MINGLE_DB) · 소셜 가입 대기 정보는 KV(MINGLE_KV)에 15분 보관
 * 선택 환경변수: KAKAO_REST_KEY, KAKAO_CLIENT_SECRET, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, BREVO_API_KEY, MAIL_FROM
 *
 *  GET  providers · me · nick?n= · identities · pending
 *  POST signup · login · logout · profile · password · reset/request · reset/confirm · withdraw
 *  POST complete               소셜 첫 가입 마무리 (닉네임·약관·나이 확인)
 *  POST identities/unlink      카카오·구글 연결 끊기
 *  GET  oauth/kakao · oauth/google (?mode=link 로 내 계정에 연결) · .../callback
 */
import {
  json, bad, hashPassword, verifyPassword, sha256,
  createSession, currentUser, destroySession, sessionCookie, clearSessionCookie,
  EMAIL_RE, checkNickname, checkPassword, rateLimit, clientIp,
  safeText, publicUser, readCookie,
} from "../../../lib/util.js";
import { ready, gameConfig, award, checkBadges, textGuard, notify } from "../../../lib/community.js";
import { AVATARS, AVATARS_PLUS, COLORS, BADGE_MAP, gradeOf } from "../../../lib/game.js";

const PROVIDER_KO = { kakao: "카카오", google: "구글" };
const INTERESTS = ["공부", "작업·코딩", "언어교환", "디저트", "독서", "운동", "취미", "동네 친구", "창업", "사진"];

const needDb = (env) =>
  env.MINGLE_DB ? null : json({ message: "회원 기능이 아직 연결되지 않았어요. (D1 바인딩 MINGLE_DB 필요)" }, 503);

const uid = () => crypto.randomUUID();

export async function onRequest(context) {
  const { request, env, params } = context;
  const route = (Array.isArray(params.route) ? params.route : [params.route || ""]).join("/");
  const method = request.method;

  try {
    /* ---------- 사용 가능한 로그인 수단 ---------- */
    if (route === "providers" && method === "GET") {
      return json({
        email: !!env.MINGLE_DB,
        kakao: !!env.KAKAO_REST_KEY,
        google: !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
        reset: !!env.BREVO_API_KEY,
      });
    }

    /* ---------- 내 정보 ---------- */
    if (route === "me" && method === "GET") {
      const u = await currentUser(request, env);
      if (!u) return json({ user: null });
      const cfg = await gameConfig(env);
      let unread = 0;
      try { unread = Number((await env.MINGLE_DB.prepare("SELECT COUNT(*) c FROM notifications WHERE user_id = ? AND is_read = 0").bind(u.id).first()).c) || 0; } catch {}
      env.MINGLE_DB.prepare("UPDATE users SET last_seen = ? WHERE id = ?").bind(Date.now(), u.id).run().catch(() => {});
      return json({ user: { ...publicUser(u, cfg.grades), unread } });
    }

    const dbErr = needDb(env);
    if (dbErr) return dbErr;
    await ready(env);

    /* ---------- 닉네임 쓸 수 있는지 ---------- */
    if (route === "nick" && method === "GET") {
      const n = safeText(new URL(request.url).searchParams.get("n"), 20);
      const err = checkNickname(n) || (textGuard(n, await gameConfig(env)) ? "쓸 수 없는 닉네임이에요." : null) || reserved(n);
      if (err) return json({ ok: false, message: err });
      const me = await currentUser(request, env);
      const dup = await env.MINGLE_DB.prepare("SELECT id FROM users WHERE nickname = ? AND deleted_at IS NULL AND id <> ?").bind(n, me ? me.id : "").first();
      return json(dup ? { ok: false, message: "이미 쓰고 있는 닉네임이에요." } : { ok: true, message: "쓸 수 있는 닉네임이에요." });
    }

    /* ---------- 연결된 로그인 수단 ---------- */
    if (route === "identities" && method === "GET") {
      const me = await currentUser(request, env);
      if (!me) return bad("로그인이 필요해요.", 401);
      const r = (await env.MINGLE_DB.prepare("SELECT provider, email, created_at FROM user_identities WHERE user_id = ?").bind(me.id).all()).results || [];
      return json({
        email: me.email ? me.email.replace(/^(.{2}).*(@.*)$/, "$1••••$2") : null,
        password: !!me.has_pw,
        linked: r.map((x) => ({ provider: x.provider, name: PROVIDER_KO[x.provider] || x.provider, at: x.created_at })),
        available: { kakao: !!env.KAKAO_REST_KEY, google: !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) },
      });
    }
    if (route === "identities/unlink" && method === "POST") {
      const me = await currentUser(request, env);
      if (!me) return bad("로그인이 필요해요.", 401);
      const b = await request.json().catch(() => ({}));
      const provider = String(b.provider || "");
      const all = (await env.MINGLE_DB.prepare("SELECT provider FROM user_identities WHERE user_id = ?").bind(me.id).all()).results || [];
      if (!all.some((x) => x.provider === provider)) return bad("연결돼 있지 않아요.");
      if (!me.has_pw && all.length <= 1)
        return bad("로그인할 방법이 하나는 남아 있어야 해요. 다른 계정을 먼저 연결한 뒤 끊어 주세요.");
      await env.MINGLE_DB.batch([
        env.MINGLE_DB.prepare("DELETE FROM user_identities WHERE user_id = ? AND provider = ?").bind(me.id, provider),
        env.MINGLE_DB.prepare("UPDATE users SET provider = CASE WHEN provider = ? THEN 'email' ELSE provider END, provider_uid = CASE WHEN provider = ? THEN NULL ELSE provider_uid END WHERE id = ?").bind(provider, provider, me.id),
      ]);
      return json({ ok: true });
    }

    /* ---------- 소셜 첫 가입: 대기 정보 ---------- */
    if (route === "pending" && method === "GET") {
      const p = await readPending(request, env);
      if (!p) return json({ pending: null });
      return json({
        pending: {
          provider: p.provider, providerName: PROVIDER_KO[p.provider] || p.provider,
          nickname: await freeNick(env, p.nick), email: p.email ? p.email.replace(/^(.{2}).*(@.*)$/, "$1••••$2") : null,
          next: p.next || "/",
        },
        interests: INTERESTS,
      });
    }

    /* ---------- 소셜 첫 가입: 마무리 ---------- */
    if (route === "complete" && method === "POST") {
      const p = await readPending(request, env);
      if (!p) return bad("가입 시간이 지났어요. 카카오·구글 버튼을 다시 눌러 주세요.", 410);
      const b = await request.json().catch(() => ({}));
      const nickname = safeText(b.nickname, 12);
      const nErr = checkNickname(nickname) || reserved(nickname) || (textGuard(nickname, await gameConfig(env)) ? "쓸 수 없는 닉네임이에요." : null);
      if (nErr) return bad(nErr);
      if (b.agree !== true) return bad("이용약관과 개인정보처리방침에 동의해 주세요.");
      if (b.adult !== true) return bad("밍글은 만 19세 이상만 가입할 수 있어요.");
      const dupNick = await env.MINGLE_DB.prepare("SELECT id FROM users WHERE nickname = ? AND deleted_at IS NULL").bind(nickname).first();
      if (dupNick) return bad("이미 쓰고 있는 닉네임이에요. 다른 이름으로 해 주세요.", 409);
      const taken = await env.MINGLE_DB.prepare("SELECT user_id FROM user_identities WHERE provider = ? AND provider_uid = ?").bind(p.provider, p.uid).first();
      if (taken) return bad("이미 가입된 계정이에요. 로그인 화면에서 다시 시도해 주세요.", 409);

      const id = crypto.randomUUID();
      const now = Date.now();
      const email = p.email && !(await env.MINGLE_DB.prepare("SELECT id FROM users WHERE email = ? AND deleted_at IS NULL").bind(p.email).first()) ? p.email : null;
      await env.MINGLE_DB.batch([
        env.MINGLE_DB.prepare(
          `INSERT INTO users (id,email,nickname,lang,interests,level,role,provider,provider_uid,marketing,created_at,agreed_at,adult_ok,points)
           VALUES (?,?,?,?,?,1,'member',?,?,?,?,?,1,0)`
        ).bind(id, email, nickname, b.lang === "en" ? "en" : "ko", JSON.stringify(cleanInterests(b.interests)),
               p.provider, p.uid, b.marketing === true ? 1 : 0, now, now),
        env.MINGLE_DB.prepare("INSERT INTO user_identities (provider, provider_uid, user_id, email, created_at) VALUES (?,?,?,?,?)").bind(p.provider, p.uid, id, p.email || null, now),
      ]);
      await welcome(env, id);
      await env.MINGLE_KV.delete("oauthp:" + p.token);
      const token = await createSession(env, id);
      const headers = new Headers({ "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
      headers.append("Set-Cookie", sessionCookie(token));
      headers.append("Set-Cookie", "mg_pending=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0");
      return new Response(JSON.stringify({ ok: true, next: safeNext(p.next) }), { status: 201, headers });
    }

    /* ---------- 가입 ---------- */
    if (route === "signup" && method === "POST") {
      const b = await request.json().catch(() => ({}));
      if (b.website) return bad("잠시 후 다시 시도해 주세요.");
      if (!(await rateLimit(env, "signup:" + clientIp(request), 5, 3600)))
        return bad("가입 시도가 너무 잦아요. 잠시 후 다시 시도해 주세요.", 429);

      const email = safeText(b.email, 160).toLowerCase();
      const nickname = safeText(b.nickname, 12);
      const password = String(b.password || "");
      if (!EMAIL_RE.test(email)) return bad("이메일 주소를 다시 확인해 주세요.");
      const nErr = checkNickname(nickname) || reserved(nickname) || (textGuard(nickname, await gameConfig(env)) ? "쓸 수 없는 닉네임이에요." : null);
      if (nErr) return bad(nErr);
      const pErr = checkPassword(password); if (pErr) return bad(pErr);
      if (b.agree !== true) return bad("이용약관과 개인정보처리방침에 동의해 주세요.");
      if (b.adult !== true) return bad("밍글은 만 19세 이상만 가입할 수 있어요.");

      const dup = await env.MINGLE_DB.prepare(
        "SELECT id FROM users WHERE email = ? AND deleted_at IS NULL"
      ).bind(email).first();
      if (dup) return bad("이미 가입된 이메일이에요. 로그인하거나 비밀번호를 새로 정해 주세요.", 409);

      const dupNick = await env.MINGLE_DB.prepare(
        "SELECT id FROM users WHERE nickname = ? AND deleted_at IS NULL"
      ).bind(nickname).first();
      if (dupNick) return bad("이미 쓰고 있는 닉네임이에요. 다른 이름으로 해 주세요.", 409);

      const { hash, salt } = await hashPassword(password);
      const id = uid();
      const now = Date.now();
      await env.MINGLE_DB.prepare(
        `INSERT INTO users (id,email,pw_hash,pw_salt,nickname,lang,interests,level,role,provider,marketing,created_at,agreed_at,adult_ok,points)
         VALUES (?,?,?,?,?,?,?,1,'member','email',?,?,?,1,0)`
      ).bind(id, email, hash, salt, nickname, b.lang === "en" ? "en" : "ko",
             JSON.stringify(cleanInterests(b.interests)),
             b.marketing === true ? 1 : 0, now, now).run();
      await welcome(env, id);

      const token = await createSession(env, id);
      const u = await env.MINGLE_DB.prepare("SELECT * FROM users WHERE id = ?").bind(id).first();
      return json({ ok: true, user: publicUser(u, (await gameConfig(env)).grades) }, 201, { "Set-Cookie": sessionCookie(token) });
    }

    /* ---------- 로그인 ---------- */
    if (route === "login" && method === "POST") {
      const b = await request.json().catch(() => ({}));
      if (!(await rateLimit(env, "login:" + clientIp(request), 10, 600)))
        return bad("로그인 시도가 너무 잦아요. 10분 뒤에 다시 해 주세요.", 429);

      const email = safeText(b.email, 160).toLowerCase();
      const password = String(b.password || "");
      const u = await env.MINGLE_DB.prepare(
        "SELECT * FROM users WHERE email = ? AND deleted_at IS NULL"
      ).bind(email).first();

      // 이메일 존재 여부를 알려주지 않습니다.
      if (!u || !u.pw_hash || !(await verifyPassword(password, u.pw_hash, u.pw_salt)))
        return bad("이메일 또는 비밀번호가 맞지 않아요.", 401);

      const token = await createSession(env, u.id);
      return json({ ok: true, user: publicUser(u, (await gameConfig(env)).grades) }, 200, { "Set-Cookie": sessionCookie(token) });
    }

    /* ---------- 로그아웃 ---------- */
    if (route === "logout" && method === "POST") {
      await destroySession(request, env);
      return json({ ok: true }, 200, { "Set-Cookie": clearSessionCookie() });
    }

    /* ---------- 프로필 수정 ---------- */
    if (route === "profile" && (method === "PATCH" || method === "POST")) {
      const me = await currentUser(request, env);
      if (!me) return bad("로그인이 필요해요.", 401);
      const b = await request.json().catch(() => ({}));

      const cfg = await gameConfig(env);
      const lv = gradeOf(Number(me.points) || 0, cfg.grades).lv;
      if (b.nickname !== undefined && b.nickname !== me.nickname) {
        const nickname = safeText(b.nickname, 12);
        const nErr = checkNickname(nickname) || reserved(nickname) || (textGuard(nickname, cfg) ? "쓸 수 없는 닉네임이에요." : null);
        if (nErr) return bad(nErr);
        const dup = await env.MINGLE_DB.prepare(
          "SELECT id FROM users WHERE nickname = ? AND id <> ? AND deleted_at IS NULL"
        ).bind(nickname, me.id).first();
        if (dup) return bad("이미 쓰고 있는 닉네임이에요.", 409);
        await env.MINGLE_DB.prepare("UPDATE users SET nickname = ? WHERE id = ?").bind(nickname, me.id).run();
      }
      if (b.lang !== undefined)
        await env.MINGLE_DB.prepare("UPDATE users SET lang = ? WHERE id = ?")
          .bind(safeText(b.lang, 5) || "ko", me.id).run();
      if (Array.isArray(b.interests))
        await env.MINGLE_DB.prepare("UPDATE users SET interests = ? WHERE id = ?")
          .bind(JSON.stringify(cleanInterests(b.interests)), me.id).run();
      if (b.bio !== undefined) {
        const bio = safeText(b.bio, 80).replace(/\s+/g, " ");
        const g = bio && textGuard(bio, cfg);
        if (g) return bad(g);
        await env.MINGLE_DB.prepare("UPDATE users SET bio = ? WHERE id = ?").bind(bio, me.id).run();
      }
      if (b.avatar !== undefined) {
        const av = String(b.avatar || "");
        if (av && !AVATARS.includes(av) && !(AVATARS_PLUS.includes(av) && lv >= 3))
          return bad(AVATARS_PLUS.includes(av) ? "동물 아바타는 마들렌 등급(Lv.3)부터 고를 수 있어요." : "아바타를 다시 골라 주세요.");
        await env.MINGLE_DB.prepare("UPDATE users SET avatar = ? WHERE id = ?").bind(av || null, me.id).run();
      }
      if (b.color !== undefined) {
        const c = String(b.color || "");
        if (c && (!COLORS.includes(c) || lv < 3)) return bad("프로필 배경 색은 마들렌 등급(Lv.3)부터 고를 수 있어요.");
        await env.MINGLE_DB.prepare("UPDATE users SET color = ? WHERE id = ?").bind(c || null, me.id).run();
      }
      if (b.rankHidden !== undefined)
        await env.MINGLE_DB.prepare("UPDATE users SET rank_hidden = ? WHERE id = ?").bind(b.rankHidden ? 1 : 0, me.id).run();
      if (Array.isArray(b.badgeMain)) {
        const owned = new Set(((await env.MINGLE_DB.prepare("SELECT badge FROM user_badges WHERE user_id = ?").bind(me.id).all()).results || []).map((r) => r.badge));
        const max = lv >= 5 ? 3 : 1;
        const pick = [...new Set(b.badgeMain.map(String))].filter((x) => owned.has(x) && BADGE_MAP[x]).slice(0, max);
        await env.MINGLE_DB.prepare("UPDATE users SET badge_main = ? WHERE id = ?").bind(JSON.stringify(pick), me.id).run();
      }

      const u = await env.MINGLE_DB.prepare("SELECT * FROM users WHERE id = ?").bind(me.id).first();
      let gained = null, badges = [];
      let ints = [];
      try { ints = JSON.parse(u.interests || "[]"); } catch {}
      if (u.avatar && String(u.bio || "").trim().length >= 5 && ints.length) {
        gained = await award(env, me.id, "profile", { cfg });
        badges = await checkBadges(env, me.id, ["profile"]);
      }
      return json({ ok: true, user: publicUser(u, cfg.grades), gained, badges });
    }

    /* ---------- 비밀번호 변경 ---------- */
    if (route === "password" && method === "POST") {
      const me = await currentUser(request, env);
      if (!me) return bad("로그인이 필요해요.", 401);
      const b = await request.json().catch(() => ({}));
      const row = await env.MINGLE_DB.prepare("SELECT * FROM users WHERE id = ?").bind(me.id).first();
      if (!row.pw_hash) return bad("소셜 로그인으로 가입한 계정이에요. 비밀번호가 따로 없습니다.");
      if (!(await verifyPassword(String(b.current || ""), row.pw_hash, row.pw_salt)))
        return bad("지금 쓰는 비밀번호가 맞지 않아요.", 401);
      const pErr = checkPassword(b.next); if (pErr) return bad(pErr);
      const { hash, salt } = await hashPassword(String(b.next));
      await env.MINGLE_DB.prepare("UPDATE users SET pw_hash = ?, pw_salt = ? WHERE id = ?")
        .bind(hash, salt, me.id).run();
      // 다른 기기의 세션은 모두 끊습니다.
      await env.MINGLE_DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(me.id).run();
      const token = await createSession(env, me.id);
      return json({ ok: true }, 200, { "Set-Cookie": sessionCookie(token) });
    }

    /* ---------- 비밀번호 재설정: 코드 보내기 ---------- */
    if (route === "reset/request" && method === "POST") {
      const b = await request.json().catch(() => ({}));
      const email = safeText(b.email, 160).toLowerCase();
      if (!EMAIL_RE.test(email)) return bad("이메일 주소를 다시 확인해 주세요.");
      if (!(await rateLimit(env, "reset:" + clientIp(request), 5, 3600)))
        return bad("요청이 너무 잦아요. 잠시 후 다시 시도해 주세요.", 429);

      const u = await env.MINGLE_DB.prepare(
        "SELECT id FROM users WHERE email = ? AND deleted_at IS NULL"
      ).bind(email).first();

      // 가입 여부를 알려주지 않기 위해, 없어도 같은 응답을 돌려줍니다.
      if (u && env.BREVO_API_KEY) {
        const code = String(Math.floor(100000 + Math.random() * 900000));
        await env.MINGLE_DB.prepare(
          "INSERT OR REPLACE INTO reset_codes (email, code_hash, expires_at, tries) VALUES (?,?,?,0)"
        ).bind(email, await sha256(code), Date.now() + 10 * 60 * 1000).run();

        await fetch("https://api.brevo.com/v3/smtp/email", {
          method: "POST",
          headers: { "api-key": env.BREVO_API_KEY, "Content-Type": "application/json" },
          body: JSON.stringify({
            sender: { name: "밍글", email: env.MAIL_FROM || "no-reply@hellomingle.kr" },
            to: [{ email }],
            subject: "[밍글] 비밀번호 재설정 코드",
            htmlContent:
              `<div style="font-family:Pretendard,system-ui,sans-serif;color:#17263F;line-height:1.7">
                 <p>안녕하세요, 밍글입니다.</p>
                 <p>비밀번호를 새로 정하시려면 아래 6자리 숫자를 화면에 입력해 주세요.</p>
                 <p style="font-size:30px;font-weight:800;letter-spacing:8px;color:#F46A1F;margin:22px 0">${code}</p>
                 <p>이 코드는 10분 동안만 쓸 수 있습니다. 직접 요청하신 게 아니라면 이 메일은 그냥 지워 주세요.</p>
                 <p style="color:#8A93A6;font-size:13px;margin-top:26px">밍글 · hellomingle.kr</p>
               </div>`,
          }),
        }).catch(() => {});
      }
      return json({ ok: true, mailReady: !!env.BREVO_API_KEY });
    }

    /* ---------- 비밀번호 재설정: 코드 확인 ---------- */
    if (route === "reset/confirm" && method === "POST") {
      const b = await request.json().catch(() => ({}));
      const email = safeText(b.email, 160).toLowerCase();
      const code = safeText(b.code, 6);
      const pErr = checkPassword(b.password); if (pErr) return bad(pErr);

      const row = await env.MINGLE_DB.prepare("SELECT * FROM reset_codes WHERE email = ?")
        .bind(email).first();
      if (!row) return bad("코드를 다시 요청해 주세요.", 400);
      if (row.expires_at < Date.now()) return bad("코드 사용 시간이 지났어요. 다시 요청해 주세요.", 400);
      if (row.tries >= 5) return bad("여러 번 틀렸어요. 코드를 다시 요청해 주세요.", 429);

      if ((await sha256(code)) !== row.code_hash) {
        await env.MINGLE_DB.prepare("UPDATE reset_codes SET tries = tries + 1 WHERE email = ?")
          .bind(email).run();
        return bad("코드가 맞지 않아요.", 400);
      }

      const u = await env.MINGLE_DB.prepare(
        "SELECT id FROM users WHERE email = ? AND deleted_at IS NULL"
      ).bind(email).first();
      if (!u) return bad("코드를 다시 요청해 주세요.", 400);

      const { hash, salt } = await hashPassword(String(b.password));
      await env.MINGLE_DB.batch([
        env.MINGLE_DB.prepare("UPDATE users SET pw_hash = ?, pw_salt = ? WHERE id = ?").bind(hash, salt, u.id),
        env.MINGLE_DB.prepare("DELETE FROM reset_codes WHERE email = ?").bind(email),
        env.MINGLE_DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(u.id),
      ]);
      const token = await createSession(env, u.id);
      return json({ ok: true }, 200, { "Set-Cookie": sessionCookie(token) });
    }

    /* ---------- 탈퇴 ---------- */
    if (route === "withdraw" && method === "POST") {
      const me = await currentUser(request, env);
      if (!me) return bad("로그인이 필요해요.", 401);
      // 개인정보는 지우고, 기록의 연결만 끊습니다. 같은 이메일로 다시 가입할 수 있습니다.
      await env.MINGLE_DB.batch([
        env.MINGLE_DB.prepare(
          `UPDATE users SET email = NULL, pw_hash = NULL, pw_salt = NULL,
                            nickname = '탈퇴한 회원', interests = '[]',
                            provider_uid = NULL, deleted_at = ? WHERE id = ?`
        ).bind(Date.now(), me.id),
        env.MINGLE_DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(me.id),
        env.MINGLE_DB.prepare("DELETE FROM user_identities WHERE user_id = ?").bind(me.id),
        env.MINGLE_DB.prepare("DELETE FROM notifications WHERE user_id = ?").bind(me.id),
        env.MINGLE_DB.prepare("UPDATE users SET bio = NULL, avatar = NULL, color = NULL, rank_hidden = 1 WHERE id = ?").bind(me.id),
      ]);
      return json({ ok: true }, 200, { "Set-Cookie": clearSessionCookie() });
    }

    /* ---------- 카카오 / 구글 로그인 ---------- */
    if (route.startsWith("oauth/")) return oauth(context, route.slice(6));

    return json({ message: "없는 주소예요." }, 404);
  } catch (e) {
    return json({ message: "처리 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요." }, 500);
  }
}

/* ============================================================
   공통 도우미
   ============================================================ */
const RESERVED = ["밍글", "mingle", "운영자", "운영팀", "관리자", "admin", "매니저", "staff"];
function reserved(n) {
  const v = String(n || "").toLowerCase().replace(/\s/g, "");
  return RESERVED.some((w) => v.includes(w)) ? "운영팀과 헷갈릴 수 있는 닉네임은 쓸 수 없어요." : null;
}
function cleanInterests(arr) {
  return Array.isArray(arr) ? [...new Set(arr.map((x) => safeText(x, 20)).filter(Boolean))].slice(0, 8) : [];
}
function safeNext(n) {
  const v = String(n || "/");
  return /^\/(?!\/)[^\s]*$/.test(v) && !v.startsWith("/api/") ? v : "/";
}
/** 가입 축하 점수·뱃지 */
async function welcome(env, id) {
  try {
    await award(env, id, "signup");
    await checkBadges(env, id, ["joined"]);
    await notify(env, id, "welcome", "밍글에 오신 걸 환영해요. 출석 체크와 디저트 뽑기로 첫 점수를 모아 보세요.", "/play");
  } catch {}
}
/** 겹치지 않는 닉네임 제안 */
async function freeNick(env, raw) {
  let base = String(raw || "").replace(/[<>&"'\\/\s]/g, "").slice(0, 10);
  if (base.length < 2 || reserved(base)) base = "화양동이웃";
  let nick = base;
  for (let i = 0; i < 15; i++) {
    const dup = await env.MINGLE_DB.prepare("SELECT id FROM users WHERE nickname = ? AND deleted_at IS NULL").bind(nick).first();
    if (!dup) return nick;
    nick = base.slice(0, 9) + Math.floor(100 + Math.random() * 899);
  }
  return nick;
}
async function readPending(request, env) {
  if (!env.MINGLE_KV) return null;
  const t = readCookie(request, "mg_pending");
  if (!t || !/^[a-f0-9-]{36}$/.test(t)) return null;
  const v = await env.MINGLE_KV.get("oauthp:" + t, "json");
  return v ? { ...v, token: t } : null;
}

/* ============================================================
   OAuth (카카오 · 구글)
   등록해야 하는 Redirect URI (두 주소 모두)
     https://hellomingle.kr/api/auth/oauth/kakao/callback
     https://hellomingle.kr/api/auth/oauth/google/callback
   mode=link 로 시작하면 로그인한 회원 계정에 연결만 합니다.
   ============================================================ */
const STATE_COOKIE = "mg_oauth";

async function oauth({ request, env }, sub) {
  const url = new URL(request.url);
  const origin = url.origin;
  const back = (msg, to = "/account/login") =>
    new Response(null, {
      status: 302,
      headers: { Location: origin + to + (to.includes("?") ? "&" : "?") + "err=" + encodeURIComponent(msg), "Set-Cookie": `${STATE_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0` },
    });

  const provider = sub.startsWith("kakao") ? "kakao" : sub.startsWith("google") ? "google" : null;
  if (!provider) return back("알 수 없는 로그인 방식이에요.");
  const ready_ = provider === "kakao" ? !!env.KAKAO_REST_KEY : !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
  if (!ready_) return back(`${PROVIDER_KO[provider]} 로그인이 아직 준비되지 않았어요. 지금은 이메일로 가입해 주세요.`);
  const redirectUri = `${origin}/api/auth/oauth/${provider}/callback`;

  /* --- 시작 --- */
  if (sub === provider) {
    const mode = url.searchParams.get("mode") === "link" ? "link" : "login";
    const next = safeNext(url.searchParams.get("next") || (mode === "link" ? "/account/me#settings" : "/"));
    const state = crypto.randomUUID().replace(/-/g, "");
    const u = provider === "kakao"
      ? new URL("https://kauth.kakao.com/oauth/authorize")
      : new URL("https://accounts.google.com/o/oauth2/v2/auth");
    u.searchParams.set("client_id", provider === "kakao" ? env.KAKAO_REST_KEY : env.GOOGLE_CLIENT_ID);
    u.searchParams.set("redirect_uri", redirectUri);
    u.searchParams.set("response_type", "code");
    u.searchParams.set("state", state);
    if (provider === "google") { u.searchParams.set("scope", "openid email profile"); u.searchParams.set("prompt", "select_account"); }
    const cookieVal = encodeURIComponent(JSON.stringify({ s: state, m: mode, n: next }));
    return new Response(null, {
      status: 302,
      headers: { Location: u.toString(), "Set-Cookie": `${STATE_COOKIE}=${cookieVal}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600` },
    });
  }

  if (sub !== provider + "/callback") return back("알 수 없는 로그인 방식이에요.");

  /* --- 돌아왔을 때 --- */
  let st = null;
  try { st = JSON.parse(readCookie(request, STATE_COOKIE) || "null"); } catch {}
  if (url.searchParams.get("error")) return back(`${PROVIDER_KO[provider]} 로그인을 취소하셨어요.`);
  if (!st || !st.s || st.s !== url.searchParams.get("state")) return back("로그인 시간이 지났거나 확인할 수 없는 요청이에요. 다시 시도해 주세요.");
  const code = url.searchParams.get("code");
  if (!code) return back(`${PROVIDER_KO[provider]} 로그인을 취소하셨어요.`);

  let info = null;
  try {
    info = provider === "kakao" ? await kakaoProfile(env, code, redirectUri) : await googleProfile(env, code, redirectUri);
  } catch {}
  if (!info || !info.uid) return back(`${PROVIDER_KO[provider]} 정보를 가져오지 못했어요. 잠시 후 다시 시도해 주세요.`);

  await ready(env);
  const db = env.MINGLE_DB;
  const linked = await db.prepare(
    `SELECT i.user_id FROM user_identities i JOIN users u ON u.id = i.user_id AND u.deleted_at IS NULL
      WHERE i.provider = ? AND i.provider_uid = ?`
  ).bind(provider, info.uid).first();

  const done = async (userId, to) => {
    const token = await createSession(env, userId);
    const h = new Headers({ Location: origin + to });
    h.append("Set-Cookie", sessionCookie(token));
    h.append("Set-Cookie", `${STATE_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`);
    return new Response(null, { status: 302, headers: h });
  };

  /* 내 계정에 연결 */
  if (st.m === "link") {
    const me = await currentUser(request, env);
    if (!me) return back("먼저 로그인한 뒤 연결해 주세요.");
    if (linked && linked.user_id !== me.id) return back(`이 ${PROVIDER_KO[provider]} 계정은 이미 다른 밍글 회원과 연결돼 있어요.`, "/account/me#settings");
    if (!linked) {
      await db.prepare("INSERT OR IGNORE INTO user_identities (provider, provider_uid, user_id, email, created_at) VALUES (?,?,?,?,?)")
        .bind(provider, info.uid, me.id, info.email || null, Date.now()).run();
    }
    return new Response(null, {
      status: 302,
      headers: { Location: origin + "/account/me?linked=" + provider + "#settings", "Set-Cookie": `${STATE_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0` },
    });
  }

  /* 이미 연결된 계정 → 로그인 */
  if (linked) return done(linked.user_id, st.n || "/");

  /* 확인된 이메일이 같은 기존 회원 → 연결하고 로그인 */
  if (info.email && info.emailVerified) {
    const u = await db.prepare("SELECT id FROM users WHERE email = ? AND deleted_at IS NULL").bind(info.email).first();
    if (u) {
      await db.prepare("INSERT OR IGNORE INTO user_identities (provider, provider_uid, user_id, email, created_at) VALUES (?,?,?,?,?)")
        .bind(provider, info.uid, u.id, info.email, Date.now()).run();
      await notify(env, u.id, "account", `${PROVIDER_KO[provider]} 계정이 밍글 계정에 연결됐어요. 직접 하신 게 아니라면 카카오톡 채널로 알려 주세요.`, "/account/me#settings");
      return done(u.id, st.n || "/");
    }
  }

  /* 처음 오신 분 → 닉네임·약관 확인 화면으로 */
  if (!env.MINGLE_KV) return back("가입 준비 저장소(KV)가 연결되지 않았어요. 운영팀에 알려 주세요.");
  const t = crypto.randomUUID();
  await env.MINGLE_KV.put("oauthp:" + t, JSON.stringify({
    provider, uid: info.uid, email: info.emailVerified ? info.email : null, nick: info.nick || "", next: st.n || "/", ts: Date.now(),
  }), { expirationTtl: 900 });
  const h = new Headers({ Location: origin + "/account/welcome" });
  h.append("Set-Cookie", `mg_pending=${t}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=900`);
  h.append("Set-Cookie", `${STATE_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`);
  return new Response(null, { status: 302, headers: h });
}

async function kakaoProfile(env, code, redirectUri) {
  const body = new URLSearchParams({ grant_type: "authorization_code", client_id: env.KAKAO_REST_KEY, redirect_uri: redirectUri, code });
  if (env.KAKAO_CLIENT_SECRET) body.set("client_secret", env.KAKAO_CLIENT_SECRET);
  const tk = await fetch("https://kauth.kakao.com/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded;charset=utf-8" },
    body,
  }).then((r) => r.json());
  if (!tk || !tk.access_token) return null;
  const me = await fetch("https://kapi.kakao.com/v2/user/me", { headers: { Authorization: "Bearer " + tk.access_token } }).then((r) => r.json());
  if (!me || !me.id) return null;
  const acc = me.kakao_account || {};
  const email = acc.email && acc.is_email_valid !== false ? String(acc.email).toLowerCase() : null;
  return {
    uid: String(me.id),
    email,
    emailVerified: !!(email && acc.is_email_verified),
    nick: (acc.profile && acc.profile.nickname) || (me.properties && me.properties.nickname) || "",
  };
}

async function googleProfile(env, code, redirectUri) {
  const tk = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: redirectUri, grant_type: "authorization_code",
    }),
  }).then((r) => r.json());
  if (!tk || !tk.access_token) return null;
  const me = await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { Authorization: "Bearer " + tk.access_token } }).then((r) => r.json());
  if (!me || !me.sub) return null;
  const email = me.email ? String(me.email).toLowerCase() : null;
  return { uid: String(me.sub), email, emailVerified: !!(email && me.email_verified), nick: me.given_name || me.name || "" };
}
