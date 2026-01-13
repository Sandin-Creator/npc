'use strict';

const crypto = require('crypto');
const C = require('./constants');

function makeCode() {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) code += alphabet[Math.floor(Math.random() * alphabet.length)];
  return code;
}

function randomPos(rng, margin = 30) {
  const x = margin + rng() * (C.ARENA_W - margin * 2);
  const y = margin + rng() * (C.ARENA_H - margin * 2);
  return { x, y };
}

function makeRng(seed) {
  // deterministic-ish per room
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xFFFFFFFF;
  };
}

function createRoom(rooms) {
  let code = makeCode();
  while (rooms.has(code)) code = makeCode();

  const seed = crypto.randomBytes(4).readUInt32LE(0);
  const rng = makeRng(seed);

  const room = {
    code,
    seed,
    rng,

    phase: 'lobby',     // 'lobby' | 'playing' | 'gameover'
    hostId: null,

    paused: false,
    pausedBy: null,
    pausedById: null,
    timeLeftMs: C.ROUND_MS,

    lastTickAt: Date.now(),

    players: new Map(), // socketId -> player
    orbs: new Map(),    // orbId -> {id,x,y}
    nextOrbId: 1,

    // transient events appended during a tick; sent with snapshot then cleared
    events: [],
  };

  // Spawn initial orbs
  for (let i = 0; i < C.ORB_COUNT; i++) {
    const { x, y } = randomPos(rng, 60);
    const id = String(room.nextOrbId++);
    // Initial orbs with Super Spawn Chance
    let type = C.ORB_TYPES.NORMAL;
    if (rng() < C.SUPER_SPAWN_CHANCE) {
      type = (rng() < 0.5) ? C.ORB_TYPES.SPEED : C.ORB_TYPES.SCORE;
    }
    room.orbs.set(id, { id, x, y, type });
  }

  rooms.set(code, room);
  return room;
}

function addPlayer(room, socketId, name, char = null, avatar = null) {
  const MAX_PLAYERS = 4;
  if (room.players.size >= MAX_PLAYERS) {
    return { ok: false, reason: 'Room is full (max 4 players).' };
  }

  // Unique name (case-insensitive) in room
  const nameLower = name.trim().toLowerCase();
  for (const p of room.players.values()) {
    if (p.nameLower === nameLower) {
      return { ok: false, reason: 'Name already taken in this room.' };
    }
  }

  const { x, y } = randomPos(room.rng, 60);

  const player = {
    id: socketId,
    name: name.trim(),
    nameLower,

    x, y,
    score: 0,

    input: { up: false, down: false, left: false, right: false },
    // abilityRequested is an edge-triggered flag set by client message
    abilityRequested: false,
    abilityCdMs: 0,
    char: char || null,
    avatar: avatar || null,
    char: char || null,
    avatar: avatar || null,
    stunnedMs: 0,
    speedBuffUntil: 0,
    scoreBuffUntil: 0,
  };

  room.players.set(socketId, player);

  if (!room.hostId) room.hostId = socketId;

  return { ok: true, player };
}

function removePlayer(room, socketId) {
  const existed = room.players.delete(socketId);
  if (!existed) return;

  // Reassign host if needed
  if (room.hostId === socketId) {
    const first = room.players.keys().next().value || null;
    room.hostId = first;
  }
}

function roomPublicState(room) {
  return {
    roomCode: room.code,
    hostId: room.hostId,
    phase: room.phase,
    duration: room.initialDurationMins || 2,
    players: Array.from(room.players.values()).map(p => ({ id: p.id, name: p.name, score: p.score })),
  };
}

module.exports = {
  createRoom,
  addPlayer,
  removePlayer,
  roomPublicState,
};
