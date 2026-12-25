// World shard configuration. Values are the validated ones from the shared-world design
// (server/areas.json): 60 Hz simulation, 250 ms input horizon, 3 s idle, 12 s grace.
// Capacity is per copy: 3 copies of Reach and 2 of Market = 40 seats in one room.
export const WORLD_CONFIG = {
  stepHz: 60,
  inputMs: 250,
  idleMs: 3000,
  graceMs: 12000,
  areas: [
    { id: "meadow", zones: ["reach"], capacity: 8, copies: 3 },
    { id: "harbor", zones: ["market"], capacity: 8, copies: 2 },
  ],
};

export const WORLD_REGIONS = ["wnam", "enam", "sam", "weur", "eeur", "apac", "oc", "afr", "me"];

// One room per world shard. The region prefix places it; the id after it is fixed so a
// shard keeps its players together. Scale by adding a region or a second shard id.
export function worldRoomId(region = "wnam") {
  const safe = WORLD_REGIONS.includes(region) ? region : "wnam";
  return `${safe}:world`;
}

export function regionOf(roomId) {
  const prefix = typeof roomId === "string" ? roomId.split(":")[0] : "";
  return WORLD_REGIONS.includes(prefix) ? prefix : "wnam";
}

export const WORLD_SEATS = WORLD_CONFIG.areas.reduce((n, area) => n + area.capacity * area.copies, 0);