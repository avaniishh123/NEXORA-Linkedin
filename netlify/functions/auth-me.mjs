// GET /api/me — tells the page who is signed in, plus the key that unlocks their saved data.
import { sessionFrom, dataKeyFor, json } from "../lib/session.mjs";

export default async (req) => {
  if (req.method !== "GET") return new Response("Method not allowed", { status: 405 });
  let s;
  try { s = sessionFrom(req); } catch (e) { console.error("auth-me config:", e.message); return json({ error: "config" }, 500); }
  if (!s) return json({ error: "signed_out" }, 401);
  return json({
    user: { sub: s.sub, name: s.name, given_name: s.given_name, email: s.email, picture: s.picture },
    dataKey: dataKeyFor(s.sub),
    expires: s.exp,
  });
};

export const config = { path: "/api/me" };
