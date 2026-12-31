// POST /auth/logout — ends the session. Only accepts same-site POSTs, so other sites can't sign people out.
import { clearCookie, SESSION_COOKIE } from "../lib/session.mjs";

export default async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const origin = req.headers.get("origin");
  if (origin && origin !== new URL(req.url).origin) return new Response("Forbidden", { status: 403 });
  const headers = new Headers({ "Cache-Control": "no-store" });
  headers.append("Set-Cookie", clearCookie(SESSION_COOKIE));
  return new Response(null, { status: 204, headers });
};

export const config = { path: "/auth/logout" };
