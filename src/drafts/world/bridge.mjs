// Host bridge between the game frame and the world actor. The frame keeps its existing
// request/response shape (it hands `transmit` a body and gets a Response-like result back),
// so the whole game-side change is one function. This module owns the envelope, the token
// check, correlation and timeouts, and never touches the private-party channel.
//
// Live: useWorldHost mounts this in the app shell and the game's world flag is
// /ac-world/v1, so the host is reached on every join. It opens nothing until a
// token-bearing world:request arrives from the game frame.

export const WORLD_CHANNEL = "arcanecircle-world";
export const WORLD_PROTOCOL = 1;
export const WORLD_OPS = ["join", "sync", "leave"];
export const WORLD_TIMEOUT_MS = 8000;

const MAX_ID = 64;

export function createWorldRequest(id, body, token) {
  return { channel: WORLD_CHANNEL, v: WORLD_PROTOCOL, type: "world:request", id, body, token };
}

export function createWorldReply(id, status, payload) {
  return { channel: WORLD_CHANNEL, v: WORLD_PROTOCOL, type: "world:reply", id, status, body: payload ?? null };
}

// A frame message may act on the world only if it is this channel, this protocol, a known
// operation, and carries the token the host issued to this frame. Anything else is ignored.
export function validateWorldRequest(raw, expectedToken) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  if (raw.channel !== WORLD_CHANNEL || raw.v !== WORLD_PROTOCOL) return null;
  if (raw.type !== "world:request") return null;
  if (typeof raw.id !== "string" || !raw.id || raw.id.length > MAX_ID) return null;
  if (expectedToken && raw.token !== expectedToken) return null;
  const body = raw.body;
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  if (!WORLD_OPS.includes(body.op)) return null;
  return { id: raw.id, body };
}

export function validateWorldReply(raw, expectedId) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  if (raw.channel !== WORLD_CHANNEL || raw.v !== WORLD_PROTOCOL) return null;
  if (raw.type !== "world:reply") return null;
  if (raw.id !== expectedId) return null;
  if (!Number.isInteger(raw.status)) return null;
  return { status: raw.status, body: raw.body ?? null };
}

const rejectionStatus = (code) =>
  code === "auth_required" ? 401 : code === "expired" ? 410 : code === "rate" ? 429 : code === "service" ? 503 : 409;

// `connect()` returns a room handle ({ send, subscribe, close }) for this world shard.
// `postToFrame(envelope)` delivers a reply into the game frame.
// `identityName` (optional) pins the wizard name to the signed-in account, so a local save
// that was renamed cannot claim a different name than the account owns.
export function createWorldHost({
  connect,
  postToFrame,
  identityName = null,
  log = null,
  timeoutMs = WORLD_TIMEOUT_MS,
  now = () => Date.now(),
}) {
  let room = null;
  let subscription = null;
  const pending = new Map();

  function settle(id, status, body) {
    const request = pending.get(id);
    if (!request) return false;
    clearTimeout(request.timer);
    pending.delete(id);
    if (log) log("actor", `reply ${status}${body && body.error ? " " + body.error : ""}`);
    postToFrame(createWorldReply(id, status, body));
    return true;
  }

  function ensureRoom() {
    if (room) return room;
    room = connect();
    subscription = room.subscribe((msg) => {
      if (!msg || typeof msg.type !== "string") return;
      if (msg.type === "world:ready" && log) log("actor", `ready auth=${msg.authenticated ? "yes" : "NO"}`);
      if (msg.type === "world:error") {
        // The frame reads `body.error` as the code itself (it looks the reason up by it),
        // so the code travels as a string, never nested.
        settle(msg.id, rejectionStatus(msg.code), { error: msg.code });
        return;
      }
      if (msg.type === "world:state") settle(msg.id, 200, msg.state);
      else if (msg.type === "world:left") settle(msg.id, 200, msg.state);
    });
    return room;
  }

  function handleRequest(event, { frameWindow, origin, token } = {}) {
    if (!frameWindow || !event || event.source !== frameWindow) {
      if (log) log("host", "dropped: not the game frame");
      return false;
    }
    if (origin && event.origin !== origin) {
      if (log) log("host", `dropped: origin ${event.origin || "none"}`);
      return false;
    }
    const request = validateWorldRequest(event.data, token);
    if (!request) {
      const raw = event.data;
      if (log && raw && typeof raw === "object" && raw.type === "world:request") log("host", "dropped: envelope or token");
      return false;
    }

    let handle;
    try {
      handle = ensureRoom();
    } catch {
      if (log) log("actor", "connect failed");
      postToFrame(createWorldReply(request.id, 503, { error: "service" }));
      return true;
    }

    const body = request.body;
    // The account owns the name. Read it at request time, so a profile that finishes loading
    // after the socket opened still pins the wizard the account actually holds.
    const pin = typeof identityName === "function" ? identityName() : identityName;
    if (pin && body.profile && typeof body.profile === "object") {
      body.profile = { ...body.profile, name: pin };
    }

    const timer = setTimeout(() => {
      pending.delete(request.id);
      if (log) log("actor", `no reply in ${timeoutMs}ms`);
      postToFrame(createWorldReply(request.id, 504, { error: "offline" }));
    }, timeoutMs);
    pending.set(request.id, { timer, at: now() });
    try {
      handle.send({ ...body, id: request.id });
    } catch {
      settle(request.id, 503, { error: "service" });
    }
    return true;
  }

  function close() {
    for (const { timer } of pending.values()) clearTimeout(timer);
    pending.clear();
    try {
      subscription?.unsubscribe();
    } catch {
      // already gone
    }
    try {
      room?.close();
    } catch {
      // already gone
    }
    subscription = null;
    room = null;
  }

  return { handleRequest, close, pendingCount: () => pending.size };
}