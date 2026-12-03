/**
 * 게시판 사진 — /api/img/<id>
 * 가려진 사진이나 지운 글의 사진은 보이지 않습니다.
 */
import { ensureSchema } from "../../../lib/schema.js";

export async function onRequestGet({ env, params }) {
  const id = String(params.id || "").replace(/[^a-z0-9]/g, "").slice(0, 20);
  if (!id || !env.MINGLE_DB) return new Response("Not found", { status: 404 });
  await ensureSchema(env);
  const r = await env.MINGLE_DB.prepare("SELECT mime, data, hidden FROM images WHERE id = ?").bind(id).first();
  if (!r || r.hidden) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  const d = r.data;
  const body = d instanceof ArrayBuffer ? d : ArrayBuffer.isView(d) ? d : new Uint8Array(d);
  return new Response(body, {
    headers: {
      "Content-Type": ["image/jpeg", "image/png", "image/webp"].includes(r.mime) ? r.mime : "application/octet-stream",
      "Cache-Control": "public, max-age=86400",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
    },
  });
}
