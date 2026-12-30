import { createHash, randomBytes } from "node:crypto";
import { sql } from "./db.mjs";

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

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "private, no-store",
    },
  });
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

async function readBody(request) {
  const length = Number(request.headers.get("content-length") || 0);
  if (length > 8000) throw Object.assign(new Error("too large"), { status: 413 });
  const text = await request.text();
  if (text.length > 8000) throw Object.assign(new Error("too large"), { status: 413 });
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw Object.assign(new Error("bad json"), { status: 400 });
  }
}

async function travelerFrom(request) {
  const header = request.headers.get("authorization") || "";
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

function clientKey(request) {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
}

export async function handleApi(request) {
  try {
    return await route(request);
  } catch (error) {
    const status = error.status || 500;
    return json(status, { error: status === 500 ? "Something went wrong. Please try again." : error.message });
  }
}

async function route(request) {
  const url = new URL(request.url);
  const method = request.method;

  if (method === "GET" && url.pathname === "/api/health") {
    return json(200, { ok: true, live: true });
  }

  if (method === "POST" && url.pathname === "/api/session") {
    if (limited("session:" + clientKey(request), 8, 60_000)) {
      return json(429, { error: "Please wait a minute and try again." });
    }
    const body = await readBody(request);
    const name = clean(body.name, 24);
    const age = clean(body.age, 24);
    const home = clean(body.home, 40);
    if (!name || !AGES.has(age) || !home) {
      return json(400, { error: "Please enter a first name, age range, and home state." });
    }
    const token = randomBytes(24).toString("hex");
    const travelerId = id();
    await sql(
      `insert into travelers (id, token_hash, name, age, home, dog, rescue)
       values ($1, $2, $3, $4, $5, $6, $7)`,
      [travelerId, hashToken(token), name, age, home, !!body.dog, !!body.rescue],
    );
    return json(200, { id: travelerId, token });
  }

  const me = await travelerFrom(request);
  if (!me) {
    return json(401, { error: "Please save your traveler card again." });
  }

  if (method === "PUT" && url.pathname === "/api/me") {
    const body = await readBody(request);
    const town = clean(body.town, 80);
    const stateName = clean(body.stateName, 40);
    if (!townOk(town) || !stateName) {
      return json(400, { error: "Please choose a town." });
    }
    if (body.lat != null || body.lon != null || body.latitude != null || body.longitude != null) {
      return json(400, { error: "Nomadic keeps the town only." });
    }
    await sql(
      "update travelers set town = $2, state_name = $3, updated_at = now() where id = $1",
      [me.id, town, stateName],
    );
    return json(200, { ok: true, town });
  }

  if (method === "GET" && url.pathname === "/api/nearby") {
    const town = clean(url.searchParams.get("town") || me.town, 80);
    if (!townOk(town)) {
      return json(400, { error: "Please choose a town." });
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
    return json(200, { people: visible });
  }

  if (method === "GET" && url.pathname === "/api/requests") {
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
    return json(200, {
      incoming: (await Promise.all(incoming.map(async (row) => ((await keep(row)) ? { requestId: row.id, ...publicTraveler({ ...row, id: row.traveler_id }) } : null)))).filter(Boolean),
      outgoing: (await Promise.all(outgoing.map(async (row) => ((await keep(row)) ? { requestId: row.id, ...publicTraveler({ ...row, id: row.traveler_id }) } : null)))).filter(Boolean),
      connected: (await Promise.all(connectedRows.map(async (row) => ((await keep(row)) ? publicTraveler(row) : null)))).filter(Boolean),
    });
  }

  if (method === "POST" && url.pathname === "/api/requests") {
    if (limited("ask:" + me.id, 20, 60_000)) {
      return json(429, { error: "Please wait a minute before asking again." });
    }
    const body = await readBody(request);
    const toId = clean(body.toId, 40);
    if (!toId || toId === me.id) {
      return json(400, { error: "Please choose another traveler." });
    }
    const target = await sql("select id from travelers where id = $1", [toId]);
    if (!target.length || (await blockedEither(me.id, toId))) {
      return json(404, { error: "That traveler is not available." });
    }
    const existing = await sql(
      `select id, status, from_id, to_id from connection_requests
       where (from_id = $1 and to_id = $2) or (from_id = $2 and to_id = $1)`,
      [me.id, toId],
    );
    if (existing[0]?.status === "accepted") {
      return json(200, { status: "accepted" });
    }
    if (existing[0]?.status === "pending" && existing[0].to_id === me.id) {
      await sql("update connection_requests set status = 'accepted' where id = $1", [existing[0].id]);
      return json(200, { status: "accepted" });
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
    return json(200, { status: "pending" });
  }

  const requestMatch = url.pathname.match(/^\/api\/requests\/([a-f0-9]+)\/(accept|decline)$/);
  if (method === "POST" && requestMatch) {
    const rows = await sql("select * from connection_requests where id = $1 and to_id = $2 and status = 'pending'", [
      requestMatch[1],
      me.id,
    ]);
    if (!rows.length) {
      return json(404, { error: "That request is not waiting." });
    }
    if (requestMatch[2] === "accept") {
      if (await blockedEither(me.id, rows[0].from_id)) {
        return json(404, { error: "That traveler is not available." });
      }
      await sql("update connection_requests set status = 'accepted' where id = $1", [rows[0].id]);
      return json(200, { status: "accepted" });
    }
    await sql("update connection_requests set status = 'declined' where id = $1", [rows[0].id]);
    return json(200, { status: "declined" });
  }

  const threadMatch = url.pathname.match(/^\/api\/threads\/([a-f0-9]+)$/);
  if (threadMatch && (method === "GET" || method === "POST")) {
    const other = threadMatch[1];
    if (!(await connected(me.id, other)) || (await blockedEither(me.id, other))) {
      return json(403, { error: "Messages open only after both people accept." });
    }
    if (method === "GET") {
      const rows = await sql(
        `select from_id, body, created_at from messages
         where (from_id = $1 and to_id = $2) or (from_id = $2 and to_id = $1)
         order by created_at asc
         limit 100`,
        [me.id, other],
      );
      return json(200, {
        messages: rows.map((row) => ({ me: row.from_id === me.id, text: row.body })),
      });
    }
    if (limited("msg:" + me.id, 30, 60_000)) {
      return json(429, { error: "Please wait a minute before sending again." });
    }
    const body = await readBody(request);
    const text = clean(body.text, 280);
    if (!text) {
      return json(400, { error: "Please write a message." });
    }
    await sql("insert into messages (id, from_id, to_id, body) values ($1, $2, $3, $4)", [id(), me.id, other, text]);
    return json(200, { ok: true });
  }

  if (method === "POST" && url.pathname === "/api/blocks") {
    const body = await readBody(request);
    const blockedId = clean(body.id, 40);
    const reason = clean(body.reason, 140);
    if (!blockedId || blockedId === me.id) {
      return json(400, { error: "Please choose a traveler to block." });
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
    return json(200, { ok: true });
  }

  if (method === "GET" && url.pathname === "/api/blocks") {
    const rows = await sql(
      `select t.id, t.name from blocks b join travelers t on t.id = b.blocked_id where b.blocker_id = $1`,
      [me.id],
    );
    return json(200, { people: rows.map((row) => ({ id: row.id, name: row.name })) });
  }

  return json(404, { error: "Not found." });
}
