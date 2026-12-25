# Shared world — actor bundle (deployed)

This folder is the source of truth. The same five files are deployed at
`base44/actors/ArcaneWorldInstance/` (entry, engine, room core, rules, config), byte for
byte, and the game's world flag is now `/ac-world/v1`. Two portability fixes were needed
for the actor bundler and are carried here too: the rules module no longer has the dead
`require('./avatar.js')` fallback, and the rules are inlined rather than re-exported.

## Files

| File | Role |
| --- | --- |
| `rules.mjs` | The authoritative 644-line world rules (areas, safe walk, spawn, portals, encounters). No shim, no re-export, no import: the bundle carries the rules itself. |
| `engine.mjs` | Authoritative simulation. Validates profiles, positions, sequences and revisions; owns instance allocation. |
| `room-core.mjs` | Platform-free room logic: admission, account grants, per-connection roster, rate limit, reconnect, wake recovery. Delegates every game rule to the engine. |
| `config.mjs` | Validated world config: 60 Hz, 250 ms input horizon, 3 s idle, 12 s grace, 3×8 Reach + 2×8 Market = 40 seats. |
| `entry.ts` | The actor entry, staged and copy-ready: `handleStart` / `handleConnect` / `handleMessage` / `handleClose`, grant lookup from `PlayerProfile` with the service role. |
| `bridge.mjs` | Frame ↔ host envelope (channel `arcanecircle-world`), token and origin checks, request correlation, timeouts. Host-side only: it is **not** copied into the actor folder. |
| `tests/suite.mjs` | 24 assertions over the real rules, engine, room core, bridge and the existing party protocol. |

## Host side (staged, inert)

`src/hooks/useWorldHost.js` is mounted in `src/routes/index.jsx` next to the party bridge
and receives the party bridge's frame token. It builds `createWorldHost` from `bridge.mjs`
and only calls the actor when the game frame sends a `world:request`. Two consequences:

- With the flag off, the frame sends nothing, so no actor connection is made.
- Even with the flag on, a request is accepted only from the game frame, at the app's own
  origin, with the token the party bridge issued. Before the frame is welcomed, no request
  is honoured at all.

If the actor is not deployed, `connect()` throws and the bridge answers 503 `service`, which
the game already renders as "World service unavailable. Continuing solo." The private-party
channel is untouched: the two channels cannot validate each other's envelopes.

## Tests

Run in isolation (no network, no actor, no accounts, no user data): **24 passed, 0 failed.**

- Protocol: channel, version, operation, id and token are enforced; malformed replies rejected.
- Host bridge: forwards with its id, returns the actor's reply, maps `auth_required` → 401,
  ignores foreign frames/origins/tokens, times out unanswered requests.
- Ownership: anonymous refused; account without a profile refused; a client cannot claim
  another account's name, pet or mount; a duplicate name in the shard is refused.
- Movement: out-of-range yaw and power, malformed input, non-increasing sequence, invalid
  revision and non-boolean privacy are refused before state changes; a valid sync applies.
- Capacity and isolation: 24 seats fill three Reach copies, the 25th is refused, no copy
  overfills, and copies cannot see each other; private mode hides a wizard.
- Reconnect: a closed connection frees its seat; a stale seat does not block its owner; a
  hibernation wake re-seats the still-attached connections from storage.
- Party preservation: the world and party channels cannot validate each other's envelopes,
  and no world operation is forwardable as a party event.

## Deploy checklist (requires approval)

1. Create `base44/actors/ArcaneWorldInstance/` and copy **five** files into it:
   `entry.ts`, `engine.mjs`, `room-core.mjs`, `rules.mjs`, `config.mjs`. Do not copy
   `bridge.mjs`, `README.md` or `tests/`. Writing `entry.ts` is the deploy.
2. Confirm the actor connects with the existing `ACTOR_TOKEN_SECRET`. Never rotate it.
3. Flip `<meta name="ac-world" content="/ac-world/v1">` in `public/ArcaneCircle.html`.
4. Publish, then test with two signed-in accounts on two devices.

## Rollback

1. Set the flag back to `off`: the game stops asking for a world room immediately.
2. Delete `base44/actors/ArcaneWorldInstance/`: the instance and its ephemeral roster go.
3. Never delete or rotate `ACTOR_TOKEN_SECRET` as part of a rollback: rotating redeploys the
   actors and drops every live socket, including the private party's.
4. Account profiles live in `PlayerProfile` and are untouched by either step.

## Requirements and limits

- One actor instance per world shard id (`<region>:world`), 40 seats by default; beyond that,
  shard by region or add a second shard id.
- Message volume: ~15 Hz per wizard, so a full 40-seat shard is roughly 600 messages/s in and
  out at peak. No WebSocket message quota or actor cost is documented; the plan's callable
  method limit is 300 calls/min per caller per app times its rate-limit multiplier.
- Storage: only the roster is persisted, on join/leave/zone change, never per movement message.
- No new secrets, integrations or payments are needed for the world itself.

## Still unverified

Real signed-in joins against a deployed actor, browser and mobile rendering, hibernation under
real traffic, and the party/world interaction on a live socket. All of these need step 1 above.
