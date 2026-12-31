// GET /auth/linkedin/callback — LinkedIn sends the visitor back here with ?code=…&state=…
// Checks state against the cookie, swaps the code for tokens (server side, with the client secret),
// checks the ID token's issuer, audience, expiry and nonce, reads the profile, then starts a session.
import {
  env, verify, safeEqual, readCookie, cookie, clearCookie, sign, redirect, redirectUri,
  OAUTH_COOKIE, SESSION_COOKIE, SESSION_DAYS,
} from "../lib/session.mjs";

const fail = (reason) => redirect(`/?login=failed&reason=${encodeURIComponent(reason)}`, [clearCookie(OAUTH_COOKIE, "/auth")]);

// LinkedIn's docs give the first issuer; its live tokens can carry the second.
const ISSUERS = ["https://www.linkedin.com", "https://www.linkedin.com/oauth"];

function decodeIdToken(idToken) {
  try { return JSON.parse(Buffer.from(String(idToken).split(".")[1], "base64url").toString("utf8")); } catch { return null; }
}

export default async (req) => {
  if (req.method !== "GET") return new Response("Method not allowed", { status: 405 });
  const q = new URL(req.url).searchParams;
  if (q.get("error")) return fail(q.get("error") === "user_cancelled_login" || q.get("error") === "user_cancelled_authorize" ? "cancelled" : "denied");

  let secret, clientId, clientSecret;
  try { secret = env("SESSION_SECRET"); clientId = env("LINKEDIN_CLIENT_ID"); clientSecret = env("LINKEDIN_CLIENT_SECRET"); env("DATA_KEY_SECRET"); }
  catch (e) { console.error("auth-callback config:", e.message); return fail("config"); }

  const flow = verify(readCookie(req, OAUTH_COOKIE), secret);
  const code = q.get("code"), state = q.get("state");
  if (!flow || !code || !state || !safeEqual(state, flow.state)) return fail("state");

  // 1. code -> tokens
  let tokens;
  try {
    const r = await fetch("https://www.linkedin.com/oauth/v2/accessToken", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "authorization_code", code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri(req) }),
    });
    tokens = await r.json();
    if (!r.ok || !tokens.access_token) { console.error("token exchange failed:", r.status, tokens.error, tokens.error_description); return fail("token"); }
  } catch (e) { console.error("token exchange error:", e.message); return fail("network"); }

  // 2. ID token checks. It came straight from LinkedIn over TLS in the step above,
  //    so (per OpenID Connect Core 3.1.3.7) its claims can be checked without fetching signing keys.
  const claims = decodeIdToken(tokens.id_token);
  const now = Math.floor(Date.now() / 1000);
  const bad = !claims ? "missing" : !ISSUERS.includes(claims.iss) ? "issuer" : ![].concat(claims.aud).includes(clientId) ? "audience" :
    !(claims.exp > now) ? "expired" : claims.nonce !== undefined && !safeEqual(claims.nonce, flow.nonce) ? "nonce" : "";
  if (bad) { console.error("id token rejected:", bad, bad === "issuer" ? String(claims.iss) : ""); return fail("id_token"); }

  // 3. profile
  let me;
  try {
    const r = await fetch("https://api.linkedin.com/v2/userinfo", { headers: { Authorization: `Bearer ${tokens.access_token}` } });
    me = await r.json();
    if (!r.ok || !me.sub) { console.error("userinfo failed:", r.status); return fail("profile"); }
  } catch (e) { console.error("userinfo error:", e.message); return fail("network"); }
  if (me.sub !== claims.sub) { console.error("id token rejected: subject"); return fail("id_token"); }

  // 4. session (the LinkedIn access token is not kept)
  const session = sign({
    sub: me.sub,
    name: String(me.name || [me.given_name, me.family_name].filter(Boolean).join(" ") || "LinkedIn member").slice(0, 120),
    given_name: String(me.given_name || "").slice(0, 60),
    email: me.email_verified === false ? "" : String(me.email || "").slice(0, 200),
    picture: String(me.picture || "").slice(0, 1000),
    iat: now,
    exp: now + SESSION_DAYS * 86400,
  }, secret);

  return redirect("/", [clearCookie(OAUTH_COOKIE, "/auth"), cookie(SESSION_COOKIE, session, { maxAge: SESSION_DAYS * 86400 })]);
};

export const config = { path: "/auth/linkedin/callback" };
