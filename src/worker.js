// Timetable Master: serves the game and admin page, and keeps tester codes and results.
import { DurableObject } from "cloudflare:workers";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I
const CODE_RE = /^[A-Z2-9]{8}$/;
const MAX_RESULT_BYTES = 64 * 1024;

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

function newCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

// Compare two strings without stopping at the first difference.
function sameText(a, b) {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

export class TesterStore extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS testers (
      code TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      created INTEGER NOT NULL,
      started INTEGER,
      finished INTEGER,
      result TEXT
    )`);
  }
  list() {
    return this.sql.exec("SELECT * FROM testers ORDER BY created DESC").toArray()
      .map((r) => ({ ...r, result: r.result ? JSON.parse(r.result) : null }));
  }
  create(name) {
    for (let i = 0; i < 5; i++) {
      const code = newCode();
      if (this.sql.exec("SELECT 1 FROM testers WHERE code = ?", code).toArray().length) continue;
      const created = Date.now();
      this.sql.exec("INSERT INTO testers (code, name, created) VALUES (?, ?, ?)", code, name, created);
      return { code, name, created, started: null, finished: null, result: null };
    }
    throw new Error("Could not make a unique code");
  }
  remove(code) {
    this.sql.exec("DELETE FROM testers WHERE code = ?", code);
    return true;
  }
  // Called when a tester opens their link.
  start(code) {
    const row = this.sql.exec("SELECT name, started, finished FROM testers WHERE code = ?", code).toArray()[0];
    if (!row) return { error: "unknown" };
    if (row.finished) return { error: "used" };
    if (!row.started) this.sql.exec("UPDATE testers SET started = ? WHERE code = ?", Date.now(), code);
    return { ok: true, name: row.name };
  }
  // Saves the result once; the code can't be used again after that.
  submit(code, result) {
    const row = this.sql.exec("SELECT finished FROM testers WHERE code = ?", code).toArray()[0];
    if (!row) return { error: "unknown" };
    if (row.finished) return { error: "used" };
    const now = Date.now();
    this.sql.exec("UPDATE testers SET finished = ?, started = COALESCE(started, ?), result = ? WHERE code = ?",
      now, now, JSON.stringify(result), code);
    return { ok: true };
  }
}

async function readJson(request) {
  const text = await request.text();
  if (text.length > MAX_RESULT_BYTES) throw new Error("too large");
  return JSON.parse(text || "{}");
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (!path.startsWith("/api/")) {
      const res = await env.ASSETS.fetch(request);
      // On this site the game only opens from a tester link.
      const isGame = path === "/" || path === "/index.html" || path === "/index";
      if (isGame && (res.headers.get("content-type") || "").includes("text/html")) {
        return new HTMLRewriter()
          .on("body", { element(el) { el.setAttribute("data-needcode", ""); } })
          .transform(res);
      }
      return res;
    }

    const store = env.STORE.get(env.STORE.idFromName("main"));
    try {
      // ---- tester side ----
      if (path === "/api/start" && request.method === "POST") {
        const { code } = await readJson(request);
        const c = String(code || "").toUpperCase();
        if (!CODE_RE.test(c)) return json({ error: "unknown" }, 404);
        const r = await store.start(c);
        return json(r, r.ok ? 200 : r.error === "used" ? 409 : 404);
      }
      if (path === "/api/submit" && request.method === "POST") {
        const { code, result } = await readJson(request);
        const c = String(code || "").toUpperCase();
        if (!CODE_RE.test(c) || !result || typeof result !== "object") return json({ error: "bad request" }, 400);
        const r = await store.submit(c, result);
        return json(r, r.ok ? 200 : r.error === "used" ? 409 : 404);
      }

      // ---- admin side ----
      if (path.startsWith("/api/admin/")) {
        if (!env.ADMIN_PASSWORD) return json({ error: "no-password-set" }, 503);
        const given = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
        if (!sameText(given, env.ADMIN_PASSWORD)) return json({ error: "wrong-password" }, 401);

        if (path === "/api/admin/testers" && request.method === "GET") return json({ testers: await store.list() });
        if (path === "/api/admin/testers" && request.method === "POST") {
          const { name } = await readJson(request);
          const n = String(name || "").trim().slice(0, 80);
          if (!n) return json({ error: "name required" }, 400);
          return json({ tester: await store.create(n) }, 201);
        }
        const m = path.match(/^\/api\/admin\/testers\/([A-Z2-9]{8})$/);
        if (m && request.method === "DELETE") return json({ ok: await store.remove(m[1]) });
      }
      return json({ error: "not found" }, 404);
    } catch (e) {
      return json({ error: "bad request" }, 400);
    }
  },
};
