import { Actor } from "base44:runtime/actors";
import { ArcaneRoomEngine } from "../../shared/multiplayer/roomEngine.js";
import { MAX_ROOM_PLAYERS, MIN_ROOM_PLAYERS, parseLocationHint } from "../../shared/multiplayer/protocol.js";

/**
 * Private-room backend for ArcaneCircle. The room id is the only admission control, so it
 * is minted client-side with crypto.randomUUID() and shared only as an invite link.
 * All game state lives in the shared room engine; this class forwards the platform
 * lifecycle to it.
 */
export default class ArcaneWorld extends Actor {
  // Pure function of the room id; used only when the room is first created.
  static locationHint(roomId) {
    return parseLocationHint(roomId);
  }

  static limits = { minPlayers: MIN_ROOM_PLAYERS, maxPlayers: MAX_ROOM_PLAYERS };

  engine = null;

  // Rebuilt lazily on every wake; the engine rehydrates its own state from this.storage
  // inside handleStart(), so an instance field reset is safe.
  roomEngine() {
    if (!this.engine) {
      this.engine = new ArcaneRoomEngine({
        storage: this.storage,
        broadcast: (message) => this.broadcast(message),
        getConnections: () => this.getConnections(),
        schedule: (key, at) => this.schedule(key, at),
        cancelSchedule: (key) => this.cancelSchedule(key),
        now: () => Date.now(),
      });
    }
    return this.engine;
  }

  // Runs on every wake (deploy restart, hibernation, idle eviction): rehydrate, then
  // reconcile seats against still-attached sockets, because a hibernation wake keeps
  // sockets attached without re-running handleConnect.
  async handleStart() {
    await this.roomEngine().handleStart();
  }

  async handleConnect(conn) {
    await this.roomEngine().handleConnect(conn);
  }

  async handleMessage(conn, message) {
    await this.roomEngine().handleMessage(conn, message);
  }

  async handleClose(conn) {
    await this.roomEngine().handleClose(conn);
  }

  async handleWake(key) {
    await this.roomEngine().handleWake(key);
  }
}