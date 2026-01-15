'use strict';

const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');

const C = require('./game/constants');
const { createRoom, addPlayer, removePlayer, roomPublicState } = require('./game/rooms');
const { tickRoom } = require('./game/loop');
const { gameSnapshot } = require('./game/serialize');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

// Preload avatar images and split them by character assignment (round-robin)
const fs = require('fs');
const imgDir = path.join(__dirname, '..', 'client', 'assets', 'img');
let AvatarFiles = [];
try {
  AvatarFiles = fs.readdirSync(imgDir).filter(f => /\.(png|jpe?g|webp|gif)$/i.test(f));
} catch (e) {
  AvatarFiles = [];
}
const AvatarByChar = { trump: [], putin: [], musk: [], kim: [] };
// Prefer files that contain character name in filename; otherwise distribute round-robin
for (let i = 0; i < AvatarFiles.length; i++) {
  const f = AvatarFiles[i];
  const lower = f.toLowerCase();
  if (lower.includes('putin')) {
    AvatarByChar.putin.push(f);
    continue;
  }
  if (lower.includes('trump')) {
    AvatarByChar.trump.push(f);
    continue;
  }
  if (lower.includes('musk') || lower.includes('elon') || lower.includes('muskie')) {
    AvatarByChar.musk.push(f);
    continue;
  }
  if (lower.includes('kim')) {
    AvatarByChar.kim.push(f);
    continue;
  }
  // fallback: round-robin distribution
  const key = ['trump', 'putin', 'musk', 'kim'][i % 4];
  AvatarByChar[key].push(f);
}

function chooseAvatarFor(char, seed) {
  const list = AvatarByChar[char] || [];
  if (list.length === 0) return null;
  // deterministic pick based on seed string
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return list[h % list.length];
}

// Endpoint: return one representative image per character (for join UI)
app.get('/img-assign', (req, res) => {
  const pickFirst = (arr) => (arr && arr.length) ? arr[0] : null;
  res.json({
    trump: pickFirst(AvatarByChar.trump),
    putin: pickFirst(AvatarByChar.putin),
    musk: pickFirst(AvatarByChar.musk),
    kim: pickFirst(AvatarByChar.kim),
  });
});

const rooms = new Map();               // code -> room
const socketToRoom = new Map();        // socketId -> roomCode

// Serve client
const clientDir = path.join(__dirname, '..', 'client');
app.use(express.static(clientDir));

// Support /room/ABCD deep link
app.get('/room/:code', (req, res) => {
  res.sendFile(path.join(clientDir, 'index.html'));
});

// Return list of avatar images from client assets folder
app.get('/img-list', (req, res) => {
  const imgDirLocal = path.join(clientDir, 'assets', 'img');
  fs.readdir(imgDirLocal, (err, files) => {
    if (err) return res.json([]);
    const imgs = files.filter(f => /\.(png|jpe?g|webp|gif)$/i.test(f));
    res.json(imgs);
  });
});

function emitRoomState(room) {
  io.to(room.code).emit('room:state', roomPublicState(room));
}

function announce(room, message) {
  io.to(room.code).emit('game:event', { kind: 'announce', message, tServer: Date.now() });
}

function getRoomOf(socket) {
  const code = socketToRoom.get(socket.id);
  if (!code) return null;
  return rooms.get(code) || null;
}

function ensureRoom(code) {
  return rooms.get(code) || null;
}

function cleanupRoomIfEmpty(room) {
  if (room.players.size === 0) {
    rooms.delete(room.code);
  }
}

io.on('connection', (socket) => {
  socket.on('room:create', ({ name, duration, char, avatar, singlePlayer, botConfig }, cb) => {
    try {
      const room = createRoom(rooms);

      let mins = parseInt(duration, 10);
      if (![2, 5, 15].includes(mins)) mins = 2;
      room.initialDurationMins = mins;
      room.timeLeftMs = mins * 60 * 1000;

      // Single Player configuration
      if (singlePlayer) {
        room.singlePlayer = true;
      }

      // compute avatar server-side based on chosen character
      const chosenChar = String(char || '').toLowerCase() || null;
      const avatarFile = chosenChar ? chooseAvatarFor(chosenChar, socket.id || String(name || '')) : null;
      const res = addPlayer(room, socket.id, String(name || ''), chosenChar, avatarFile);
      if (!res.ok) return cb?.({ ok: false, error: res.reason });

      // Add Bots if Single Player
      if (singlePlayer && botConfig) {
        let botsToSpawn = [];

        if (botConfig.mode === 'custom' && Array.isArray(botConfig.bots)) {
          botsToSpawn = botConfig.bots.map(b => ({
            name: b.name || 'Bot',
            char: b.char || 'random',
            difficulty: b.difficulty || 'medium'
          }));
        } else {
          // Simple/Legacy mode
          const count = Math.min(3, Math.max(1, parseInt(botConfig.count || 1, 10)));
          const difficulty = botConfig.difficulty || 'medium';
          for (let i = 0; i < count; i++) {
            botsToSpawn.push({ name: `Bot ${i + 1}`, char: 'random', difficulty });
          }
        }

        const chars = ['trump', 'putin', 'musk', 'kim'];

        botsToSpawn.forEach((b, i) => {
          let botChar = b.char;
          if (!botChar || botChar === 'random') {
            botChar = chars[Math.floor(Math.random() * chars.length)];
          }
          // Unique seed for avatar
          const botAvatar = chooseAvatarFor(botChar, b.name + Date.now() + i);
          addPlayer(room, `bot-${room.code}-${i}`, b.name, botChar, botAvatar, true, b.difficulty);
        });
      }

      socket.join(room.code);
      socketToRoom.set(socket.id, room.code);

      emitRoomState(room);
      cb?.({ ok: true, roomCode: room.code, hostId: room.hostId });
    } catch (e) {
      console.error(e); // debug
      cb?.({ ok: false, error: 'Failed to create room.' });
    }
  });

  socket.on('room:join', ({ roomCode, name, char, avatar }, cb) => {
    try {
      const code = String(roomCode || '').toUpperCase().trim();
      const room = ensureRoom(code);
      if (!room) return cb?.({ ok: false, error: 'Room not found.' });
      if (room.singlePlayer) return cb?.({ ok: false, error: 'Cannot join Single Player room.' });
      if (room.phase !== 'lobby') return cb?.({ ok: false, error: 'Game already started.' });

      const chosenChar = String(char || '').toLowerCase() || null;
      const avatarFile = chosenChar ? chooseAvatarFor(chosenChar, socket.id || String(name || '')) : null;
      const res = addPlayer(room, socket.id, String(name || ''), chosenChar, avatarFile);
      if (!res.ok) return cb?.({ ok: false, error: res.reason });

      socket.join(room.code);
      socketToRoom.set(socket.id, room.code);

      emitRoomState(room);
      announce(room, `${res.player.name} joined the room`);
      cb?.({ ok: true, roomCode: room.code, hostId: room.hostId });
    } catch (e) {
      cb?.({ ok: false, error: 'Failed to join room.' });
    }
  });

  socket.on('game:start', (opts, cb) => {
    const room = getRoomOf(socket);
    if (!room) return cb?.({ ok: false, error: 'Not in a room.' });
    if (room.hostId !== socket.id) return cb?.({ ok: false, error: 'Only host can start.' });
    if (room.players.size < 2) return cb?.({ ok: false, error: 'Need at least 2 players.' });
    if (room.phase !== 'lobby') return cb?.({ ok: false, error: 'Already started.' });

    room.phase = 'playing';
    room.paused = false;
    // Add 3-second countdown on start (reusing resume logic)
    room.resumingUntil = Date.now() + 3000;
    room.timeLeftMs = room.initialDurationMins * 60 * 1000;
    room.lastTickAt = Date.now();

    announce(room, `${room.players.get(socket.id)?.name || 'Host'} started the game`);
    emitRoomState(room);
    cb?.({ ok: true });
  });

  socket.on('input', (payload) => {
    const room = getRoomOf(socket);
    if (!room || room.phase !== 'playing') return;

    const p = room.players.get(socket.id);
    if (!p) return;

    // Accept directional state booleans
    const up = !!payload?.up;
    const down = !!payload?.down;
    const left = !!payload?.left;
    const right = !!payload?.right;

    p.input.up = up;
    p.input.down = down;
    p.input.left = left;
    p.input.right = right;

    // ability is edge-triggered: treat truthy as "request ability once"
    if (payload?.ability) {
      p.abilityRequested = true;
    }
    // backwards-compat: legacy zap payload maps to ability request
    if (payload?.zap) {
      p.abilityRequested = true;
    }
  });

  socket.on('menu:pause', (_, cb) => {
    const room = getRoomOf(socket);
    if (!room || room.phase !== 'playing') return cb?.({ ok: false });
    if (room.paused) return cb?.({ ok: true });

    room.paused = true;
    const name = room.players.get(socket.id)?.name || 'Someone';
    room.pausedBy = name;
    room.pausedById = socket.id;
    announce(room, `${name} paused the game`);
    cb?.({ ok: true });
  });

  socket.on('menu:resume', (_, cb) => {
    const room = getRoomOf(socket);
    if (!room || room.phase !== 'playing') return cb?.({ ok: false });
    if (!room.paused) return cb?.({ ok: true });

    // Start strict 3-second countdown on server.
    // Physics loop will see valid 'resumingUntil' and block updates.
    // Client UI will see this timestamp and render countdown.

    // Restrict resume to the player who paused
    if (room.pausedById && room.pausedById !== socket.id) {
      return cb?.({ ok: false, error: 'Only the player who paused can resume.' });
    }

    room.resumingUntil = Date.now() + 3000;
    room.paused = false; // "Unpaused" technically, but blocked by resumingUntil
    room.lastTickAt = Date.now();
    room.pausedBy = null;
    room.pausedById = null;

    const name = room.players.get(socket.id)?.name || 'Someone';
    announce(room, `${name} resumed the game`);
    cb?.({ ok: true });
  });

  socket.on('menu:quit', (_, cb) => {
    const room = getRoomOf(socket);
    if (!room) return cb?.({ ok: false });

    const name = room.players.get(socket.id)?.name || 'Someone';
    removePlayer(room, socket.id);
    socketToRoom.delete(socket.id);
    socket.leave(room.code);

    announce(room, `${name} quit the game`);
    emitRoomState(room);

    // If game is running and <=1 player remains, end match
    if (room.phase === 'playing' && room.players.size <= 1) {
      room.phase = 'gameover';
      const remaining = Array.from(room.players.values()).map(p => ({ id: p.id, name: p.name, score: p.score }));
      room.events.push({ kind: 'gameover', winners: remaining, reason: 'Opponent quit.' });
      // CRITICAL: Broadcast final state immediately because tick loop might not run if phase changed
      io.to(room.code).emit('game:state', gameSnapshot(room));
    }

    cleanupRoomIfEmpty(room);
    cb?.({ ok: true });

  });

  socket.on('chat:message', ({ message }) => {
    const room = getRoomOf(socket);
    if (!room) return;

    const p = room.players.get(socket.id);
    const name = p ? p.name : 'Spectator';

    // Basic sanitize
    const text = String(message || '').slice(0, 64).trim();
    if (!text) return;

    io.to(room.code).emit('game:event', {
      kind: 'chat',
      from: name,
      message: text,
      tServer: Date.now()
    });
  });

  socket.on('disconnect', () => {
    const code = socketToRoom.get(socket.id);
    if (!code) return;

    const room = rooms.get(code);
    socketToRoom.delete(socket.id);
    if (!room) return;

    const name = room.players.get(socket.id)?.name || 'Someone';
    removePlayer(room, socket.id);

    announce(room, `${name} disconnected`);
    emitRoomState(room);

    if (room.phase === 'playing' && room.players.size <= 1) {
      room.phase = 'gameover';
      const remaining = Array.from(room.players.values()).map(p => ({ id: p.id, name: p.name, score: p.score }));
      room.events.push({ kind: 'gameover', winners: remaining, reason: 'Opponent disconnected.' });
      // CRITICAL: Broadcast final state immediately
      io.to(room.code).emit('game:state', gameSnapshot(room));
    }

    cleanupRoomIfEmpty(room);
  });
});

// Main tick: update rooms and broadcast snapshots
setInterval(() => {
  for (const room of rooms.values()) {
    if (room.phase === 'playing') {
      tickRoom(room);
      io.to(room.code).emit('game:state', gameSnapshot(room));

      // If tickRoom declared gameover, broadcast final snapshot + room state
      if (room.phase === 'gameover') {
        io.to(room.code).emit('game:state', gameSnapshot(room));
        emitRoomState(room);
      }
    } else if (room.phase === 'gameover') {
      // still broadcast room state sometimes? no need
    }
  }
}, Math.floor(1000 / C.TICK_HZ));

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Neon Orb Arena running on http://localhost:${PORT}`);
});
