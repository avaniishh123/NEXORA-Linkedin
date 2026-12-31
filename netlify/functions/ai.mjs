// /api/ai — the app's AI writer, using Google Gemini. The key stays on the server.
// GET says whether AI is set up. POST needs a signed-in user and returns the model's text.
import { env, sessionFrom, json } from "../lib/session.mjs";

const MAX_CHARS = 90000;
const base = "https://generativelanguage.googleapis.com/v1beta/models/";

function toContents(body) {
  if (Array.isArray(body.messages)) {
    return body.messages.slice(-40).filter((m) => m && typeof m.content === "string" && m.content.trim())
      .map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] }));
  }
  return typeof body.prompt === "string" && body.prompt.trim() ? [{ role: "user", parts: [{ text: body.prompt }] }] : [];
}

export default async (req) => {
  const key = env("GEMINI_API_KEY", { required: false });
  if (req.method === "GET") return json({ ai: !!key, search: !!key });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const origin = req.headers.get("origin");
  if (origin && origin !== new URL(req.url).origin) return json({ error: "forbidden" }, 403);
  let user;
  try { user = sessionFrom(req); } catch (e) { console.error("ai config:", e.message); return json({ error: "config" }, 500); }
  if (!user) return json({ error: "signed_out" }, 401);
  if (!key) return json({ error: "not_configured" }, 503);

  let body;
  try { body = await req.json(); } catch { return json({ error: "bad_request" }, 400); }
  const contents = toContents(body || {});
  if (!contents.length || JSON.stringify(contents).length > MAX_CHARS) return json({ error: "bad_request" }, 400);

  const model = env("GEMINI_MODEL", { required: false }) || "gemini-3.5-flash-lite";
  const generationConfig = { maxOutputTokens: 8192, ...(body.json ? { responseMimeType: "application/json" } : {}) };
  try {
    const r = await fetch(`${base}${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({ contents, generationConfig }),
      signal: AbortSignal.timeout(50000),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
      console.error("gemini failed:", r.status, data?.error?.status || "", String(data?.error?.message || "").slice(0, 200));
      return r.status === 429 ? json({ error: "rate_limited" }, 429) : json({ error: "ai_failed" }, 502);
    }
    const c = data.candidates?.[0];
    const text = (c?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || "").join("");
    if (!text.trim()) { console.error("gemini empty answer:", c?.finishReason || data.promptFeedback?.blockReason || "unknown"); return json({ error: "ai_failed" }, 502); }
    return json({ text });
  } catch (e) {
    console.error("gemini error:", e.name);
    return json({ error: "ai_failed" }, 502);
  }
};

export const config = { path: "/api/ai", rateLimit: { windowLimit: 20, windowSize: 60, aggregateBy: ["ip", "domain"] } };
