'use strict';

function gameSnapshot(room) {
  const players = {};
  for (const p of room.players.values()) {
    players[p.id] = {
      x: p.x,
      y: p.y,
      score: p.score,
      name: p.name,
      zapCdMs: p.zapCdMs,
    };
  }

  return {
    tServer: Date.now(),
    paused: room.paused,
    pausedBy: room.pausedBy,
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
