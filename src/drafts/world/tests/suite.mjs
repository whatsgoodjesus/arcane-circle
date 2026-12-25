// World draft test suite. Runs against the real authoritative rules, the real engine, the
// room core, the host bridge and the existing private-party protocol. No network, no actor,
// no accounts, no real user data.
//
// Executed by the harness in this turn (see README): the harness evaluates each module in
// its own scope and calls runSuite with the loaded exports.

export async function runSuite(deps) {
  const { Arc, Instances, Rejection, createWorldRoom, bridge, party, WORLD_CONFIG } = deps;
  const results = [];
  const assert = (ok, message) => {
    if (!ok) throw new Error(message);
  };
  const test = async (name, fn) => {
    try {
      await fn();
      results.push({ name, pass: true });
    } catch (err) {
      results.push({ name, pass: false, detail: err && err.message ? err.message : String(err) });
    }
  };

  // ---------- helpers ----------
  const look = Arc.wizard.roll();
  const code = Arc.wizard.encode(look);
  const PET = Object.keys(Arc.pets)[0];
  const MOUNT = Object.keys(Arc.mounts)[0];

  function unlockFor(zone) {
    const worlds = Arc.worlds || {};
    const keys = Object.keys(worlds);
    const candidates = [[], keys];
    for (const key of keys) {
      candidates.push([key]);
      const boss = worlds[key] && worlds[key].boss;
      if (typeof boss === "string") candidates.push([boss]);
      if (Array.isArray(boss)) candidates.push(boss);
    }
    for (const bosses of candidates) {
      try {
        if (Arc.unlocked({ bosses }, zone)) return bosses;
      } catch {
        // a candidate shape the rules do not accept
      }
    }
    throw new Error("no boss list unlocks " + zone);
  }

  const BOSSES = unlockFor("reach");

  function clock() {
    let t = 1000;
    return { now: () => t, advance: (ms) => { t += ms; } };
  }

  function storage() {
    const map = new Map();
    return {
      map,
      get: async (key) => map.get(key),
      put: async (key, value) => { map.set(key, value); },
    };
  }

  function conn(id, userId) {
    return {
      id,
      identity: userId ? { type: "authenticated", userId } : { type: "anonymous" },
      sent: [],
      send(message) { this.sent.push(message); },
      reject() {},
    };
  }

  function grant(subject, name) {
    return { subject, name, bosses: BOSSES, mounts: [MOUNT], pets: [PET] };
  }

  function profile(name) {
    return { name, cosmeticId: code, petId: PET, mountId: MOUNT, riding: false };
  }

  async function makeRoom({ grants = {}, requireAccount = true, store = storage(), time = clock() } = {}) {
    const room = createWorldRoom({
      config: WORLD_CONFIG,
      storage: store,
      now: time.now,
      requireAccount,
      loadGrant: async (userId) => grants[userId] || null,
    });
    return { room, store, time };
  }

  const last = (c) => c.sent[c.sent.length - 1];
  const codeOf = (c) => (last(c) && last(c).type === "world:error" ? last(c).code : null);

  async function joinAs(room, c, name, zone = "reach", extra = {}) {
    await room.connect(c);
    await room.message(c, { id: "j", op: "join", zone, profile: { ...profile(name), ...extra } });
    return last(c);
  }

  // ---------- 1. frame/host protocol ----------
  await test("protocol accepts a well-formed world request", () => {
    const req = bridge.createWorldRequest("a1", { op: "join", zone: "reach", profile: profile("Tester1") }, "tok");
    const parsed = bridge.validateWorldRequest(req, "tok");
    assert(parsed && parsed.id === "a1" && parsed.body.op === "join", "valid request was rejected");
  });

  await test("protocol rejects wrong channel, version, op, id and token", () => {
    const base = bridge.createWorldRequest("a1", { op: "sync" }, "tok");
    assert(!bridge.validateWorldRequest({ ...base, channel: "arcanecircle-mp" }, "tok"), "foreign channel accepted");
    assert(!bridge.validateWorldRequest({ ...base, v: 2 }, "tok"), "wrong version accepted");
    assert(!bridge.validateWorldRequest({ ...base, body: { op: "cast" } }, "tok"), "unknown op accepted");
    assert(!bridge.validateWorldRequest({ ...base, id: "" }, "tok"), "empty id accepted");
    assert(!bridge.validateWorldRequest({ ...base, token: "other" }, "tok"), "wrong token accepted");
    assert(!bridge.validateWorldRequest(base, "expected"), "missing token accepted");
  });

  await test("protocol rejects malformed replies", () => {
    const reply = bridge.createWorldReply("a1", 200, { zone: "reach" });
    assert(bridge.validateWorldReply(reply, "a1"), "valid reply rejected");
    assert(!bridge.validateWorldReply(reply, "a2"), "reply matched the wrong request");
    assert(!bridge.validateWorldReply({ ...reply, status: "200" }, "a1"), "non-numeric status accepted");
  });

  // ---------- 2. host bridge ----------
  await test("host bridge forwards a frame request and returns the actor reply", async () => {
    const sent = [];
    let cb = null;
    const room = { send: (m) => sent.push(m), subscribe: (fn) => { cb = fn; return { unsubscribe() {} }; }, close() {} };
    const out = [];
    const host = bridge.createWorldHost({ connect: () => room, postToFrame: (m) => out.push(m) });
    const frame = {};
    const data = bridge.createWorldRequest("r1", { op: "join", zone: "reach", profile: profile("Tester1") }, "tok");
    const handled = host.handleRequest({ source: frame, origin: "https://app.test", data }, { frameWindow: frame, origin: "https://app.test", token: "tok" });
    assert(handled, "request not handled");
    assert(sent.length === 1 && sent[0].id === "r1" && sent[0].op === "join", "request not forwarded with its id");
    cb({ type: "world:state", id: "r1", state: { zone: "reach", instance: "meadow-1" } });
    assert(out.length === 1 && out[0].status === 200 && out[0].body.instance === "meadow-1", "reply not returned");
    host.close();
  });

  await test("host bridge ignores foreign frames and unproven tokens", async () => {
    const sent = [];
    const room = { send: (m) => sent.push(m), subscribe: () => ({ unsubscribe() {} }), close() {} };
    const host = bridge.createWorldHost({ connect: () => room, postToFrame: () => {} });
    const frame = {};
    const data = bridge.createWorldRequest("r2", { op: "sync" }, "tok");
    assert(!host.handleRequest({ source: {}, origin: "https://app.test", data }, { frameWindow: frame, origin: "https://app.test", token: "tok" }), "foreign frame accepted");
    assert(!host.handleRequest({ source: frame, origin: "https://evil.test", data }, { frameWindow: frame, origin: "https://app.test", token: "tok" }), "foreign origin accepted");
    assert(!host.handleRequest({ source: frame, origin: "https://app.test", data: { ...data, token: "nope" } }, { frameWindow: frame, origin: "https://app.test", token: "tok" }), "wrong token accepted");
    assert(sent.length === 0, "rejected frames still reached the room");
    host.close();
  });

  await test("host bridge maps an actor rejection to an HTTP status", async () => {
    let cb = null;
    const room = { send() {}, subscribe: (fn) => { cb = fn; return { unsubscribe() {} }; }, close() {} };
    const out = [];
    const host = bridge.createWorldHost({ connect: () => room, postToFrame: (m) => out.push(m) });
    const frame = {};
    host.handleRequest({ source: frame, origin: "o", data: bridge.createWorldRequest("r3", { op: "join" }, "t") }, { frameWindow: frame, origin: "o", token: "t" });
    cb({ type: "world:error", id: "r3", code: "auth_required" });
    // The code travels as the bare string the frame reads; the frame also accepts a
    // nested { code }, which is the shape its own timeout reply uses.
    assert(out[0].status === 401 && out[0].body.error === "auth_required", "auth rejection not mapped to 401");
    host.close();
  });

  await test("host bridge pins the wizard name to the signed-in account", async () => {
    const sent = [];
    const room = { send: (m) => sent.push(m), subscribe: () => ({ unsubscribe() {} }), close() {} };
    const host = bridge.createWorldHost({ connect: () => room, postToFrame: () => {}, identityName: "AccountName" });
    const frame = {};
    host.handleRequest(
      { source: frame, origin: "o", data: bridge.createWorldRequest("r4", { op: "join", zone: "reach", profile: profile("LocalName") }, "t") },
      { frameWindow: frame, origin: "o", token: "t" },
    );
    assert(sent[0].profile.name === "AccountName", "host did not pin the account name");
    host.close();
  });

  await test("host bridge times out an unanswered request", async () => {
    const room = { send() {}, subscribe: () => ({ unsubscribe() {} }), close() {} };
    const out = [];
    const host = bridge.createWorldHost({ connect: () => room, postToFrame: (m) => out.push(m), timeoutMs: 5 });
    const frame = {};
    host.handleRequest({ source: frame, origin: "o", data: bridge.createWorldRequest("r5", { op: "sync" }, "t") }, { frameWindow: frame, origin: "o", token: "t" });
    await new Promise((r) => setTimeout(r, 20));
    assert(out.length === 1 && out[0].status === 504, "no timeout reply");
    assert(host.pendingCount() === 0, "timed-out request left pending");
    host.close();
  });

  // ---------- 3. authenticated ownership ----------
  await test("an anonymous connection cannot join the world", async () => {
    const { room } = await makeRoom();
    const c = conn("anon-1", null);
    await room.connect(c);
    await room.message(c, { id: "j", op: "join", zone: "reach", profile: profile("Anon") });
    assert(codeOf(c) === "auth_required", "anonymous join was not refused: " + codeOf(c));
  });

  await test("a signed-in account without a profile is refused", async () => {
    const { room } = await makeRoom({ grants: {} });
    const c = conn("c1", "user-none");
    await room.message(c, { id: "j", op: "join", zone: "reach", profile: profile("Nobody") });
    // Signed in with no wizard on the account is refused with its own reason, which the
    // game explains separately from the plain sign-in prompt.
    assert(codeOf(c) === "no_profile", "profile-less account was not refused with its own reason");
  });

  await test("a client cannot claim a name or loadout it does not own", async () => {
    const { room } = await makeRoom({ grants: { "user-a": grant("user-a", "Willow") } });
    const c = conn("c2", "user-a");
    await room.message(c, { id: "j", op: "join", zone: "reach", profile: profile("SomeoneElse") });
    assert(codeOf(c) === "not_owned", "a foreign name was accepted");
    const d = conn("c3", "user-a");
    await room.message(d, { id: "j2", op: "join", zone: "reach", profile: { ...profile("Willow"), petId: "not-a-pet" } });
    assert(codeOf(d) === "bad_gear", "an unowned pet was accepted");
  });

  await test("a verified account joins with its own name and loadout", async () => {
    const { room } = await makeRoom({ grants: { "user-a": grant("user-a", "Willow") } });
    const c = conn("c4", "user-a");
    const reply = await joinAs(room, c, "Willow");
    assert(reply.type === "world:state", "join failed: " + JSON.stringify(reply));
    assert(reply.state.self.name === "Willow", "state does not carry the account name");
    assert(reply.state.zone === "reach" && reply.state.instance === "meadow-1", "unexpected placement");
  });

  await test("a second wizard cannot take the same name in the same world", async () => {
    const { room } = await makeRoom({ grants: { "user-a": grant("user-a", "Willow"), "user-b": grant("user-b", "Willow") } });
    const a = conn("c5", "user-a");
    await joinAs(room, a, "Willow");
    const b = conn("c6", "user-b");
    await room.message(b, { id: "j", op: "join", zone: "reach", profile: profile("Willow") });
    assert(codeOf(b) === "name_taken", "duplicate name accepted: " + codeOf(b));
  });

  // ---------- 4. validated movement ----------
  await test("movement inputs are validated before they touch state", async () => {
    const { room, time } = await makeRoom({ grants: { "user-a": grant("user-a", "Willow") } });
    const c = conn("m1", "user-a");
    const joined = await joinAs(room, c, "Willow");
    const handle = joined.state.handle || joined.handle;
    const sync = (over) => room.message(c, { id: "s", op: "sync", handle, seq: 1, revision: 1, input: { yaw: 0.4, power: 0.5, dash: false }, private: false, ...over });

    await sync({ input: { yaw: 3.2, power: 0.5, dash: false } });
    assert(codeOf(c) === "input", "out-of-range yaw accepted");
    await sync({ input: { yaw: 0, power: 2, dash: false } });
    assert(codeOf(c) === "input", "out-of-range power accepted");
    await sync({ input: { yaw: 0, power: 0.5 } });
    assert(codeOf(c) === "input", "malformed input accepted");
    await sync({ seq: 0 });
    assert(codeOf(c) === "sequence", "non-increasing sequence accepted");
    await sync({ revision: 0 });
    assert(codeOf(c) === "input", "invalid revision accepted");
    await sync({ private: "yes" });
    assert(codeOf(c) === "input", "non-boolean privacy accepted");

    await sync({});
    assert(last(c).type === "world:state", "a valid sync was rejected: " + JSON.stringify(last(c)));
    assert(last(c).state.seq === 1, "sequence did not advance");
    const session = room.instances.sessions.get(handle);
    assert(Math.abs(session.w.yaw - 0.4) < 1e-9, "yaw was not applied to the simulation");
    time.advance(200);
    await sync({ seq: 2 });
    assert(last(c).state.seq === 2, "the second sync was rejected: " + JSON.stringify(last(c)));
    assert(Math.abs(last(c).state.self.yaw) > 0, "a simulation step did not turn the wizard");
  });

  await test("an input for a former revision cannot move the wizard", async () => {
    const { room } = await makeRoom({ grants: { "user-a": grant("user-a", "Willow") } });
    const c = conn("m2", "user-a");
    const joined = await joinAs(room, c, "Willow");
    const handle = joined.state.handle || joined.handle;
    await room.message(c, { id: "s1", op: "sync", handle, seq: 1, revision: 2, input: { yaw: 0.9, power: 0, dash: false }, private: false });
    assert(codeOf(c) === "input", "a future revision was accepted");
    const session = room.instances.sessions.get(handle);
    assert(session.w.yaw === 0, "a future revision moved the wizard");
    await room.message(c, { id: "s2", op: "sync", handle, seq: 1, revision: 1, input: { yaw: 1, power: 0, dash: false }, private: false });
    assert(last(c).type === "world:state" && session.w.yaw === 1, "current revision did not apply");
  });

  await test("a sync without a seat is refused", async () => {
    const { room } = await makeRoom({ grants: { "user-a": grant("user-a", "Willow") } });
    const c = conn("m3", "user-a");
    await room.message(c, { id: "s", op: "sync", handle: "made-up", seq: 1, revision: 1, input: { yaw: 0, power: 0, dash: false }, private: false });
    assert(codeOf(c) === "expired", "an unknown handle was accepted");
  });

  // ---------- 5. capacity and isolation ----------
  await test("a full shard refuses more wizards and never overfills a copy", async () => {
    const grants = {};
    for (let i = 0; i < 26; i += 1) grants["u" + i] = grant("u" + i, "Wizard" + i);
    const { room } = await makeRoom({ grants });
    const conns = [];
    for (let i = 0; i < 24; i += 1) {
      const c = conn("cap" + i, "u" + i);
      conns.push(c);
      const reply = await joinAs(room, c, "Wizard" + i);
      assert(reply.type === "world:state", "seat " + i + " refused: " + JSON.stringify(reply));
    }
    const overflow = conn("cap24", "u24");
    await room.message(overflow, { id: "j", op: "join", zone: "reach", profile: profile("Wizard24") });
    assert(codeOf(overflow) === "full", "a 25th Reach wizard was admitted: " + codeOf(overflow));
    for (const copy of room.instances.zones.get("reach")) assert(copy.members.size <= copy.capacity, "copy over capacity");
  });

  await test("copies are isolated: only the same copy sees you", async () => {
    const grants = {};
    for (let i = 0; i < 10; i += 1) grants["i" + i] = grant("i" + i, "Iso" + i);
    const { room } = await makeRoom({ grants });
    const conns = [];
    const states = [];
    for (let i = 0; i < 10; i += 1) {
      const c = conn("iso" + i, "i" + i);
      conns.push(c);
      const reply = await joinAs(room, c, "Iso" + i);
      states.push(reply.state);
    }
    const first = states[0];
    const sameCopy = states.filter((s) => s.instance === first.instance);
    const otherCopy = states.find((s) => s.instance !== first.instance);
    assert(sameCopy.length === 8, "expected a full first copy, got " + sameCopy.length);
    assert(otherCopy && otherCopy.instance === "meadow-2", "a ninth wizard was not placed in the second copy");
    assert(first.players.every((p) => p.name !== "Iso8"), "a wizard from another copy is visible");
    assert(otherCopy.players.every((p) => p.name !== "Iso0"), "another copy sees the first copy");
  });

  await test("private mode hides a wizard from the copy", async () => {
    const { room } = await makeRoom({ grants: { "p1": grant("p1", "Hider"), "p2": grant("p2", "Seer") } });
    const a = conn("pr1", "p1");
    const joined = await joinAs(room, a, "Hider");
    const handle = joined.state.handle || joined.handle;
    await room.message(a, { id: "s", op: "sync", handle, seq: 1, revision: 1, input: { yaw: 0, power: 0, dash: false }, private: true });
    const b = conn("pr2", "p2");
    const seen = await joinAs(room, b, "Seer");
    assert(!seen.state.players.some((p) => p.name === "Hider"), "a private wizard is visible");
  });

  // ---------- 6. reconnect ----------
  await test("a dropped connection frees its seat and can rejoin", async () => {
    const { room } = await makeRoom({ grants: { "r1": grant("r1", "Returner") } });
    const c = conn("rc1", "r1");
    const first = await joinAs(room, c, "Returner");
    assert(first.type === "world:state", "initial join failed");
    await room.close(c);
    assert(room.instances.sessions.size === 0, "a closed connection left a session behind");
    const back = conn("rc1", "r1");
    const again = await joinAs(room, back, "Returner");
    assert(again.type === "world:state", "reconnect was refused: " + JSON.stringify(again));
    assert(room.instances.sessions.size === 1, "reconnect duplicated the session");
  });

  await test("a stale seat does not block its owner from rejoining", async () => {
    const { room } = await makeRoom({ grants: { "r2": grant("r2", "Ghost") } });
    const c = conn("rc2", "r2");
    await joinAs(room, c, "Ghost");
    // No close arrived (network drop): the seat is still held by the old session.
    const retry = conn("rc2", "r2");
    const again = await joinAs(room, retry, "Ghost");
    assert(again.type === "world:state", "stale seat blocked rejoin: " + JSON.stringify(again));
    assert(room.instances.sessions.size === 1, "stale seat was not released");
  });

  await test("a hibernation wake re-seats the still-attached connections", async () => {
    const store = storage();
    const grants = { "w1": grant("w1", "Sleeper") };
    const first = await makeRoom({ grants, store });
    const c = conn("wk1", "w1");
    await joinAs(first.room, c, "Sleeper");
    // Wake: fields are gone, storage survives, the socket is still attached.
    const second = await makeRoom({ grants, store });
    const live = conn("wk1", "w1");
    await second.room.start([live]);
    const reply = last(live);
    assert(reply && reply.type === "world:state", "no state after wake");
    assert(reply.state.self.name === "Sleeper", "the wake lost the wizard");
  });

  // ---------- 7. private-party preservation ----------
  await test("the world channel and the party channel cannot cross", () => {
    assert(party.MP_CHANNEL !== bridge.WORLD_CHANNEL, "world and party share a channel");
    assert(party.validateFrameEnvelope(bridge.createWorldRequest("x", { op: "join" }, "t"), "t") === null, "a world request passed party validation");
    assert(bridge.validateWorldRequest(party.createEnvelope("ac:move", { x: 1 }), "t") === null, "a party envelope passed world validation");
  });

  await test("world operations are never forwardable as party events", () => {
    for (const op of bridge.WORLD_OPS) {
      assert(party.isForwardableClientEvent("world:" + op) === false, op + " is forwardable as a party event");
      assert(party.isForwardableClientEvent(op) === false, op + " is forwardable as a party event");
    }
    assert(party.isForwardableClientEvent("ac:emote") === true, "the party's own events stopped working");
  });

  const passed = results.filter((r) => r.pass).length;
  return { passed, failed: results.length - passed, results };
}