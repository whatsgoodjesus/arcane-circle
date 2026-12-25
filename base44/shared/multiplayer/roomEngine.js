/**
 * Backend copy of the authoritative room engine (actor bundle).
 *
 * Backend code may only import its own directory and base44/shared/, so this is the copy
 * the deployed actor runs; it must stay in step with the protocol contract in
 * base44/shared/multiplayer/protocol.js.
 */
import {
  MAX_ROOM_PLAYERS,
  MIN_ROOM_PLAYERS,
  RECONNECT_GRACE_MS,
  IDLE_CLEANUP_MS,
  clampNumber,
  cleanString,
  computeDifficulty,
} from "./protocol.js";

const VALID_ANIMS = new Set(["idle", "walk", "run", "cast", "dodge", "down"]);
const VALID_TARGET_KINDS = new Set(["ground", "enemy", "ally", "self"]);
const ENCOUNTER_TEMPLATES = {
  minions: { baseCount: 3, baseHp: 120, baseXp: 60, baseShards: 12 },
  boss: { baseCount: 1, baseHp: 900, baseXp: 240, baseShards: 50 },
};

const MAX_TRACKED_ENCOUNTERS = 24; // bounded encounter history per room
const HIT_BURST = 12; // hits a player may spend instantly
const HIT_REFILL_PER_SEC = 12; // sustained hit budget per player
const ENCOUNTER_START_MIN_MS = 1200; // one encounter start per player per window

/**
 * Authoritative private-room state engine for the Base44 Actor runtime.
 */
export class ArcaneRoomEngine {
  constructor({ storage, broadcast, getConnections, schedule, cancelSchedule, now = () => Date.now() }) {
    this.storage = storage;
    this.broadcast = broadcast;
    this.getConnections = getConnections;
    this.schedule = schedule;
    this.cancelSchedule = cancelSchedule;
    this.now = now;

    this.players = new Map(); // connId -> player record (never broadcast connId)
    this.encounters = new Map(); // encounterId -> encounter record
    this.nextSeat = 1;
    this.hostSeat = null;
    this.locked = false;
    this.maxPlayers = 4;
    this.passcode = "";
    this.kickedIds = new Set();
    this.bannedIdentities = new Set(); // platform-verified identities removed by the host
    this.pending = new Set(); // connIds still proving the room passcode (never seated)
  }

  async handleStart() {
    const saved = await this.storage.get("room_state");
    if (saved && typeof saved === "object") {
      this.nextSeat = Number(saved.nextSeat) || 1;
      this.hostSeat = saved.hostSeat ?? null;
      this.locked = Boolean(saved.locked);
      this.maxPlayers = clampNumber(saved.maxPlayers, MIN_ROOM_PLAYERS, MAX_ROOM_PLAYERS, 4);
      this.passcode = typeof saved.passcode === "string" ? saved.passcode : "";
      this.kickedIds = new Set(Array.isArray(saved.kickedIds) ? saved.kickedIds : []);
      this.bannedIdentities = new Set(Array.isArray(saved.bannedIdentities) ? saved.bannedIdentities : []);
      this.players = new Map(Array.isArray(saved.players) ? saved.players : []);
      this.encounters = new Map(Array.isArray(saved.encounters) ? saved.encounters : []);
    }
    while (this.encounters.size > MAX_TRACKED_ENCOUNTERS) this.pruneEncounters();

    const liveIds = new Set(this.getConnections().map((c) => c.id));
    const nowMs = this.now();
    for (const [connId, player] of this.players.entries()) {
      if (liveIds.has(connId)) {
        player.connected = true;
        player.disconnectedAt = null;
      } else if (player.disconnectedAt && nowMs - player.disconnectedAt > RECONNECT_GRACE_MS) {
        this.players.delete(connId);
      } else {
        player.connected = false;
        player.disconnectedAt = player.disconnectedAt || nowMs;
      }
    }
    this.ensureHost();
    await this.persistMilestones();
  }

  async handleConnect(conn) {
    if (this.isBanned(conn)) {
      conn.reject(4003, "removed from party");
      return;
    }

    const existing = this.players.get(conn.id);
    if (existing) {
      existing.connected = true;
      existing.disconnectedAt = null;
      await this.cancelSchedule(`grace:${conn.id}`);
      await this.cancelSchedule("idle_cleanup");
      this.ensureHost();
      await this.persistMilestones();

      conn.send({ type: "session", payload: this.buildSessionSnapshot(existing.seat) });
      this.broadcast({
        type: "player_joined",
        payload: {
          player: this.publicPlayer(existing),
          playerCount: this.activePlayerCount(),
          difficulty: computeDifficulty(this.activePlayerCount()),
        },
      });
      return;
    }

    if (this.locked) {
      conn.reject(4002, "room locked");
      this.notifyMembers("join_blocked", "A guest tried to join but the room is locked.", conn.id);
      return;
    }
    if (this.players.size >= this.maxPlayers) {
      conn.reject(4001, "room full");
      this.notifyMembers("join_blocked", "A guest tried to join but the room is full.", conn.id);
      return;
    }

    // A passcode-protected room admits nobody until the passcode is proven: no seat,
    // no difficulty change and no room snapshot are handed out before then.
    if (this.passcode && this.players.size > 0) {
      this.pending.add(conn.id);
      this.notifyMembers("guest_waiting", "A guest is waiting to enter the room passcode.", conn.id);
      conn.send({
        type: "notice",
        payload: { code: "passcode_required", message: "Enter the room passcode to join." },
      });
      return;
    }

    await this.admit(conn);
  }

  async admit(conn) {
    if (this.locked) {
      this.pending.delete(conn.id);
      conn.reject(4002, "room locked");
      return;
    }
    if (this.players.size >= this.maxPlayers) {
      this.pending.delete(conn.id);
      conn.reject(4001, "room full");
      return;
    }

    this.pending.delete(conn.id);
    const seat = this.nextSeat++;
    const player = {
      seat,
      name: `Wizard ${seat}`,
      level: 1,
      cosmeticId: "default",
      zone: "courtyard",
      x: 0,
      y: 0,
      z: 0,
      yaw: 0,
      vx: 0,
      vz: 0,
      anim: "idle",
      hp: 100,
      maxHp: 100,
      downed: false,
      connected: true,
      disconnectedAt: null,
      authedPasscode: true,
      hitTokens: HIT_BURST,
      hitRefillAt: this.now(),
      lastEncounterStartAt: 0,
    };
    this.players.set(conn.id, player);
    if (this.hostSeat === null) this.hostSeat = seat;
    await this.cancelSchedule("idle_cleanup");
    this.rescaleActiveEncounters();
    await this.persistMilestones();

    conn.send({ type: "session", payload: this.buildSessionSnapshot(seat) });
    this.broadcast({
      type: "player_joined",
      payload: {
        player: this.publicPlayer(player),
        playerCount: this.activePlayerCount(),
        difficulty: computeDifficulty(this.activePlayerCount()),
      },
    });
  }

  async handleMessage(conn, msg) {
    if (!msg || typeof msg !== "object" || typeof msg.type !== "string") return;

    const p = msg.payload && typeof msg.payload === "object" ? msg.payload : {};

    // A connection still proving the room passcode holds no seat and gets no room state.
    if (this.pending.has(conn.id) && !this.players.has(conn.id)) {
      if (msg.type !== "auth_passcode") {
        conn.send({
          type: "notice",
          payload: { code: "passcode_required", message: "Enter the room passcode to join." },
        });
        return;
      }
      const attempt = cleanString(p.passcode, 24);
      if (!this.passcode || attempt === this.passcode) {
        await this.admit(conn);
      } else {
        conn.send({ type: "notice", payload: { code: "passcode_required", message: "Invalid room passcode." } });
      }
      return;
    }

    const player = this.players.get(conn.id);
    if (!player) return;

    if (msg.type === "auth_passcode") {
      const attempt = cleanString(p.passcode, 24);
      if (!this.passcode || attempt === this.passcode) {
        player.authedPasscode = true;
        conn.send({ type: "session", payload: this.buildSessionSnapshot(player.seat) });
      } else {
        conn.send({ type: "notice", payload: { code: "passcode_required", message: "Invalid room passcode." } });
      }
      return;
    }

    if (!player.authedPasscode) {
      conn.send({ type: "notice", payload: { code: "passcode_required", message: "Enter the room passcode to join." } });
      return;
    }

    switch (msg.type) {
      // The panel asks for the truth on focus and on a timer, so a broadcast missed
      // while a phone slept cannot leave the party count frozen.
      case "sync": {
        conn.send({ type: "session", payload: this.buildSessionSnapshot(player.seat) });
        break;
      }

      case "profile": {
        player.name = cleanString(p.name, 24, player.name);
        player.level = clampNumber(p.level, 1, 99, player.level);
        player.cosmeticId = cleanString(p.cosmeticId, 32, player.cosmeticId);
        await this.persistMilestones();
        this.broadcast({
          type: "player_joined",
          payload: {
            player: this.publicPlayer(player),
            playerCount: this.activePlayerCount(),
            difficulty: computeDifficulty(this.activePlayerCount()),
          },
        });
        break;
      }

      case "move": {
        player.zone = cleanString(p.zone, 32, player.zone);
        player.x = clampNumber(p.x, -2000, 2000, player.x);
        player.y = clampNumber(p.y, -500, 500, player.y);
        player.z = clampNumber(p.z, -2000, 2000, player.z);
        player.yaw = clampNumber(p.yaw, -Math.PI * 4, Math.PI * 4, player.yaw);
        player.vx = clampNumber(p.vx, -100, 100, 0);
        player.vz = clampNumber(p.vz, -100, 100, 0);
        player.anim = VALID_ANIMS.has(p.anim) ? p.anim : "idle";
        if (p.hp !== undefined) player.hp = clampNumber(p.hp, 0, player.maxHp, player.hp);
        if (p.maxHp !== undefined) player.maxHp = clampNumber(p.maxHp, 1, 9999, player.maxHp);
        this.broadcastSnapshot();
        break;
      }

      case "player_state": {
        player.maxHp = clampNumber(p.maxHp, 1, 9999, player.maxHp);
        player.hp = clampNumber(p.hp, 0, player.maxHp, player.hp);
        player.downed = Boolean(p.downed);
        this.broadcastSnapshot();
        break;
      }

      case "cast": {
        const spellId = cleanString(p.spellId, 32);
        if (!spellId) return;
        this.broadcast({
          type: "cast",
          payload: {
            seat: player.seat,
            castId: cleanString(p.castId, 48, `${player.seat}-${this.now()}`),
            spellId,
            targetKind: VALID_TARGET_KINDS.has(p.targetKind) ? p.targetKind : "ground",
            targetId: p.targetId ? cleanString(p.targetId, 64) : undefined,
            x: clampNumber(p.x, -2000, 2000, player.x),
            y: clampNumber(p.y, -500, 500, player.y),
            z: clampNumber(p.z, -2000, 2000, player.z),
            dirX: clampNumber(p.dirX, -1, 1, 0),
            dirZ: clampNumber(p.dirZ, -1, 1, 1),
            serverTime: this.now(),
          },
        });
        break;
      }

      case "emote": {
        const emoteId = cleanString(p.emoteId, 24);
        if (!emoteId) return;
        this.broadcast({ type: "emote", payload: { seat: player.seat, emoteId } });
        break;
      }

      case "encounter_start": {
        if (this.now() - (Number(player.lastEncounterStartAt) || 0) < ENCOUNTER_START_MIN_MS) return;
        player.lastEncounterStartAt = this.now();
        const encounter = this.startEncounter(p, player.seat);
        await this.persistMilestones();
        this.broadcast({
          type: "encounter_state",
          payload: { encounter: this.publicEncounter(encounter), reason: "started" },
        });
        break;
      }

      case "encounter_hit": {
        if (!this.spendHitToken(player)) return;
        const result = this.applyEncounterHit(p);
        if (!result) return;
        await this.persistMilestones();
        this.broadcast({
          type: "encounter_state",
          payload: result,
        });
        break;
      }

      case "host_config": {
        if (player.seat !== this.hostSeat) {
          conn.send({ type: "notice", payload: { code: "host_only", message: "Only the party host can change room settings." } });
          return;
        }
        if (typeof p.locked === "boolean") this.locked = p.locked;
        if (p.maxPlayers !== undefined) {
          this.maxPlayers = clampNumber(p.maxPlayers, Math.max(MIN_ROOM_PLAYERS, this.players.size), MAX_ROOM_PLAYERS, this.maxPlayers);
        }
        if (typeof p.passcode === "string") {
          this.passcode = cleanString(p.passcode, 24);
        }
        await this.persistMilestones();
        const notes = [];
        if (typeof p.locked === "boolean") {
          notes.push(this.locked ? "Room locked by host." : "Room unlocked by host.");
        }
        if (typeof p.passcode === "string") {
          notes.push(this.passcode ? "Passcode set. New guests must enter it." : "Passcode cleared.");
        }
        if (!notes.length) notes.push(this.locked ? "Room locked by host." : "Room unlocked by host.");
        this.broadcast({
          type: "notice",
          payload: {
            code: this.locked ? "locked" : "unlocked",
            message: notes.join(" "),
          },
        });
        this.broadcastSessionAll();
        break;
      }

      case "host_kick": {
        if (player.seat !== this.hostSeat) return;
        const targetSeat = Number(p.seat);
        if (!Number.isInteger(targetSeat) || targetSeat === player.seat) return;
        let targetConnId = null;
        for (const [cid, pl] of this.players.entries()) {
          if (pl.seat === targetSeat) {
            targetConnId = cid;
            break;
          }
        }
        if (!targetConnId) return;
        const liveConn = this.getConnections().find((c) => c.id === targetConnId);
        this.kickedIds.add(targetConnId);
        // conn.id is client-held, so also ban the platform-verified identity when there is
        // one; otherwise a kicked visitor just clears storage and returns with a new id.
        const bannedKey = liveConn ? this.identityKey(liveConn) : null;
        if (bannedKey) this.bannedIdentities.add(bannedKey);
        this.players.delete(targetConnId);
        if (liveConn) {
          liveConn.send({ type: "notice", payload: { code: "kicked", message: "Removed by party host." } });
          liveConn.close?.(4003, "removed by host");
        }
        this.rescaleActiveEncounters();
        await this.persistMilestones();
        this.broadcast({
          type: "player_left",
          payload: {
            seat: targetSeat,
            hostSeat: this.hostSeat,
            playerCount: this.activePlayerCount(),
            difficulty: computeDifficulty(this.activePlayerCount()),
          },
        });
        break;
      }

      case "host_transfer": {
        if (player.seat !== this.hostSeat) return;
        const nextHostSeat = Number(p.seat);
        const exists = [...this.players.values()].some((pl) => pl.seat === nextHostSeat && pl.connected);
        if (!exists) return;
        this.hostSeat = nextHostSeat;
        await this.persistMilestones();
        this.broadcast({
          type: "notice",
          payload: { code: "host_changed", message: `Seat ${nextHostSeat} is now the party host.` },
        });
        this.broadcastSessionAll();
        break;
      }
    }
  }

  async handleClose(conn) {
    this.pending.delete(conn.id);
    const player = this.players.get(conn.id);
    if (!player) return;
    player.connected = false;
    player.disconnectedAt = this.now();
    await this.schedule(`grace:${conn.id}`, this.now() + RECONNECT_GRACE_MS);

    const anyConnected = [...this.players.values()].some((p) => p.connected);
    if (!anyConnected) {
      await this.schedule("idle_cleanup", this.now() + IDLE_CLEANUP_MS);
    }
    await this.persistMilestones();
  }

  async handleWake(key) {
    if (key.startsWith("grace:")) {
      const connId = key.slice("grace:".length);
      const player = this.players.get(connId);
      if (player && !player.connected) {
        const seat = player.seat;
        this.players.delete(connId);
        this.ensureHost();
        this.rescaleActiveEncounters();
        await this.persistMilestones();
        this.broadcast({
          type: "player_left",
          payload: {
            seat,
            hostSeat: this.hostSeat,
            playerCount: this.activePlayerCount(),
            difficulty: computeDifficulty(this.activePlayerCount()),
          },
        });
      }
      return;
    }

    if (key === "idle_cleanup") {
      const anyConnected = [...this.players.values()].some((p) => p.connected);
      if (!anyConnected) {
        this.players.clear();
        this.encounters.clear();
        this.hostSeat = null;
        this.locked = false;
        await this.persistMilestones();
      }
    }
  }

  // conn.identity is platform-verified ({ type: 'authenticated', userId } or
  // { type: 'anonymous', anonymousId }); conn.id is client-held and spoofable.
  identityKey(conn) {
    const identity = conn?.identity;
    if (!identity || typeof identity !== "object") return null;
    if (identity.type === "authenticated" && identity.userId) return `user:${identity.userId}`;
    if (identity.type === "anonymous" && identity.anonymousId) return `anon:${identity.anonymousId}`;
    return null;
  }

  isBanned(conn) {
    if (this.kickedIds.has(conn.id)) return true;
    const key = this.identityKey(conn);
    return Boolean(key && this.bannedIdentities.has(key));
  }

  startEncounter(p, startedBySeat) {
    const kind = p.kind === "boss" ? "boss" : "minions";
    const key = cleanString(p.encounterKey, 48, `${kind}-default`);
    const zone = cleanString(p.zone, 32, "courtyard");
    const difficulty = computeDifficulty(this.activePlayerCount());
    const tpl = ENCOUNTER_TEMPLATES[kind];
    const enemyCount = kind === "boss" ? 1 : Math.max(1, Math.round(tpl.baseCount * difficulty.spawnMultiplier));
    const maxHp = Math.round(tpl.baseHp * difficulty.hpMultiplier);
    const id = `${key}:${this.now()}`;

    const enemies = Array.from({ length: enemyCount }, (_, i) => ({
      enemyId: `${id}:e${i + 1}`,
      role: kind === "boss" ? "boss" : "minion",
      hp: maxHp,
      maxHp,
      baseHp: tpl.baseHp,
      alive: true,
    }));

    const encounter = {
      encounterId: id,
      encounterKey: key,
      kind,
      zone,
      x: clampNumber(p.x, -2000, 2000, 0),
      y: clampNumber(p.y, -500, 500, 0),
      z: clampNumber(p.z, -2000, 2000, 0),
      startedBySeat,
      status: "active",
      difficulty,
      enemies,
      startedAt: this.now(),
    };
    this.pruneEncounters();
    this.encounters.set(id, encounter);
    return encounter;
  }

  // Encounter history is bounded: drop a finished encounter first, and only fall back
  // to the oldest active one when the room is genuinely full of live encounters.
  pruneEncounters() {
    if (this.encounters.size < MAX_TRACKED_ENCOUNTERS) return;
    for (const [id, encounter] of this.encounters) {
      if (encounter.status !== "active") {
        this.encounters.delete(id);
        return;
      }
    }
    const oldest = this.encounters.keys().next().value;
    if (oldest !== undefined) this.encounters.delete(oldest);
  }

  // Token bucket: a burst of HIT_BURST, refilled at HIT_REFILL_PER_SEC. Excess hits are
  // dropped silently, so a client cannot burn a shared boss faster than the budget allows.
  spendHitToken(player) {
    const now = this.now();
    const tokens = Number.isFinite(player.hitTokens) ? player.hitTokens : HIT_BURST;
    const refillAt = Number.isFinite(player.hitRefillAt) ? player.hitRefillAt : now;
    const available = Math.min(HIT_BURST, tokens + Math.max(0, now - refillAt) / 1000 * HIT_REFILL_PER_SEC);
    player.hitRefillAt = now;
    if (available < 1) {
      player.hitTokens = available;
      return false;
    }
    player.hitTokens = available - 1;
    return true;
  }

  applyEncounterHit(p) {
    const encounter = this.encounters.get(cleanString(p.encounterId, 96));
    if (!encounter || encounter.status !== "active") return null;
    const enemy = encounter.enemies.find((e) => e.enemyId === cleanString(p.enemyId, 110));
    if (!enemy || !enemy.alive) return null;

    const baseDamage = clampNumber(p.baseDamage, 1, 250, 10);
    const critMult = p.crit ? 1.5 : 1;
    const applied = Math.round(baseDamage * critMult);
    enemy.hp = Math.max(0, enemy.hp - applied);
    if (enemy.hp === 0) enemy.alive = false;

    const allDefeated = encounter.enemies.every((e) => !e.alive);
    if (allDefeated) {
      encounter.status = "defeated";
      const tpl = ENCOUNTER_TEMPLATES[encounter.kind] || ENCOUNTER_TEMPLATES.minions;
      return {
        encounter: this.publicEncounter(encounter),
        reason: "defeated",
        rewards: {
          xp: Math.round(tpl.baseXp * encounter.difficulty.damageMultiplier),
          shards: Math.round(tpl.baseShards * encounter.difficulty.damageMultiplier),
        },
      };
    }

    return {
      encounter: this.publicEncounter(encounter),
      reason: "updated",
    };
  }

  rescaleActiveEncounters() {
    const difficulty = computeDifficulty(this.activePlayerCount());
    for (const encounter of this.encounters.values()) {
      if (encounter.status !== "active") continue;
      encounter.difficulty = difficulty;
      for (const enemy of encounter.enemies) {
        if (!enemy.alive) continue;
        const pct = enemy.maxHp > 0 ? enemy.hp / enemy.maxHp : 1;
        enemy.maxHp = Math.round(enemy.baseHp * difficulty.hpMultiplier);
        enemy.hp = Math.max(1, Math.round(enemy.maxHp * pct));
      }
      this.broadcast({
        type: "encounter_state",
        payload: { encounter: this.publicEncounter(encounter), reason: "scaled" },
      });
    }
  }

  ensureHost() {
    const liveSeats = [...this.players.values()].filter((p) => p.connected).map((p) => p.seat);
    if (liveSeats.length === 0) {
      const anySeats = [...this.players.values()].map((p) => p.seat);
      this.hostSeat = anySeats.length ? Math.min(...anySeats) : null;
      return;
    }
    if (!liveSeats.includes(this.hostSeat)) {
      this.hostSeat = Math.min(...liveSeats);
    }
  }

  activePlayerCount() {
    return Math.max(1, this.players.size);
  }

  publicPlayer(p) {
    return {
      seat: p.seat,
      name: p.name,
      level: p.level,
      cosmeticId: p.cosmeticId,
      zone: p.zone,
      x: p.x,
      y: p.y,
      z: p.z,
      yaw: p.yaw,
      vx: p.vx,
      vz: p.vz,
      anim: p.anim,
      hp: p.hp,
      maxHp: p.maxHp,
      downed: p.downed,
      connected: p.connected,
    };
  }

  publicEncounter(e) {
    return {
      encounterId: e.encounterId,
      encounterKey: e.encounterKey,
      kind: e.kind,
      zone: e.zone,
      x: e.x,
      y: e.y,
      z: e.z,
      status: e.status,
      difficulty: e.difficulty,
      enemies: e.enemies.map(({ enemyId, role, hp, maxHp, alive }) => ({ enemyId, role, hp, maxHp, alive })),
    };
  }

  buildSessionSnapshot(seat) {
    const count = this.activePlayerCount();
    return {
      seat,
      hostSeat: this.hostSeat,
      locked: this.locked,
      maxPlayers: this.maxPlayers,
      playerCount: count,
      difficulty: computeDifficulty(count),
      players: [...this.players.values()].map((p) => this.publicPlayer(p)),
      encounters: [...this.encounters.values()].map((e) => this.publicEncounter(e)),
    };
  }

  broadcastSnapshot() {
    this.broadcast({
      type: "players_snapshot",
      payload: {
        serverTime: this.now(),
        players: [...this.players.values()].map((p) => ({
          seat: p.seat,
          zone: p.zone,
          x: p.x,
          y: p.y,
          z: p.z,
          yaw: p.yaw,
          vx: p.vx,
          vz: p.vz,
          anim: p.anim,
          hp: p.hp,
          maxHp: p.maxHp,
          downed: p.downed,
        })),
      },
    });
  }

  // A guest who cannot be seated used to fail silently, leaving the host with a party
  // count that never moved. Tell the members already in the room that someone tried.
  notifyMembers(code, message, exceptConnId) {
    for (const c of this.getConnections()) {
      if (c.id === exceptConnId) continue;
      c.send({ type: "notice", payload: { code, message } });
    }
  }

  broadcastSessionAll() {
    for (const conn of this.getConnections()) {
      const player = this.players.get(conn.id);
      if (player) {
        conn.send({ type: "session", payload: this.buildSessionSnapshot(player.seat) });
      }
    }
  }

  persistMilestones() {
    return this.storage.put("room_state", {
      nextSeat: this.nextSeat,
      hostSeat: this.hostSeat,
      locked: this.locked,
      maxPlayers: this.maxPlayers,
      passcode: this.passcode,
      kickedIds: [...this.kickedIds],
      bannedIdentities: [...this.bannedIdentities],
      players: [...this.players.entries()],
      encounters: [...this.encounters.entries()],
    });
  }
}