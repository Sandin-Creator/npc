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

const rooms = new Map();               // code -> room
const socketToRoom = new Map();        // socketId -> roomCode

// Serve client
const clientDir = path.join(__dirname, '..', 'client');
app.use(express.static(clientDir));

// Support /room/ABCD deep link
app.get('/room/:code', (req, res) => {
  res.sendFile(path.join(clientDir, 'index.html'));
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
  socket.on('room:create', ({ name, duration }, cb) => {
    try {
      const room = createRoom(rooms);

      let mins = parseInt(duration, 10);
      if (![2, 5, 15].includes(mins)) mins = 2;
      room.initialDurationMins = mins;
      room.timeLeftMs = mins * 60 * 1000;

      const res = addPlayer(room, socket.id, String(name || ''));
      if (!res.ok) return cb?.({ ok: false, error: res.reason });

      socket.join(room.code);
      socketToRoom.set(socket.id, room.code);

      emitRoomState(room);
      cb?.({ ok: true, roomCode: room.code, hostId: room.hostId });
    } catch (e) {
      cb?.({ ok: false, error: 'Failed to create room.' });
    }
  });

  socket.on('room:join', ({ roomCode, name }, cb) => {
    try {
      const code = String(roomCode || '').toUpperCase().trim();
      const room = ensureRoom(code);
      if (!room) return cb?.({ ok: false, error: 'Room not found.' });
      if (room.phase !== 'lobby') return cb?.({ ok: false, error: 'Game already started.' });

      const res = addPlayer(room, socket.id, String(name || ''));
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

    // zap is edge-triggered: treat truthy as "request zap once"
    if (payload?.zap) {
      p.zapRequested = true;
    }
  });

  socket.on('menu:pause', (_, cb) => {
    const room = getRoomOf(socket);
    if (!room || room.phase !== 'playing') return cb?.({ ok: false });
    if (room.paused) return cb?.({ ok: true });

    room.paused = true;
    const name = room.players.get(socket.id)?.name || 'Someone';
    room.pausedBy = name;
    announce(room, `${name} paused the game`);
    cb?.({ ok: true });
  });

  socket.on('menu:resume', (_, cb) => {
    const room = getRoomOf(socket);
    if (!room || room.phase !== 'playing') return cb?.({ ok: false });
    if (!room.paused) return cb?.({ ok: true });

    room.paused = false;
    room.lastTickAt = Date.now();
    room.pausedBy = null;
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
      room.events.push({ kind: 'gameover', winners: remaining });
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
      room.events.push({ kind: 'gameover', winners: remaining });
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
