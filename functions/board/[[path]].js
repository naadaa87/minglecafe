/**
 * 밍글보드 글 페이지 — /board/<id>
 *  서버에서 글과 댓글을 HTML로 만들어 보냅니다. 검색엔진이 그대로 읽을 수 있어요.
 *  공감·댓글 쓰기 같은 버튼은 /js/community.js 가 붙입니다.
 *  /board/write     글쓰기 화면(정적 파일)
 *  /board/sitemap.xml  최근 글 사이트맵
 * 머리·꼬리(헤더·푸터)는 빌드가 만든 /_tpl/board.html 을 씁니다.
 */
import { esc } from "../../lib/md.js";
import { SITE_ORIGIN } from "../../lib/cms.js";
import { ensureSchema } from "../../lib/schema.js";
import { BOARD_MAP } from "../../lib/game.js";
import { gameConfig, miniUser, staffUser, ADMIN_UID } from "../../lib/community.js";

const parseArr = (v) => { try { const a = JSON.parse(v || "[]"); return Array.isArray(a) ? a : []; } catch { return []; } };
const kst = (ts) => {
  const d = new Date(Number(ts) + 9 * 3600e3);
  return `${d.getUTCFullYear()}.${String(d.getUTCMonth() + 1).padStart(2, "0")}.${String(d.getUTCDate()).padStart(2, "0")} ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
};

/** 본문: HTML 은 모두 이스케이프하고, 줄바꿈과 사이트 안 링크만 살립니다 */
function bodyHtml(text) {
  const paras = String(text || "").split(/\n{2,}/);
  return paras.map((p) => {
    let h = esc(p).replace(/\n/g, "<br>");
    h = h.replace(/(^|[\s(])((?:https:\/\/hellomingle\.kr)?\/(?:guide|board|community|store|menu|pass|play|rank|faq|about|glossary|news|levels)[^\s<)]*)/g,
      (m, pre, href) => `${pre}<a href="${href.replace(/^https:\/\/hellomingle\.kr/, "")}">${href}</a>`);
    return `<p>${h}</p>`;
  }).join("\n");
}

function avatarHtml(a) {
  if (a.staff) return `<span class="av av--staff" aria-hidden="true">🧁</span>`;
  return `<span class="av" style="${a.color ? `background:${esc(a.color)}` : ""}" aria-hidden="true">${esc(a.avatar || (a.nick || "?").slice(0, 1))}</span>`;
}
function authorHtml(a) {
  const name = a.staff ? `<b>${esc(a.nick)}</b><span class="gchip gchip--staff">운영팀</span>`
    : a.id ? `<a class="who__n" href="/profile?id=${esc(a.id)}">${esc(a.nick)}</a>${a.lv ? `<span class="gchip" data-lv="${a.lv}">Lv.${a.lv} ${esc(a.grade)}</span>` : ""}${a.badge ? `<span class="who__b" title="${esc(a.badge.name)}">${esc(a.badge.glyph)}</span>` : ""}`
    : `<b>${esc(a.nick)}</b>`;
  return `<span class="who">${avatarHtml(a)}<span class="who__t">${name}</span></span>`;
}

async function asset(env, request, paths) {
  for (const p of paths) {
    try { const r = await env.ASSETS.fetch(new URL(p, request.url)); if (r.ok) return await r.text(); } catch {}
  }
  return null;
}

export async function onRequest(context) {
  const { request, env, params } = context;
  const parts = Array.isArray(params.path) ? params.path : [params.path || ""];
  const seg = parts.filter(Boolean);
  const url = new URL(request.url);

  if (!seg.length) return Response.redirect(url.origin + "/community#board", 302);
  if (seg[0] === "write" || seg[0] === "write.html") return context.next();
  if (seg[0] === "sitemap.xml") return sitemap(env);
  const id = seg[0];
  if (seg.length > 1 || !/^[a-z0-9]{6,20}$/.test(id)) return context.next();
  if (!env.MINGLE_DB) return context.next();

  await ensureSchema(env);
  const db = env.MINGLE_DB;
  const cfg = await gameConfig(env);
  const p = await db.prepare(
    `SELECT p.*, u.nickname u_nick, u.points u_points, u.avatar u_avatar, u.color u_color, u.badge_main u_badge
       FROM board_posts p LEFT JOIN users u ON u.id = p.user_id AND u.deleted_at IS NULL WHERE p.id = ?`
  ).bind(id).first();

  const tpl = (await asset(env, request, ["/_tpl/board", "/_tpl/board.html"])) || `<!doctype html><html lang="ko"><head><meta charset="utf-8"><!--HEAD--></head><body><main id="main"><!--MAIN--></main></body></html>`;

  if (!p || p.deleted || p.hidden) {
    const head = `<title>찾을 수 없는 글 | 밍글보드</title>\n  <meta name="robots" content="noindex">`;
    const main = `<section class="section"><div class="wrap" style="max-width:720px;text-align:center">
      <h1 style="font-size:1.4rem">${p && p.hidden ? "운영 정책에 따라 가려진 글이에요" : "지워졌거나 없는 글이에요"}</h1>
      <p>주소가 맞는지 확인해 주세요. 밍글보드에는 다른 이웃 이야기가 많아요.</p>
      <a class="btn btn--primary" href="/community#board">밍글보드로 가기</a></div></section>`;
    return new Response(tpl.replace("<!--HEAD-->", head).replace("<!--MAIN-->", main), { status: 404, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
  }

  const a = p.user_id === ADMIN_UID ? staffUser()
    : !p.user_id ? { nick: p.nick || "이웃", lv: 0, grade: "", avatar: null }
    : !p.u_nick ? { nick: "탈퇴한 회원", lv: 0, grade: "", avatar: null }
    : miniUser({ id: p.user_id, nickname: p.u_nick, points: p.u_points, avatar: p.u_avatar, color: p.u_color, badge_main: p.u_badge }, cfg);
  const board = BOARD_MAP[p.board] || { name: "밍글보드" };
  const images = parseArr(p.images);
  const cm = (await db.prepare(
    `SELECT c.id, c.parent_id, c.user_id, c.nick, c.body, c.created_at, c.likes, c.hidden, c.deleted,
            u.nickname u_nick, u.points u_points, u.avatar u_avatar, u.color u_color, u.badge_main u_badge
       FROM board_comments c LEFT JOIN users u ON u.id = c.user_id AND u.deleted_at IS NULL
      WHERE c.post_id = ? AND c.deleted = 0 AND c.hidden = 0 ORDER BY c.created_at LIMIT 300`
  ).bind(id).all()).results || [];
  const poll = p.has_poll ? ((await db.prepare("SELECT idx, label, votes FROM poll_options WHERE post_id = ? ORDER BY idx").bind(id).all()).results || []) : [];

  const desc = String(p.body).replace(/\s+/g, " ").trim().slice(0, 140);
  const path = `/board/${p.id}`;
  const indexable = String(p.body).replace(/\s/g, "").length >= 40 && !["lost"].includes(p.board);
  const who = (c) => c.user_id === ADMIN_UID ? staffUser()
    : !c.user_id ? { nick: c.nick || "이웃", lv: 0 } : !c.u_nick ? { nick: "탈퇴한 회원", lv: 0 }
    : miniUser({ id: c.user_id, nickname: c.u_nick, points: c.u_points, avatar: c.u_avatar, color: c.u_color, badge_main: c.u_badge }, cfg);

  const ld = {
    "@context": "https://schema.org",
    "@type": "DiscussionForumPosting",
    "@id": SITE_ORIGIN + path,
    url: SITE_ORIGIN + path,
    headline: p.title,
    text: String(p.body).slice(0, 2000),
    datePublished: new Date(p.created_at).toISOString(),
    ...(p.updated_at ? { dateModified: new Date(p.updated_at).toISOString() } : {}),
    author: a.staff ? { "@type": "Organization", name: "밍글", url: SITE_ORIGIN + "/about" }
      : { "@type": "Person", name: a.nick, ...(a.id ? { url: `${SITE_ORIGIN}/profile?id=${a.id}` } : {}) },
    ...(images.length ? { image: images.map((x) => `${SITE_ORIGIN}/api/img/${x}`) } : {}),
    interactionStatistic: [
      { "@type": "InteractionCounter", interactionType: "https://schema.org/LikeAction", userInteractionCount: p.likes },
      { "@type": "InteractionCounter", interactionType: "https://schema.org/CommentAction", userInteractionCount: cm.length },
      { "@type": "InteractionCounter", interactionType: "https://schema.org/ViewAction", userInteractionCount: p.views },
    ],
    isPartOf: { "@type": "WebPage", name: "밍글보드", url: SITE_ORIGIN + "/community" },
    comment: cm.slice(0, 50).map((c) => ({
      "@type": "Comment", text: c.body, datePublished: new Date(c.created_at).toISOString(),
      author: c.user_id === ADMIN_UID ? { "@type": "Organization", name: "밍글" } : { "@type": "Person", name: who(c).nick },
    })),
  };
  const crumbLd = {
    "@context": "https://schema.org", "@type": "BreadcrumbList",
    itemListElement: [["홈", "/"], ["커뮤니티", "/community"], [board.name, `/community?board=${p.board}#board`], [p.title, path]]
      .map(([n, u], i) => ({ "@type": "ListItem", position: i + 1, name: n, item: SITE_ORIGIN + u })),
  };
  const ogImg = images.length ? `${SITE_ORIGIN}/api/img/${images[0]}` : `${SITE_ORIGIN}/img/og/interior-wide.jpg`;
  const head = [
    `<title>${esc(p.title)} | 밍글보드 ${esc(board.name)}</title>`,
    `<meta name="description" content="${esc(desc)}">`,
    `<link rel="canonical" href="${SITE_ORIGIN}${path}">`,
    `<meta name="robots" content="${indexable ? "index, follow, max-image-preview:large" : "noindex, follow"}">`,
    `<meta property="og:site_name" content="MINGLE 밍글">`,
    `<meta property="og:title" content="${esc(p.title)}">`,
    `<meta property="og:description" content="${esc(desc)}">`,
    `<meta property="og:type" content="article">`,
    `<meta property="og:url" content="${SITE_ORIGIN}${path}">`,
    `<meta property="og:image" content="${esc(ogImg)}">`,
    `<meta property="og:locale" content="ko_KR">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>`,
    `<script type="application/ld+json">${JSON.stringify(crumbLd).replace(/</g, "\\u003c")}</script>`,
  ].join("\n  ");

  const tops = cm.filter((c) => !c.parent_id);
  const kids = (pid) => cm.filter((c) => c.parent_id === pid);
  const cHtml = (c, reply = false) => `<li class="cmt${reply ? " cmt--reply" : ""}" id="c-${esc(c.id)}">
        <div class="cmt__head">${authorHtml(who(c))}<time datetime="${new Date(c.created_at).toISOString()}">${kst(c.created_at)}</time></div>
        <p class="cmt__body">${esc(c.body).replace(/\n/g, "<br>")}</p>
        ${kids(c.id).length ? `<ol class="cmt-list cmt-list--reply">${kids(c.id).map((k) => cHtml(k, true)).join("")}</ol>` : ""}
      </li>`;

  const main = `
<article class="bpost" data-post-page data-id="${esc(p.id)}">
  <div class="wrap bpost__wrap">
    <nav class="crumbs" aria-label="현재 위치"><a href="/">홈</a><span aria-hidden="true">›</span><a href="/community">커뮤니티</a><span aria-hidden="true">›</span><a href="/community?board=${esc(p.board)}#board">${esc(board.name)}</a></nav>
    <header class="bpost__head">
      <a class="btag" href="/community?board=${esc(p.board)}#board">${esc(board.name)}</a>${p.pinned ? `<span class="btag btag--pin">고정</span>` : ""}
      <h1>${esc(p.title)}</h1>
      <div class="bpost__meta">${authorHtml(a)}<span class="bpost__time"><time datetime="${new Date(p.created_at).toISOString()}">${kst(p.created_at)}</time>${p.updated_at ? " · 고침" : ""} · 조회 <span data-views>${p.views}</span></span></div>
    </header>
    <div class="bpost__body">${bodyHtml(p.body)}</div>
    ${images.length ? `<div class="bpost__imgs">${images.map((x) => `<a href="/api/img/${esc(x)}" target="_blank" rel="noopener"><img src="/api/img/${esc(x)}" alt="${esc(p.title)} 첨부 사진" loading="lazy"></a>`).join("")}</div>` : ""}
    ${poll.length ? `<div class="poll" data-poll><p class="poll__q">투표</p><ul>${poll.map((o) => `<li>${esc(o.label)}</li>`).join("")}</ul></div>` : ""}
    <div class="bpost__actions" data-post-actions>
      <span class="chip">공감 ${p.likes}</span>
    </div>
    <section class="bcomments" id="comments" aria-labelledby="cmt-h">
      <h2 id="cmt-h">댓글 <span data-cmt-count>${cm.length}</span></h2>
      <ol class="cmt-list" data-comments>${tops.map((c) => cHtml(c)).join("") || `<li class="cmt-empty">아직 댓글이 없어요. 첫 댓글을 남겨 보세요.</li>`}</ol>
      <div data-comment-box></div>
    </section>
    <div class="bpost__foot">
      <a class="btn btn--ghost btn--sm" href="/community?board=${esc(p.board)}#board">← ${esc(board.name)} 목록</a>
      <a class="btn btn--primary btn--sm" href="/board/write?board=${esc(p.board)}">글쓰기</a>
    </div>
    <div class="bside" data-hot-posts></div>
  </div>
</article>`;

  return new Response(tpl.replace("<!--HEAD-->", head).replace("<!--MAIN-->", main), {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}

async function sitemap(env) {
  let rows = [];
  if (env.MINGLE_DB) {
    try {
      await ensureSchema(env);
      rows = (await env.MINGLE_DB.prepare(
        `SELECT id, created_at, updated_at FROM board_posts
          WHERE deleted = 0 AND hidden = 0 AND board <> 'lost' AND length(replace(body, ' ', '')) >= 40
          ORDER BY created_at DESC LIMIT 1000`
      ).all()).results || [];
    } catch {}
  }
  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${rows.map((r) => `  <url><loc>${SITE_ORIGIN}/board/${r.id}</loc><lastmod>${new Date(r.updated_at || r.created_at).toISOString().slice(0, 10)}</lastmod></url>`).join("\n")}
</urlset>
`;
  return new Response(body, { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=600" } });
}
