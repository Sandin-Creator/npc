'use strict';

const C = require('./constants');

// Utilities for Bot Logic
function dist2(ax, ay, bx, by) {
    const dx = ax - bx;
    const dy = ay - by;
    return dx * dx + dy * dy;
}

// Bot Configuration per Difficulty
const DIFFICULTY_CONFIG = {
    easy: {
        reactionDelayMs: 600,   // Slow to notice new things
        errorRate: 0.4,         // 40% chance to move randomly/wrongly
        abilityChance: 0.1,     // Rarely uses ability
        predictive: false,
    },
    medium: {
        reactionDelayMs: 200,
        errorRate: 0.1,
        abilityChance: 0.4,
        predictive: false,
    },
    hard: {
        reactionDelayMs: 0,     // Instant reaction
        errorRate: 0.0,
        abilityChance: 0.8,
        predictive: true,
    },
    custom: {} // Will be populated dynamically
};

class Bot {
    constructor(player, difficulty = 'medium', customConfig = null) {
        this.player = player; // Reference to the player object in the room
        this.difficulty = difficulty;

        // Merge custom config if provided
        const baseConfig = DIFFICULTY_CONFIG[difficulty] || DIFFICULTY_CONFIG.medium;
        this.config = { ...baseConfig, ...customConfig };

        // State
        this.targetOrbId = null;
        this.lastDecisionAt = 0;
        this.currentDir = { up: false, down: false, left: false, right: false };

        // Simulate reaction time: we only "see" things that are older than X ms
        // or we only update our plan every X ms.
        this.nextDecisionTime = 0;
    }

    tick(room) {
        const now = Date.now();
        if (now < this.nextDecisionTime) return;

        // Reset Input
        this.player.input.up = false;
        this.player.input.down = false;
        this.player.input.left = false;
        this.player.input.right = false;

        // 1. Decide on a Goal (Target Orb or Attack Player)
        const target = this.findTarget(room);

        // 2. Move towards target
        if (target) {
            if (Math.random() < this.config.errorRate) {
                // Validation: Move Randomly
                this.moveRandomly();
            } else {
                this.moveTo(target.x, target.y);
            }
        } else {
            this.moveRandomly();
        }

        // 3. Try using ability if useful
        this.considerAbility(room);

        // Update Decision Timer
        // Randomize slightly to avoid all bots ticking in sync
        const delay = Math.max(100, this.config.reactionDelayMs);
        this.nextDecisionTime = now + delay;
    }

    findTarget(room) {
        let closest = null;
        let bestScore = -Infinity;

        // Hard bots value special orbs more
        const preferSpecial = (this.difficulty === 'hard');

        for (const orb of room.orbs.values()) {
            const d2 = dist2(this.player.x, this.player.y, orb.x, orb.y);

            // Simple scoring: -(distance) + (bonus for type)
            // Normal: 0, Speed: 500 equivalent pixels, Score: 500 equivalent
            let val = -d2;
            if (preferSpecial) {
                if (orb.type !== C.ORB_TYPES.NORMAL) val += (300 * 300);
            }

            if (val > bestScore) {
                bestScore = val;
                closest = orb;
            }
        }
        return closest;
    }

    moveTo(tx, ty) {
        const p = this.player;
        const margin = 5; // tighter control for bots

        // Simple seek
        if (p.y > ty + margin) p.input.up = true;
        if (p.y < ty - margin) p.input.down = true;
        if (p.x > tx + margin) p.input.left = true;
        if (p.x < tx - margin) p.input.right = true;
    }

    moveRandomly() {
        // Change random direction less frequently to look more "decisive" but wrong
        const now = Date.now();
        if (!this._rndDir || now > (this._rndDirTime || 0)) {
            const r = Math.random();
            this._rndDir = { up: r < 0.25, down: r >= 0.25 && r < 0.5, left: r >= 0.5 && r < 0.75, right: r >= 0.75 };
            this._rndDirTime = now + 500 + Math.random() * 500;
        }

        Object.assign(this.player.input, this._rndDir);
    }

    considerAbility(room) {
        if (this.player.abilityCdMs > 0) return;

        // Global chance check (throttles checking frequency)
        if (Math.random() > this.config.abilityChance) return;

        const char = this.player.char || 'trumpet'; // default fallback
        const me = this.player;

        // Logic by character
        let shouldCast = false;

        // Helper: Find best target in range
        const findBestTarget = (range) => {
            let best = null;
            let maxScore = -1;
            const range2 = range * range;

            for (const other of room.players.values()) {
                if (other.id === me.id) continue;
                if (dist2(me.x, me.y, other.x, other.y) <= range2) {
                    if (other.score > maxScore) {
                        maxScore = other.score;
                        best = other;
                    }
                }
            }
            return { target: best, score: maxScore };
        };

        if (char === 'trump') {
            // Steal from rich player nearby
            const { target, score } = findBestTarget(C.ZAP_RADIUS * 1.5); // slightly optimistic range
            if (target && score >= 5) shouldCast = true;

        } else if (char === 'putin') {
            // Nuke if total score on field is high or someone is winning hard
            let totalScore = 0;
            let leaderScore = 0;
            for (const p of room.players.values()) {
                if (p.id === me.id) continue;
                totalScore += p.score;
                if (p.score > leaderScore) leaderScore = p.score;
            }
            // Use if leader is far ahead or good total value
            if (leaderScore > me.score + 10 || totalScore > 30) shouldCast = true;

        } else if (char === 'musk') {
            // Stun someone nearby
            const { target } = findBestTarget(300);
            if (target) shouldCast = true;

        } else if (char === 'kim') {
            // Grow if there are orbs nearby to scoop up
            let orbCount = 0;
            // Scan larger radius
            const range2 = (C.PLAYER_RADIUS * 4 + C.ORB_RADIUS) ** 2;
            for (const orb of room.orbs.values()) {
                if (dist2(me.x, me.y, orb.x, orb.y) < range2) orbCount++;
            }
            if (orbCount >= 3) shouldCast = true;
        } else {
            // Generic Zap
            const { target } = findBestTarget(C.ZAP_RADIUS);
            if (target) shouldCast = true;
        }

        if (shouldCast) {
            this.player.abilityRequested = true;
        }
    }
}

module.exports = { Bot };
