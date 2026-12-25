import { Actor } from "base44:runtime/actors";
import { createWorldRoom } from "./room-core.mjs";
import { WORLD_CONFIG, regionOf } from "./config.mjs";

// STAGED ACTOR ENTRY — not deployed. The platform deploys an actor the moment a file
// appears at base44/actors/<Name>/entry.ts, and this file is not there: it lives in the
// draft bundle. Deploying is copying this file and its four neighbours into that folder.
//
// One room = one world shard (40 seats: 3 copies of Reach, 2 of Market). The room is
// authoritative: it validates every profile, position and sequence, and never trusts a
// client-computed outcome.

export default class ArcaneWorldInstance extends Actor {
  static locationHint(roomId) {
    return regionOf(roomId);
  }

  world() {
    if (!this.room) {
      this.room = createWorldRoom({
        config: WORLD_CONFIG,
        storage: {
          get: (key) => this.storage.get(key),
          put: (key, value) => this.storage.put(key, value),
        },
        requireAccount: true,
        loadGrant: async (userId) => {
          // The account owns the name and loadout. Read with the room's service role; the
          // client is never asked what it owns.
          const rows = await this.client.asServiceRole.entities.PlayerProfile.filter({ user_id: userId });
          const row = rows[0];
          if (!row) return null;
          const mounts = Array.isArray(row.owned_mounts) ? [...row.owned_mounts] : [];
          const pets = Array.isArray(row.owned_pets) ? [...row.owned_pets] : [];
          if (row.mount_id && !mounts.includes(row.mount_id)) mounts.push(row.mount_id);
          if (row.pet_id && !pets.includes(row.pet_id)) pets.push(row.pet_id);
          return {
            subject: row.user_id,
            name: row.display_name,
            bosses: Array.isArray(row.bosses) ? row.bosses : [],
            mounts,
            pets,
          };
        },
      });
    }
    return this.room;
  }

  async handleStart() {
    // Runs on every wake, including hibernation wakes that keep sockets attached.
    await this.world().start(this.getConnections());
  }

  async handleConnect(conn) {
    await this.world().connect(conn);
  }

  async handleMessage(conn, msg) {
    await this.world().message(conn, msg);
  }

  async handleClose(conn) {
    await this.world().close(conn);
  }
}