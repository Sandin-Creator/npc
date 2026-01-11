'use strict';

function gameSnapshot(room) {
  const players = {};
  for (const p of room.players.values()) {
    players[p.id] = {
      x: p.x,
      y: p.y,
      score: p.score,
      name: p.name,
      abilityCdMs: p.abilityCdMs || 0,
      char: p.char || null,
      avatar: p.avatar || null,
      stunnedMs: p.stunnedMs || 0,
    };
  }

  return {
    tServer: Date.now(),
    paused: room.paused,
    pausedBy: room.pausedBy,
    resumingUntil: room.resumingUntil || 0,
    timeLeftMs: room.timeLeftMs,
    phase: room.phase,
    hostId: room.hostId,
    roomCode: room.code,
    players,
    orbs: Array.from(room.orbs.values()),
    events: room.events,
  };
}

module.exports = { gameSnapshot };
