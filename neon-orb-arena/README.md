# Neon Orb Arena (DOM-only real-time multiplayer)

A 2–4 player real-time multiplayer arena game rendered with **DOM elements only** (no canvas), powered by **Node.js + Express + Socket.IO**.

## Requirements
- Node.js 18+ (recommended)

## Install
```bash
npm install
```

## Run locally
```bash
npm start
```

Open:
- http://localhost:3000 (create a room)
- Or share/join: http://localhost:3000/room/ABCD
 - Try live: https://the-game.up.railway.app

## Controls
- Move: Arrow keys
- Zap: Space (steal points in radius, cooldown)
- Menu: Esc → Pause / Resume / Quit

## Notes
- The server is authoritative for positions, collisions, score, and timer.
- The client renders with `requestAnimationFrame` and CSS transforms (`translate3d`) for smooth 60 FPS motion.
