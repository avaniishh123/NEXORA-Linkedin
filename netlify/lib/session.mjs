// Shared helpers for the LinkedIn sign-in functions: settings, signed cookies, and the per-user data key.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "nx_session";
export const OAUTH_COOKIE = "nx_oauth";
export const SESSION_DAYS = 7;

export function env(name, { required = true } = {}) {
  const v = (globalThis.Netlify?.env?.get?.(name) ?? process.env[name] ?? "").trim();
  if (!v && required) throw new Error(`Missing environment variable ${name}`);
  return v;
}

export const b64url = (buf) => Buffer.from(buf).toString("base64url");
export const randomToken = (bytes = 32) => b64url(randomBytes(bytes));

function hmac(secret, data) {
  return createHmac("sha256", secret).update(data).digest();
}

export function safeEqual(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

// payload -> "base64url(json).base64url(hmac)"; tampering or expiry makes verify() return null.
export function sign(payload, secret) {
  const body = b64url(JSON.stringify(payload));
  return `${body}.${b64url(hmac(secret, body))}`;
}

export function verify(token, secret) {
  if (!token || typeof token !== "string" || !token.includes(".")) return null;
  const [body, sig] = token.split(".");
  if (!safeEqual(sig, b64url(hmac(secret, body)))) return null;
  try {
    const data = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (!data.exp || Date.now() / 1000 > data.exp) return null;
    return data;
  } catch {
    return null;
  }
}

export function readCookie(req, name) {
  const raw = req.headers.get("cookie") || "";
  for (const part of raw.split(";")) {
    const i = part.indexOf("=");
    if (i > -1 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return "";
}

export function cookie(name, value, { maxAge, path = "/" } = {}) {
  return [
    `${name}=${encodeURIComponent(value)}`,
    `Path=${path}`,
    "HttpOnly",
    "Secure",
    "SameSite=Lax",
    maxAge === undefined ? "" : `Max-Age=${maxAge}`,
  ].filter(Boolean).join("; ");
}

export const clearCookie = (name, path = "/") => cookie(name, "", { maxAge: 0, path });

export function sessionFrom(req) {
  return verify(readCookie(req, SESSION_COOKIE), env("SESSION_SECRET"));
}

// The browser encrypts the user's saved NEXORA data with this key. It is derived from the
// LinkedIn member id, so the same person always gets the same key. Never change DATA_KEY_SECRET
// after launch, or everyone's saved data becomes unreadable.
export function dataKeyFor(sub) {
  return hmac(env("DATA_KEY_SECRET"), `nexora-data-v1:${sub}`).toString("base64");
}

export function redirectUri(req) {
  return env("LINKEDIN_REDIRECT_URI", { required: false }) || new URL("/auth/linkedin/callback", req.url).toString();
}

export function redirect(location, cookies = []) {
  const headers = new Headers({ Location: location, "Cache-Control": "no-store" });
  for (const c of cookies) headers.append("Set-Cookie", c);
  return new Response(null, { status: 302, headers });
}

export function json(data, status = 200, cookies = []) {
  const headers = new Headers({ "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  for (const c of cookies) headers.append("Set-Cookie", c);
  return new Response(JSON.stringify(data), { status, headers });
}
