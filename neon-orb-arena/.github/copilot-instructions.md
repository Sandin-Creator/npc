<!-- Copilot / agent instructions for Neon Orb Arena -->
# Copilot Instructions — Neon Orb Arena

This file contains concise, actionable guidance for AI coding agents working on this repository.

1. Big picture
- Server-authoritative real-time arena game using Node/Express + Socket.IO. See [server/index.js](server/index.js) and [client/index.html](client/index.html).
- The server keeps authoritative game state (rooms, players, orbs) and runs a fixed tick loop in [server/game/loop.js](server/game/loop.js). Clients render interpolated snapshots and send input only.

2. Where to change gameplay
- Gameplay constants live in [server/game/constants.js](server/game/constants.js) (e.g., `TICK_HZ`, `PLAYER_SPEED`, abilities). Change here to affect server logic.
- Orb & player spawn logic and deterministic RNG: [server/game/rooms.js](server/game/rooms.js) (room seed + `rng`). Use `room.rng()` for reproducible placement.

3. Network & dataflow patterns
- Client -> Server events: `room:create`, `room:join`, `game:start`, `input`, `menu:pause`, `menu:resume`, `menu:quit`, `chat:message`. See client code in [client/net.js](client/net.js).
- Server -> Client snapshots: server emits `game:state` (snapshot built in [server/game/serialize.js](server/game/serialize.js)) and `room:state` for lobby metadata. Snapshots contain:
  - `tServer`, `phase`, `timeLeftMs`, `hostId`, `roomCode`
  - `players`: mapping id -> {x,y,score,name,abilityCdMs,char,avatar,stunnedMs}
  - `orbs`: array of {id,x,y}
  - `events`: transient events produced during a tick (pickup, ability, gameover, etc.)

4. Important implementation patterns
- Server is authoritative: all physics, collisions, scoring and abilities are resolved server-side in `tickRoom()` ([server/game/loop.js](server/game/loop.js)).
- Abilities are edge-triggered: clients send `ability` once; server sets `abilityRequested` and clears it on processing. Look at client `input.js` and server loop ability handling.
- Input rate: client sends directional input at 30Hz (`input.js` setInterval). The server tick runs at `TICK_HZ` (default 30) in `server/index.js` setInterval.
- Interpolation: client keeps two snapshots (`snapA`, `snapB`) and interpolates in [client/render.js](client/render.js). When changing snapshot format, update the renderer accordingly.

5. Dev / run / debug
- Requirements: Node.js 18+ (see README). Run locally:

  npm install
  npm start

- Server listens on `PORT` or 3000 by default (see [server/index.js](server/index.js)).
- Static client is served from `client/` via Express static middleware.

6. Project-specific conventions & gotchas
- Avatar images: placed in `client/assets/img`. Server preloads images and exposes `/img-assign` and `/img-list` endpoints ([server/index.js](server/index.js)). When adding avatars, name files with character name (e.g., `trump-1.png`) to prefer assignment.
- Room codes are 4-character uppercase by default (see `makeCode()` in [server/game/rooms.js](server/game/rooms.js)).
- Host handling: `hostId` is assigned to the first connected player and reassigned if host leaves.
- Event naming: server uses `kind` strings in `room.events` for transient events; client audio/FX hooks expect a handful of kinds (see [client/net.js](client/net.js) and [client/render.js](client/render.js)). When adding new event kinds, update both server emission and client handling.

7. Examples (quick copy-paste guidance)
- To broadcast room public state after a change: call `io.to(room.code).emit('room:state', roomPublicState(room))` (see `emitRoomState` in [server/index.js](server/index.js)).
- To add a new game event from server tick: push to `room.events` (objects are included in snapshots), e.g. `room.events.push({ kind: 'myEvent', foo: 'bar' })`.
- To change tick frequency safely: update `TICK_HZ` in `server/game/constants.js` and ensure client input interval and interpolation windows remain compatible (`client/input.js` uses 30Hz by default).

8. Editing and testing scope
- Small UI/UX tweaks: edit files in `client/` and refresh browser.
- Gameplay or server changes: modify `server/game/*` and restart server; tests are manual via connecting multiple clients.

If any section is unclear or you'd like more examples (payload shapes, exact code snippets for common edits), tell me which area to expand. I'll iterate.
