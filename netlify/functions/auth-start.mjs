// GET /auth/linkedin — sends the visitor to LinkedIn's sign-in page.
// A random "state" (CSRF protection) and "nonce" are kept in a short-lived signed, HttpOnly cookie.
import { env, randomToken, sign, cookie, redirect, redirectUri, OAUTH_COOKIE } from "../lib/session.mjs";

export default async (req) => {
  if (req.method !== "GET") return new Response("Method not allowed", { status: 405 });
  try {
    const state = randomToken(), nonce = randomToken();
    const exp = Math.floor(Date.now() / 1000) + 600; // 10 minutes to finish signing in
    const flow = sign({ state, nonce, exp }, env("SESSION_SECRET"));
    const url = new URL("https://www.linkedin.com/oauth/v2/authorization");
    url.search = new URLSearchParams({
      response_type: "code",
      client_id: env("LINKEDIN_CLIENT_ID"),
      redirect_uri: redirectUri(req),
      scope: "openid profile email",
      state,
      nonce,
    }).toString();
    return redirect(url.toString(), [cookie(OAUTH_COOKIE, flow, { maxAge: 600, path: "/auth" })]);
  } catch (e) {
    console.error("auth-start failed:", e.message);
    return redirect("/?login=failed&reason=config");
  }
};

export const config = { path: "/auth/linkedin" };
