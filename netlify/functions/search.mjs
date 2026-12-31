// POST /api/search — public web search through Tavily, for signed-in users.
// Uses TAVILY_API_KEY when it is set, and Tavily's light keyless access when it isn't.
import { env, sessionFrom, json } from "../lib/session.mjs";

// Country versions of a profile link (in.linkedin.com/in/x) all become www.linkedin.com/in/x.
export function cleanUrl(raw) {
  let u;
  try { u = new URL(raw); } catch { return ""; }
  if (u.protocol !== "https:") return "";
  const m = /(^|\.)linkedin\.com$/i.test(u.hostname) && u.pathname.match(/^\/in\/([^/]+)/i);
  return m ? `https://www.linkedin.com/in/${m[1]}` : u.toString();
}

async function search(key, { q, linkedin }) {
  const r = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(key ? { Authorization: `Bearer ${key}` } : { "X-Tavily-Access-Mode": "keyless" }) },
    body: JSON.stringify({
      query: q, search_depth: "basic", max_results: linkedin ? 20 : 10,
      ...(linkedin ? { include_domains: ["linkedin.com/in"] } : { exclude_domains: ["linkedin.com"] }),
    }),
    signal: AbortSignal.timeout(20000),
  });
  if (!r.ok) {
    console.error("tavily failed:", r.status, key ? "with key" : "keyless", (await r.text().catch(() => "")).slice(0, 200));
    throw new Error([429, 432, 433].includes(r.status) ? "rate_limited" : "search_failed");
  }
  const data = await r.json();
  return Array.isArray(data.results) ? data.results : [];
}

export default async (req) => {
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const origin = req.headers.get("origin");
  if (origin && origin !== new URL(req.url).origin) return json({ error: "forbidden" }, 403);
  let user;
  try { user = sessionFrom(req); } catch (e) { console.error("search config:", e.message); return json({ error: "config" }, 500); }
  if (!user) return json({ error: "signed_out" }, 401);

  let body;
  try { body = await req.json(); } catch { return json({ error: "bad_request" }, 400); }
  const queries = (Array.isArray(body?.queries) ? body.queries : []).slice(0, 3)
    .map((x) => ({ q: String(x?.q || "").trim().slice(0, 300), linkedin: !!x?.linkedin })).filter((x) => x.q);
  if (!queries.length) return json({ error: "bad_request" }, 400);

  const key = env("TAVILY_API_KEY", { required: false });
  const done = await Promise.allSettled(queries.map((x) => search(key, x)));
  if (done.every((d) => d.status === "rejected")) {
    const limited = done.some((d) => d.reason?.message === "rate_limited");
    return json({ error: limited ? "rate_limited" : "search_failed" }, limited ? 429 : 502);
  }
  const seen = new Set(), results = [];
  for (const d of done) for (const x of d.status === "fulfilled" ? d.value : []) {
    const url = cleanUrl(x.url);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    results.push({ url, title: String(x.title || "").slice(0, 200), text: String(x.content || "").slice(0, 900), date: String(x.published_date || "").slice(0, 30) });
  }
  console.log("search ok:", results.filter((r) => r.url.startsWith("https://www.linkedin.com/in/")).length, "profiles,", results.length, "pages,", key ? "with key" : "keyless");
  return json({ results });
};

export const config = { path: "/api/search", rateLimit: { windowLimit: 12, windowSize: 60, aggregateBy: ["ip", "domain"] } };
