// The site's own Worker form endpoints: the contact pipeline and the
// analytics event sink. Both write into the D1 database bound as DB.
//
// Contact (POST /api/_site/contact): { name, email, message, path } ->
//   shipsite_contact_messages (id msg_…, path, payload JSON, created_at ISO).
//   Rate limited per visitor; email must contain @, message must be present.
// Events (POST /api/_site/events): the page kit's { name, path, props, sid }
//   -> shipsite_events (id evt_…, name, path, props JSON, occurred_at, sid).
//   The five names the Worker itself owns (purchase, refund, checkout_started,
//   checkout_completed, trial_task) are refused with a 400 so a page can never
//   record a payment the payment platform did not verify or synthesise a
//   trial_task row (server-only settlement, see backend/trial-task.mjs). In
//   aggregate mode (no sid)
//   no identifier survives: sid, attempt_id and checkout references are
//   stripped from the stored props.

const EVENT_NAME = /^[a-z][a-z0-9_]{1,39}$/;
const WORKER_ONLY_EVENTS = new Set(["purchase", "refund", "checkout_started", "checkout_completed", "trial_task"]);
const IDENTIFIER_KEY = /sid|attempt|checkout/i;

const hexId = (prefix) => `${prefix}${crypto.randomUUID().replaceAll("-", "").slice(0, 16)}`;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

async function readJson(request, maxBytes) {
  const length = Number(request.headers.get("Content-Length") ?? "0");
  if (Number.isFinite(length) && length > maxBytes) return undefined;
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}

/** Only the pathname of a path or same-site URL survives, never a host or query. */
function cleanPath(value) {
  const raw = String(value ?? "/").trim();
  // A path: keep it, minus any query or fragment.
  if (raw.startsWith("/")) {
    const bare = raw.split(/[?#]/, 1)[0].slice(0, 200);
    return bare || "/";
  }
  // A full URL: accept only http(s) and keep just its path part, so no host
  // or scheme survives into the stored row.
  const match = raw.match(/^https?:\/\/[^/]+\/([^?#]*)/i);
  const path = match ? `/${match[1]}`.slice(0, 200) : "/";
  return path || "/";
}

const singleLine = (value, max) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);

// The tables these endpoints write to. The migrations under migrations/ are
// the source of truth and are applied to every environment, but a database
// the Worker meets without them (a fresh bind, a restored state that skipped
// the journal) would otherwise fail every write with "no such table". The
// first write per isolate therefore runs the same DDL with IF NOT EXISTS —
// a no-op where the migration already ran. Idempotent and safe to race.
let tablesReady = false;
async function ensureTables(db) {
  if (tablesReady) return;
  await db.batch([
    db.prepare(
      "CREATE TABLE IF NOT EXISTS shipsite_contact_messages (" +
        "id TEXT PRIMARY KEY, path TEXT NOT NULL DEFAULT '/', payload TEXT NOT NULL, created_at TEXT NOT NULL)"
    ),
    db.prepare(
      "CREATE TABLE IF NOT EXISTS shipsite_events (" +
        "id TEXT PRIMARY KEY, name TEXT NOT NULL, path TEXT NOT NULL DEFAULT '/', " +
        "props TEXT, occurred_at TEXT NOT NULL, sid TEXT)"
    ),
    db.prepare("CREATE INDEX IF NOT EXISTS idx_shipsite_events_name ON shipsite_events (name, occurred_at)"),
  ]);
  tablesReady = true;
}

// A per-isolate sliding window. It resets when the isolate restarts, which
// only ever widens the funnel by one window — acceptable for a contact form.
const contactHits = new Map();
const CONTACT_WINDOW_MS = 10 * 60 * 1000;
const CONTACT_MAX_PER_WINDOW = 5;

function contactRateLimited(ip) {
  const now = Date.now();
  const hits = (contactHits.get(ip) ?? []).filter((stamp) => now - stamp < CONTACT_WINDOW_MS);
  if (hits.length >= CONTACT_MAX_PER_WINDOW) {
    contactHits.set(ip, hits);
    return true;
  }
  hits.push(now);
  contactHits.set(ip, hits);
  if (contactHits.size > 5000) contactHits.clear();
  return false;
}

export async function handleContact(request, env) {
  if (request.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);
  const body = await readJson(request, 64 * 1024);
  if (!body || typeof body !== "object") return json({ ok: false, error: "invalid_body" }, 400);

  // Name is optional (the contract needs only email + message); email and message are required.
  const name = singleLine(body.name, 200);
  const email = singleLine(body.email, 254);
  const message = String(body.message ?? "").trim().slice(0, 20000);
  if (!email || !/^\S+@\S+$/.test(email)) return json({ ok: false, error: "invalid_field", field: "email" }, 400);
  if (!message) return json({ ok: false, error: "invalid_field", field: "message" }, 400);

  if (contactRateLimited(request.headers.get("CF-Connecting-IP") ?? "unknown")) {
    return json({ ok: false, error: "rate_limited" }, 429);
  }

  const db = env.DB;
  if (!db) return json({ ok: false, error: "store_failed" }, 500);
  try {
    await ensureTables(db);
    await db
      .prepare("INSERT INTO shipsite_contact_messages (id, path, payload, created_at) VALUES (?, ?, ?, ?)")
      .bind(hexId("msg_"), cleanPath(body.path), JSON.stringify({ name, email, message }), new Date().toISOString())
      .run();
  } catch (error) {
    console.warn(`contact-store-failed: ${error?.message ?? error}`);
    return json({ ok: false, error: "store_failed" }, 500);
  }
  return json({ ok: true });
}

export async function handleEvents(request, env) {
  if (request.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);
  const body = await readJson(request, 64 * 1024);
  if (!body || typeof body !== "object") return json({ ok: false, error: "invalid_body" }, 400);

  const items = Array.isArray(body.events) ? body.events : [body];
  const rows = [];
  for (const item of items.slice(0, 20)) {
    if (!item || typeof item !== "object") continue;
    const name = String(item.name ?? "");
    if (!EVENT_NAME.test(name)) return json({ ok: false, error: "invalid_name" }, 400);
    if (WORKER_ONLY_EVENTS.has(name)) return json({ ok: false, error: "worker_only_event" }, 400);
    const sid = typeof item.sid === "string" && item.sid.trim() ? item.sid.trim().slice(0, 100) : null;
    const props = item.props && typeof item.props === "object" && !Array.isArray(item.props) ? { ...item.props } : {};
    // Aggregate mode: no consented session id means no identifier of any kind.
    // Exception: checkout_open's checkout_id is a random opaque id naming the
    // checkout attempt, never the person (owner conversion fix
    // orq_r1ufward1m: expired unpaid checkouts must stay auditable), so it
    // survives aggregate mode too.
    if (!sid) {
      for (const key of Object.keys(props)) {
        if (key === "checkout_id") continue;
        if (IDENTIFIER_KEY.test(key)) delete props[key];
      }
      delete props.sid;
    }
    rows.push({
      id: hexId("evt_"),
      name,
      path: cleanPath(item.path),
      props: JSON.stringify(props),
      occurred_at: new Date().toISOString(),
      sid,
    });
  }
  if (!rows.length) return json({ ok: false, error: "invalid_body" }, 400);

  const db = env.DB;
  if (!db) return json({ ok: true, stored: 0 });
  try {
    await ensureTables(db);
    await db.batch(
      rows.map((row) =>
        db
          .prepare("INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, ?, ?, ?, ?)")
          .bind(row.id, row.name, row.path, row.props, row.occurred_at, row.sid)
      )
    );
  } catch (error) {
    console.warn(`event-store-failed: ${error?.message ?? error}`);
    return json({ ok: false, error: "store_failed" }, 500);
  }
  return json({ ok: true, stored: rows.length });
}
