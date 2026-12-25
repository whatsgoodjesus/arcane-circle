/**
 * Backend copy of the multiplayer wire contract (actor bundle).
 *
 * Backend code may only import its own directory and base44/shared/, so the actor's
 * engine cannot read src/lib/multiplayer/protocol.js. This file and that one must stay
 * byte-compatible: room ids, limits, timings and the difficulty curve are the contract
 * both sides agree on.
 */
export const MP_CHANNEL = "arcanecircle-mp";
export const MP_VERSION = 1;
export const ACTOR_NAME = "ArcaneWorld";
export const MAX_ROOM_PLAYERS = 8;
export const MIN_ROOM_PLAYERS = 2;
export const MOVE_THROTTLE_MS = 50; // 20 Hz max outbound movement
export const RECONNECT_GRACE_MS = 20_000;
export const IDLE_CLEANUP_MS = 120_000;

export const VALID_REGIONS = ["wnam", "enam", "sam", "weur", "eeur", "apac", "oc", "afr", "me"];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
// A party code is five digits, typed by hand or opened from a link. Short codes are
// guessable, so a host who wants a closed room sets the room passcode.
const ROOM_ID_RE = /^\d{5}$/;

export const CLIENT_EVENTS = {
  HELLO: "ac:hello",
  AUTH_PASSCODE: "ac:auth_passcode",
  PROFILE: "ac:profile",
  MOVE: "ac:move",
  CAST: "ac:cast",
  ENCOUNTER_START: "ac:encounter_start",
  ENCOUNTER_HIT: "ac:encounter_hit",
  PLAYER_STATE: "ac:player_state",
  EMOTE: "ac:emote",
};

export const HOST_EVENTS = {
  WELCOME: "host:welcome",
  SESSION: "host:session",
  PLAYER_JOINED: "host:player_joined",
  PLAYER_LEFT: "host:player_left",
  PLAYERS_SNAPSHOT: "host:players_snapshot",
  CAST: "host:cast",
  ENCOUNTER_STATE: "host:encounter_state",
  EMOTE: "host:emote",
  NOTICE: "host:notice",
};

export function createPrivateRoomId() {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return String(buf[0] % 100000).padStart(5, "0");
}

export function isValidRoomId(value) {
  return typeof value === "string" && ROOM_ID_RE.test(value.trim());
}

export function extractRoomId(input) {
  if (typeof input !== "string") return null;
  const trimmed = input.trim();
  if (isValidRoomId(trimmed)) return trimmed;
  try {
    const parsed = new URL(trimmed);
    const param = parsed.searchParams.get("room");
    if (param && isValidRoomId(param)) return param.trim();
  } catch {
    // Not a URL; ignore
  }
  const match = trimmed.match(/room=([^&\s]+)/i);
  if (match && isValidRoomId(decodeURIComponent(match[1]))) {
    return decodeURIComponent(match[1]).trim();
  }
  return null;
}

export function parseLocationHint(roomId) {
  if (typeof roomId !== "string") return "wnam";
  const prefix = roomId.split(":")[0];
  return VALID_REGIONS.includes(prefix) ? prefix : "wnam";
}

export function isValidUuid(value) {
  return typeof value === "string" && UUID_RE.test(value);
}

export function computeDifficulty(playerCount) {
  const count = Math.max(1, Math.min(MAX_ROOM_PLAYERS, Math.floor(Number(playerCount) || 1)));
  return {
    playerCount: count,
    hpMultiplier: Number((1 + (count - 1) * 0.65).toFixed(2)),
    damageMultiplier: Number((1 + (count - 1) * 0.2).toFixed(2)),
    spawnMultiplier: Number((1 + (count - 1) * 0.35).toFixed(2)),
  };
}

export function clampNumber(value, min, max, fallback = 0) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function cleanString(value, maxLen = 32, fallback = "") {
  if (typeof value !== "string") return fallback;
  return value.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, maxLen) || fallback;
}

export function createEnvelope(type, payload = {}, bridgeToken = null) {
  const msg = {
    channel: MP_CHANNEL,
    version: MP_VERSION,
    type,
    payload,
  };
  if (bridgeToken) msg.bridgeToken = bridgeToken;
  return msg;
}

export function validateFrameEnvelope(raw, expectedToken) {
  if (!raw || typeof raw !== "object") return null;
  if (raw.channel !== MP_CHANNEL || raw.version !== MP_VERSION) return null;
  if (typeof raw.type !== "string" || raw.type.startsWith("__")) return null;
  if (raw.type !== CLIENT_EVENTS.HELLO) {
    if (!expectedToken || raw.bridgeToken !== expectedToken) return null;
  }
  const payload = raw.payload && typeof raw.payload === "object" ? raw.payload : {};
  return { type: raw.type, payload };
}