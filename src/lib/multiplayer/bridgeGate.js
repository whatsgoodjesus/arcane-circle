import { validateFrameEnvelope } from "./protocol.js";

// Only these game inputs may cross from the frame into the room. Host actions are
// never accepted from the frame: they come from the Party panel and the room's own
// seat check, so a compromised frame cannot kick, lock or transfer on the host's behalf.
export const FORWARDABLE_CLIENT_EVENTS = new Set([
  "profile",
  "auth_passcode",
  "cast",
  "encounter_start",
  "encounter_hit",
  "player_state",
  "emote",
]);

export function isForwardableClientEvent(type) {
  if (typeof type !== "string") return false;
  return FORWARDABLE_CLIENT_EVENTS.has(type.replace(/^ac:/, ""));
}

// The inline frame is a srcDoc document, so it inherits this page's origin (or its
// opaque origin, reported as "null" on both sides). Any other origin means the frame
// navigated somewhere else, and that document must never receive the bridge token.
export function isFrameOriginTrusted(event, appOrigin) {
  return Boolean(event) && typeof appOrigin === "string" && event.origin === appOrigin;
}

// Same-origin documents expose their location; a cross-origin navigation throws here.
export function isFrameSameDocument(frameWindow) {
  if (!frameWindow) return false;
  try {
    return Boolean(frameWindow.location.href);
  } catch {
    return false;
  }
}

// One place that decides whether a window message may act as the game frame.
export function readFrameMessage(event, { frameWindow, appOrigin, expectedToken } = {}) {
  if (!frameWindow || event.source !== frameWindow) return null;
  if (!isFrameOriginTrusted(event, appOrigin)) return null;
  if (!isFrameSameDocument(frameWindow)) return null;
  return validateFrameEnvelope(event.data, expectedToken);
}