import { createHash, randomBytes } from "node:crypto";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { sql } from "./db.mjs";

const PORT = Number(process.env.PORT || 4173);
const ROOT = new URL(".", import.meta.url).pathname;
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
};
const AGES = new Set(["30s", "40s", "50s", "60s", "Prefer not to say"]);
const recent = new Map();

function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

function id() {
  return randomBytes(12).toString("hex");
}

function clean(value, max) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

function townOk(town) {
  return /^[A-Za-z][A-Za-z .,'-]{1,78}$/.test(town);
}

function send(res, status, body) {
  const json = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "private, no-store",
  });
  res.end(json);
}

function limited(key, max, windowMs) {
  const now = Date.now();
  const hits = (recent.get(key) || []).filter((at) => now - at < windowMs);
  if (hits.length >= max) {
    recent.set(key, hits);
    return true;
  }
  hits.push(now);
  recent.set(key, hits);
  return false;
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 8000) throw Object.assign(new Error("too large"), { status: 413 });
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw Object.assign(new Error("bad json"), { status: 400 });
  }
}

async function travelerFrom(req) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token || token.length > 80) return null;
  const rows = await sql("select * from travelers where token_hash = $1", [hashToken(token)]);
  return rows[0] || null;
}

function publicTraveler(row) {
  return {
    id: row.id,
    name: row.name,
    age: row.age,
    home: row.home,
    dog: row.dog === true || row.dog === "t",
    town: row.town,
    note: row.dog === true || row.dog === "t" ? "Traveling with a dog." : "Traveling through this town.",
    sample: false,
  };
}

async function blockedEither(a, b) {
  const rows = await sql(
    "select 1 from blocks where (blocker_id = $1 and blocked_id = $2) or (blocker_id = $2 and blocked_id = $1)",
    [a, b],
  );
  return rows.length > 0;
}

async function connected(a, b) {
  const rows = await sql(
    `select 1 from connection_requests
     where status = 'accepted'
       and ((from_id = $1 and to_id = $2) or (from_id = $2 and to_id = $1))`,
    [a, b],
  );
  return rows.length > 0;
}

async function handleApi(req, res, url) {
  if (req.method === "GET" && url.pathname === "/api/health") {
    send(res, 200, { ok: true, live: true });
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/session") {
    if (limited("session:" + (req.socket.remoteAddress || "local"), 8, 60_000)) {
      send(res, 429, { error: "Please wait a minute and try again." });
      return;
    }
    const body = await readBody(req);
    const name = clean(body.name, 24);
    const age = clean(body.age, 24);
    const home = clean(body.home, 40);
    if (!name || !AGES.has(age) || !home) {
      send(res, 400, { error: "Please enter a first name, age range, and home state." });
      return;
    }
    const token = randomBytes(24).toString("hex");
    const travelerId = id();
    await sql(
      `insert into travelers (id, token_hash, name, age, home, dog, rescue)
       values ($1, $2, $3, $4, $5, $6, $7)`,
      [travelerId, hashToken(token), name, age, home, !!body.dog, !!body.rescue],
    );
    send(res, 200, { id: travelerId, token });
    return;
  }

  const me = await travelerFrom(req);
  if (!me) {
    send(res, 401, { error: "Please save your traveler card again." });
    return;
  }

  if (req.method === "PUT" && url.pathname === "/api/me") {
    const body = await readBody(req);
    const town = clean(body.town, 80);
    const stateName = clean(body.stateName, 40);
    if (!townOk(town) || !stateName) {
      send(res, 400, { error: "Please choose a town." });
      return;
    }
    if (body.lat != null || body.lon != null || body.latitude != null || body.longitude != null) {
      send(res, 400, { error: "Nomadic keeps the town only." });
      return;
    }
    await sql(
      "update travelers set town = $2, state_name = $3, updated_at = now() where id = $1",
      [me.id, town, stateName],
    );
    send(res, 200, { ok: true, town });
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/nearby") {
    const town = clean(url.searchParams.get("town") || me.town, 80);
    if (!townOk(town)) {
      send(res, 400, { error: "Please choose a town." });
      return;
    }
    const rows = await sql(
      `select id, name, age, home, dog, town from travelers
       where town = $1 and id <> $2 and updated_at > now() - interval '3 days'
       order by updated_at desc
       limit 40`,
      [town, me.id],
    );
    const visible = [];
    for (const row of rows) {
      if (!(await blockedEither(me.id, row.id))) visible.push(publicTraveler(row));
    }
    send(res, 200, { people: visible });
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/requests") {
    const incoming = await sql(
      `select r.id, t.id as traveler_id, t.name, t.age, t.home, t.dog, t.town
       from connection_requests r join travelers t on t.id = r.from_id
       where r.to_id = $1 and r.status = 'pending'`,
      [me.id],
    );
    const outgoing = await sql(
      `select r.id, t.id as traveler_id, t.name, t.age, t.home, t.dog, t.town
       from connection_requests r join travelers t on t.id = r.to_id
       where r.from_id = $1 and r.status = 'pending'`,
      [me.id],
    );
    const connectedRows = await sql(
      `select t.id, t.name, t.age, t.home, t.dog, t.town
       from connection_requests r
       join travelers t on t.id = case when r.from_id = $1 then r.to_id else r.from_id end
       where r.status = 'accepted' and (r.from_id = $1 or r.to_id = $1)`,
      [me.id],
    );
    const keep = async (row) => !(await blockedEither(me.id, row.traveler_id || row.id));
    send(res, 200, {
      incoming: (await Promise.all(incoming.map(async (row) => ((await keep(row)) ? { requestId: row.id, ...publicTraveler({ ...row, id: row.traveler_id }) } : null)))).filter(Boolean),
      outgoing: (await Promise.all(outgoing.map(async (row) => ((await keep(row)) ? { requestId: row.id, ...publicTraveler({ ...row, id: row.traveler_id }) } : null)))).filter(Boolean),
      connected: (await Promise.all(connectedRows.map(async (row) => ((await keep(row)) ? publicTraveler(row) : null)))).filter(Boolean),
    });
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/requests") {
    if (limited("ask:" + me.id, 20, 60_000)) {
      send(res, 429, { error: "Please wait a minute before asking again." });
      return;
    }
    const body = await readBody(req);
    const toId = clean(body.toId, 40);
    if (!toId || toId === me.id) {
      send(res, 400, { error: "Please choose another traveler." });
      return;
    }
    const target = await sql("select id from travelers where id = $1", [toId]);
    if (!target.length || (await blockedEither(me.id, toId))) {
      send(res, 404, { error: "That traveler is not available." });
      return;
    }
    const existing = await sql(
      `select id, status, from_id, to_id from connection_requests
       where (from_id = $1 and to_id = $2) or (from_id = $2 and to_id = $1)`,
      [me.id, toId],
    );
    if (existing[0]?.status === "accepted") {
      send(res, 200, { status: "accepted" });
      return;
    }
    if (existing[0]?.status === "pending" && existing[0].to_id === me.id) {
      await sql("update connection_requests set status = 'accepted' where id = $1", [existing[0].id]);
      send(res, 200, { status: "accepted" });
      return;
    }
    if (!existing.length) {
      await sql(
        "insert into connection_requests (id, from_id, to_id, status) values ($1, $2, $3, 'pending')",
        [id(), me.id, toId],
      );
    } else if (existing[0].status === "declined") {
      await sql(
        "update connection_requests set from_id = $2, to_id = $3, status = 'pending', created_at = now() where id = $1",
        [existing[0].id, me.id, toId],
      );
    }
    send(res, 200, { status: "pending" });
    return;
  }

  const requestMatch = url.pathname.match(/^\/api\/requests\/([a-f0-9]+)\/(accept|decline)$/);
  if (req.method === "POST" && requestMatch) {
    const rows = await sql("select * from connection_requests where id = $1 and to_id = $2 and status = 'pending'", [
      requestMatch[1],
      me.id,
    ]);
    if (!rows.length) {
      send(res, 404, { error: "That request is not waiting." });
      return;
    }
    if (requestMatch[2] === "accept") {
      if (await blockedEither(me.id, rows[0].from_id)) {
        send(res, 404, { error: "That traveler is not available." });
        return;
      }
      await sql("update connection_requests set status = 'accepted' where id = $1", [rows[0].id]);
      send(res, 200, { status: "accepted" });
      return;
    }
    await sql("update connection_requests set status = 'declined' where id = $1", [rows[0].id]);
    send(res, 200, { status: "declined" });
    return;
  }

  const threadMatch = url.pathname.match(/^\/api\/threads\/([a-f0-9]+)$/);
  if (threadMatch && (req.method === "GET" || req.method === "POST")) {
    const other = threadMatch[1];
    if (!(await connected(me.id, other)) || (await blockedEither(me.id, other))) {
      send(res, 403, { error: "Messages open only after both people accept." });
      return;
    }
    if (req.method === "GET") {
      const rows = await sql(
        `select from_id, body, created_at from messages
         where (from_id = $1 and to_id = $2) or (from_id = $2 and to_id = $1)
         order by created_at asc
         limit 100`,
        [me.id, other],
      );
      send(res, 200, {
        messages: rows.map((row) => ({ me: row.from_id === me.id, text: row.body })),
      });
      return;
    }
    if (limited("msg:" + me.id, 30, 60_000)) {
      send(res, 429, { error: "Please wait a minute before sending again." });
      return;
    }
    const body = await readBody(req);
    const text = clean(body.text, 280);
    if (!text) {
      send(res, 400, { error: "Please write a message." });
      return;
    }
    await sql("insert into messages (id, from_id, to_id, body) values ($1, $2, $3, $4)", [id(), me.id, other, text]);
    send(res, 200, { ok: true });
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/blocks") {
    const body = await readBody(req);
    const blockedId = clean(body.id, 40);
    const reason = clean(body.reason, 140);
    if (!blockedId || blockedId === me.id) {
      send(res, 400, { error: "Please choose a traveler to block." });
      return;
    }
    await sql(
      `insert into blocks (blocker_id, blocked_id, reason) values ($1, $2, $3)
       on conflict (blocker_id, blocked_id) do update set reason = excluded.reason`,
      [me.id, blockedId, reason],
    );
    await sql(
      `update connection_requests set status = 'declined'
       where (from_id = $1 and to_id = $2) or (from_id = $2 and to_id = $1)`,
      [me.id, blockedId],
    );
    send(res, 200, { ok: true });
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/blocks") {
    const rows = await sql(
      `select t.id, t.name from blocks b join travelers t on t.id = b.blocked_id where b.blocker_id = $1`,
      [me.id],
    );
    send(res, 200, { people: rows.map((row) => ({ id: row.id, name: row.name })) });
    return;
  }

  send(res, 404, { error: "Not found." });
}

async function serveStatic(req, res, url) {
  let path = decodeURIComponent(url.pathname);
  if (path === "/") path = "/index.html";
  const safe = normalize(path).replace(/^(\.\.[/\\])+/, "");
  const file = join(ROOT, safe);
  if (!file.startsWith(ROOT)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }
  try {
    const info = await stat(file);
    if (!info.isFile()) throw new Error("missing");
    res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream" });
    createReadStream(file).pipe(res);
  } catch {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("Not found");
  }
}

createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    if (url.pathname.startsWith("/api/")) {
      await handleApi(req, res, url);
      return;
    }
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405);
      res.end("Method not allowed");
      return;
    }
    await serveStatic(req, res, url);
  } catch (error) {
    const status = error.status || 500;
    send(res, status, { error: status === 500 ? "Something went wrong. Please try again." : error.message });
  }
}).listen(PORT, "0.0.0.0", () => {
  console.log(`Nomadic listening on ${PORT}`);
});
