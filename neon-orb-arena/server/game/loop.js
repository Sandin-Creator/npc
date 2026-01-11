'use strict';

const C = require('./constants');

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

function dist2(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

function tickRoom(room) {
  const now = Date.now();
  let dtMs = now - room.lastTickAt;
  room.lastTickAt = now;

  // Clamp dt for stability if server lags
  dtMs = clamp(dtMs, 0, 80);
  const dt = dtMs / 1000;

  // Clear transient events from last broadcast cycle
  room.events = [];

  if (room.phase !== 'playing') {
    // Still broadcast lobby state separately; snapshots are ok but time doesn't run.
    return;
  }

  // Handle resume countdown: if actively resuming, do NOT step physics or time, just wait.
  // This effectively freezes the "Game Time" and "Abilities".
  if (room.resumingUntil && room.resumingUntil > now) {
    return;
  } else if (room.resumingUntil) {
    // expired
    room.resumingUntil = 0;
  }

  // Handle timer & paused
  if (!room.paused) {
    room.timeLeftMs = Math.max(0, room.timeLeftMs - dtMs);
  }

  // Update cooldowns
  for (const p of room.players.values()) {
    p.abilityCdMs = Math.max(0, (p.abilityCdMs || 0) - dtMs);
    p.stunnedMs = Math.max(0, (p.stunnedMs || 0) - dtMs);
  }

  if (room.paused) {
    // Freeze gameplay (movement/physics)
    return;
  }

  // Movement

  // Movement
  for (const p of room.players.values()) {
    let dx = 0, dy = 0;
    if (p.input.left) dx -= 1;
    if (p.input.right) dx += 1;
    if (p.input.up) dy -= 1;
    if (p.input.down) dy += 1;

    // Normalize diagonal movement
    if (dx !== 0 && dy !== 0) {
      const inv = 1 / Math.sqrt(2);
      dx *= inv; dy *= inv;
    }

    // If stunned, don't move
    if ((p.stunnedMs || 0) <= 0) {
      p.x += dx * C.PLAYER_SPEED * dt;
      p.y += dy * C.PLAYER_SPEED * dt;
    }

    const r = C.PLAYER_RADIUS;
    p.x = clamp(p.x, r, C.ARENA_W - r);
    p.y = clamp(p.y, r, C.ARENA_H - r);
  }

  // Orbs collision
  const pr = C.PLAYER_RADIUS;
  const or = C.ORB_RADIUS;
  const pickupDist2 = (pr + or) * (pr + or);

  for (const p of room.players.values()) {
    for (const orb of room.orbs.values()) {
      if (dist2(p.x, p.y, orb.x, orb.y) <= pickupDist2) {
        // pickup
        p.score += 1;
        room.events.push({ kind: 'pickup', playerId: p.id, orbId: orb.id });

        // respawn orb elsewhere
        const margin = 40;
        const x = margin + room.rng() * (C.ARENA_W - margin * 2);
        const y = margin + room.rng() * (C.ARENA_H - margin * 2);
        orb.x = x; orb.y = y;
      }
    }
  }

  // Ability resolution: process requested abilities once per tick
  for (const actor of room.players.values()) {
    if (!actor.abilityRequested) continue;
    actor.abilityRequested = false;

    if ((actor.abilityCdMs || 0) > 0) continue; // cooling down
    actor.abilityCdMs = C.ABILITY_COOLDOWN_MS;

    const char = actor.char || 'default';

    // Helper: find closest target within ZAP_RADIUS
    let best = null;
    let bestD2 = Infinity;
    for (const target of room.players.values()) {
      if (target.id === actor.id) continue;
      const d2 = dist2(actor.x, actor.y, target.x, target.y);
      if (d2 <= (C.ZAP_RADIUS * C.ZAP_RADIUS) && d2 < bestD2) {
        best = target;
        bestD2 = d2;
      }
    }

    if (char === 'trump') {
      room.events.push({ kind: 'ability', type: 'trump', attackerId: actor.id, hit: !!best });
      if (best) {
        const steal = Math.min(C.TRUMP_STEAL, best.score);
        if (steal > 0) {
          best.score -= steal;
          actor.score += steal;
        }
        room.events.push({ kind: 'ability_trump', attackerId: actor.id, targetId: best.id, stolen: steal });
      }
    } else if (char === 'putin') {
      room.events.push({ kind: 'ability', type: 'putin', attackerId: actor.id });
      const removed = [];
      for (const t of room.players.values()) {
        const sub = Math.min(C.PUTIN_REMOVE, t.score);
        if (sub > 0) {
          t.score -= sub;
          removed.push({ id: t.id, removed: sub });
        }
      }
      room.events.push({ kind: 'ability_putin', attackerId: actor.id, removed });
    } else if (char === 'musk') {
      room.events.push({ kind: 'ability', type: 'musk', attackerId: actor.id, hit: !!best });
      if (best) {
        best.stunnedMs = Math.max(best.stunnedMs || 0, C.MUSK_STUN_MS);
        room.events.push({ kind: 'ability_musk', attackerId: actor.id, targetId: best.id, stunMs: C.MUSK_STUN_MS });
      }
    } else {
      // default: fallback to small zap steal behavior
      room.events.push({ kind: 'ability', type: 'zap', attackerId: actor.id, hit: !!best });
      if (best) {
        const steal = Math.min(C.ZAP_STEAL, best.score);
        if (steal > 0) {
          best.score -= steal;
          actor.score += steal;
        }
        room.events.push({ kind: 'ability_zap', attackerId: actor.id, targetId: best.id, stolen: steal });
      }
    }
  }

  // End game
  if (room.timeLeftMs <= 0) {
    room.phase = 'gameover';
    // Determine winners
    let max = -1;
    const winners = [];
    for (const p of room.players.values()) {
      if (p.score > max) {
        max = p.score;
        winners.length = 0;
        winners.push({ id: p.id, name: p.name, score: p.score });
      } else if (p.score === max) {
        winners.push({ id: p.id, name: p.name, score: p.score });
      }
    }
    room.events.push({ kind: 'gameover', winners });
  }
}

module.exports = { tickRoom };
