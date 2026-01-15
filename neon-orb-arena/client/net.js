(() => {
  const state = {
    socket: null,
    meId: null,
    roomCode: null,
    hostId: null,
    phase: 'join',     // 'join' | 'lobby' | 'playing' | 'gameover'
    paused: false,

    roomPlayers: [],
    lastAnnounce: null,

    // snapshots for interpolation
    snapA: null,
    snapB: null,

    // latest snapshot fields for UI
    timeLeftMs: 120000,
    players: {}, // id -> {x,y,score,name,abilityCdMs,char,avatar}
    orbs: [],
    events: [],
  };

  function connect() {
    if (state.socket) return state.socket;
    const socket = io();
    state.socket = socket;

    socket.on('connect', () => {
      state.meId = socket.id;
    });

    socket.on('room:state', (payload) => {
      state.roomCode = payload.roomCode;
      state.hostId = payload.hostId;
      state.roomPlayers = payload.players || [];
      // Determine phase
      if (payload.phase === 'lobby') state.phase = 'lobby';
      if (payload.phase === 'playing') state.phase = 'playing';
      if (payload.phase === 'gameover') state.phase = 'gameover';

      window.AppUI?.onRoomState?.(payload);
    });

    socket.on('game:event', (ev) => {
      if (ev?.kind === 'announce') {
        state.lastAnnounce = ev.message;
        window.AppUI?.pushFeed?.(ev.message);
      }
      if (ev?.kind === 'chat') {
        // Format: "Name: Message"
        window.AppUI?.pushFeed?.(`${ev.from}: ${ev.message}`);
      }
    });

    socket.on('game:state', (snap) => {
      state.paused = !!snap.paused;
      state.timeLeftMs = snap.timeLeftMs ?? state.timeLeftMs;
      state.players = snap.players || {};
      state.orbs = snap.orbs || [];
      state.events = snap.events || [];

      // shift snapshots for interpolation
      state.snapA = state.snapB || snap;
      state.snapB = snap;

      window.AppUI?.onGameState?.(snap);

      // audio hooks
      for (const e of (snap.events || [])) {
        if (e.kind === 'pickup') window.AudioFX?.pickup?.();
        if (e.kind === 'zap_hit') window.AudioFX?.hit?.();
        if (e.kind === 'gameover') window.AudioFX?.win?.();
      }
    });

    return socket;
  }

  function createRoom(name, duration, singlePlayer, botConfig) {
    const socket = connect();
    return new Promise((resolve) => {
      // allow caller to pass char/avatar by attaching to duration as an object?
      // To keep API small, accept duration as number and optional extra args via window._lastSelection
      const sel = window._lastSelection || {};
      socket.emit('room:create', {
        name,
        duration,
        singlePlayer,
        botConfig,
        char: sel.char || null,
        avatar: sel.avatar || null
      }, (res) => resolve(res));
    });
  }

  function joinRoom(roomCode, name) {
    const socket = connect();
    return new Promise((resolve) => {
      const sel = window._lastSelection || {};
      socket.emit('room:join', { roomCode, name, char: sel.char || null, avatar: sel.avatar || null }, (res) => resolve(res));
    });
  }

  function startGame(opts = {}) {
    const socket = connect();
    return new Promise((resolve) => {
      socket.emit('game:start', opts, (res) => resolve(res));
    });
  }

  function sendInput(input, abilityOnce) {
    if (!state.socket) return;
    const payload = { ...input };
    if (abilityOnce) payload.ability = 1;
    state.socket.emit('input', payload);
  }

  function pause() { return new Promise((resolve) => state.socket.emit('menu:pause', {}, resolve)); }
  function resume() { return new Promise((resolve) => state.socket.emit('menu:resume', {}, resolve)); }
  function quit() { return new Promise((resolve) => state.socket.emit('menu:quit', {}, resolve)); }

  function sendChat(message) {
    if (!state.socket) return;
    state.socket.emit('chat:message', { message });
  }

  window.Net = { state, connect, createRoom, joinRoom, startGame, sendInput, pause, resume, quit, sendChat };
})();
