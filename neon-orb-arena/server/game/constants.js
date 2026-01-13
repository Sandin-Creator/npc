'use strict';

module.exports = {
  TICK_HZ: 30,
  ARENA_W: 900,
  ARENA_H: 600,

  PLAYER_RADIUS: 16,
  ORB_RADIUS: 8,

  PLAYER_SPEED: 260,          // px/s
  ORB_COUNT: 20,

  ROUND_MS: 120_000,

  ZAP_RADIUS: 70,             // px (from attacker center)
  ZAP_STEAL: 2,               // points
  ZAP_COOLDOWN_MS: 1000,
  // New character ability constants
  ABILITY_COOLDOWN_MS: 15_000,
  TRUMP_STEAL: 5,
  PUTIN_REMOVE: 10,
  MUSK_STUN_MS: 5_000,

  // Super Bubbles
  SUPER_SPAWN_CHANCE: 0.05,
  BUFF_DURATION_MS: 10_000,
  SPEED_MULTIPLIER: 2.0,
  SLOW_MULTIPLIER: 0.5,
  SCORE_MULTIPLIER: 2.0,
  KIM_SIZE_MULT: 4.0,
  KIM_DURATION_MS: 5_000,
  ORB_TYPES: { NORMAL: 0, SPEED: 1, SCORE: 2 },
};
