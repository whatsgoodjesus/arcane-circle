import { Instances, Rejection } from "./engine.mjs";

// Platform-free room logic for the shared world. The actor shell (entry.ts) binds this
// to sockets and storage; tests bind it to mocks. It owns admission, the per-connection
// roster, rate limiting and reconnect, and delegates every game rule to the engine, which
// validates all client input.

export const WORLD_PROTOCOL_VERSION = 1;
export const MESSAGES_PER_SECOND = 30;
export const ROSTER_KEY = "roster";
const MAX_ID = 64;

export function createWorldRoom({
  config,
  loadGrant,
  storage = null,
  now = () => performance.now(),
  requireAccount = true,
}) {
  const instances = new Instances(config, { now, requireGrant: requireAccount });
  const conns = new Map(); // conn.id -> { grant, handle, zone, windowStart, count }
  const roster = new Map(); // conn.id -> { subject, zone, profile }

  async function restore() {
    if (!storage) return;
    const saved = await storage.get(ROSTER_KEY);
    if (Array.isArray(saved)) {
      for (const row of saved) {
        if (Array.isArray(row) && row.length === 2 && typeof row[0] === "string") roster.set(row[0], row[1]);
      }
    }
  }

  async function persist() {
    if (storage) await storage.put(ROSTER_KEY, [...roster.entries()]);
  }

  function dropSession(handle) {
    const session = handle && instances.sessions.get(handle);
    if (session) instances.drop(session);
  }

  function rateOk(entry) {
    const t = now();
    if (!entry.windowStart || t - entry.windowStart >= 1000) {
      entry.windowStart = t;
      entry.count = 0;
    }
    entry.count += 1;
    return entry.count <= MESSAGES_PER_SECOND;
  }

  async function entryFor(conn) {
    const existing = conns.get(conn.id);
    if (existing) return existing;
    const identity = conn.identity || { type: "anonymous" };
    const userId = identity.type === "authenticated" ? identity.userId : null;
    const grant = userId && loadGrant ? await loadGrant(userId) : null;
    const entry = { grant, handle: null, zone: null, windowStart: 0, count: 0 };
    conns.set(conn.id, entry);
    return entry;
  }

  // A reconnect, a reload, or a hibernation wake must never be blocked by its own former
  // seat, and must never leave a ghost seat holding capacity.
  function releaseSeat(entry) {
    if (entry.handle) dropSession(entry.handle);
    entry.handle = null;
    if (entry.grant?.subject) {
      for (const session of [...instances.sessions.values()]) {
        if (session.subject === entry.grant.subject) instances.drop(session);
      }
    }
  }

  async function join(conn, body) {
    const entry = await entryFor(conn);
    // The account owns the name and loadout. Re-read it at join, so a wizard renamed or newly
    // equipped after the socket opened is not refused against a grant read hours ago.
    const identity = conn.identity || { type: "anonymous" };
    if (identity.type === "authenticated" && loadGrant) entry.grant = await loadGrant(identity.userId);
    if (requireAccount && !entry.grant) {
      // Signed in with no wizard on the account is a different fix from not being signed in,
      // so it gets its own reason instead of one opaque "auth required".
      throw new Rejection(identity.type === "authenticated" ? "no_profile" : "auth_required");
    }
    releaseSeat(entry);
    const zone = typeof body.zone === "string" ? body.zone.slice(0, 24) : "";
    const profile = body.profile;
    const snapshot = instances.request({ v: WORLD_PROTOCOL_VERSION, op: "join", zone, profile }, entry.grant);
    entry.handle = snapshot.handle;
    entry.zone = snapshot.zone;
    roster.set(conn.id, { subject: entry.grant?.subject ?? null, zone: snapshot.zone, profile });
    await persist();
    return snapshot;
  }

  async function sync(conn, body) {
    const entry = await entryFor(conn);
    if (!entry.handle) throw new Rejection("expired");
    const snapshot = instances.request(
      {
        v: WORLD_PROTOCOL_VERSION,
        op: "sync",
        handle: entry.handle,
        seq: body.seq,
        revision: body.revision,
        input: body.input,
        profile: body.profile,
        private: body.private,
        recall: body.recall,
        pulse: body.pulse,
      },
      entry.grant,
    );
    if (entry.zone !== snapshot.zone) {
      entry.zone = snapshot.zone;
      const row = roster.get(conn.id);
      if (row) {
        row.zone = snapshot.zone;
        if (body.profile !== undefined) row.profile = body.profile;
        await persist();
      }
    }
    return snapshot;
  }

  async function leave(conn) {
    const entry = conns.get(conn.id);
    if (entry) releaseSeat(entry);
    roster.delete(conn.id);
    await persist();
    return { v: WORLD_PROTOCOL_VERSION, left: true };
  }

  async function connect(conn) {
    const entry = await entryFor(conn);
    conn.send({ type: "world:ready", authenticated: Boolean(entry.grant), requireAccount });
  }

  async function message(conn, msg) {
    const entry = await entryFor(conn);
    if (!rateOk(entry)) {
      conn.send({ type: "world:error", id: null, code: "rate" });
      return;
    }
    if (!msg || typeof msg !== "object" || Array.isArray(msg)) return;
    const id = typeof msg.id === "string" && msg.id && msg.id.length <= MAX_ID ? msg.id : null;
    try {
      if (msg.op === "join") {
        conn.send({ type: "world:state", id, state: await join(conn, msg) });
      } else if (msg.op === "leave") {
        conn.send({ type: "world:left", id, state: await leave(conn) });
      } else if (msg.op === "sync") {
        conn.send({ type: "world:state", id, state: await sync(conn, msg) });
      } else {
        conn.send({ type: "world:error", id, code: "op" });
      }
    } catch (err) {
      const code = err instanceof Rejection ? err.message : "service";
      conn.send({ type: "world:error", id, code });
    }
  }

  async function close(conn) {
    const entry = conns.get(conn.id);
    if (entry) releaseSeat(entry);
    conns.delete(conn.id);
    roster.delete(conn.id);
    await persist();
  }

  // Runs on every wake. A hibernation wake keeps sockets attached without re-running
  // connect, so every still-live connection is re-seated here from the roster.
  async function start(liveConns = []) {
    await restore();
    const live = new Set(liveConns.map((c) => c.id));
    for (const id of [...roster.keys()]) if (!live.has(id)) roster.delete(id);
    for (const conn of liveConns) {
      const entry = await entryFor(conn);
      const row = roster.get(conn.id);
      if (!row) continue;
      try {
        conn.send({ type: "world:state", id: null, state: await join(conn, row) });
      } catch {
        // A seat that cannot be restored (capacity, renamed profile) is dropped; the
        // client joins again with fresh state on its next message.
        roster.delete(conn.id);
      }
    }
    await persist();
  }

  return { start, connect, message, close, instances };
}