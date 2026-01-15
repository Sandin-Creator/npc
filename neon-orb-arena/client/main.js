(() => {
  const $ = (id) => document.getElementById(id);

  const screens = {
    join: $('screen-join'),
    lobby: $('screen-lobby'),
    game: $('screen-game'),
  };

  const joinError = $('joinError');
  const lobbyError = $('lobbyError');

  const nameInput = $('nameInput');
  const roomInput = $('roomInput');
  const btnCreate = $('btnCreate');
  const btnJoin = $('btnJoin');
  const charCardTrump = $('charCardTrump');
  const charCardPutin = $('charCardPutin');
  const charCardMusk = $('charCardMusk');
  const charCardKim = $('charCardKim');
  const imgTrump = $('imgTrump');
  const imgPutin = $('imgPutin');
  const imgMusk = $('imgMusk');
  const imgKim = $('imgKim');

  // ...

  // Character selection handling
  function setSelection(char) {
    if (!char) return;
    window._lastSelection = { char };
    // highlight UI
    document.querySelectorAll('.char-card').forEach(el => {
      if (el.dataset.char === char) {
        el.classList.add('selected');
      } else {
        el.classList.remove('selected');
      }
    });
  }

  // Generic listener for all cards
  document.querySelectorAll('.char-card').forEach(card => {
    card.addEventListener('click', () => {
      const char = card.dataset.char;
      if (char) setSelection(char);
    });
  });

  // ...

  // Ask server for the representative images per-character and set them on the cards
  fetch('/img-assign').then(r => r.json()).then(map => {
    if (!map) return;
    if (map.trump && imgTrump) imgTrump.src = `/assets/img/${map.trump}`;
    if (map.putin && imgPutin) imgPutin.src = `/assets/img/${map.putin}`;
    if (map.musk && imgMusk) imgMusk.src = `/assets/img/${map.musk}`;
    if (map.kim && imgKim) imgKim.src = `/assets/img/${map.kim}`;
  }).catch(() => { });

  const lobbyRoomCode = $('lobbyRoomCode');
  const lobbyShare = $('lobbyShare');
  const lobbyDuration = $('lobbyDuration');
  const playerList = $('playerList');
  const btnStart = $('btnStart');
  const durationSelect = $('durationSelect');
  const countdownEl = $('countdown');
  const lobbyHint = $('lobbyHint');
  const btnLeaveLobby = $('btnLeaveLobby');
  const btnCopyRoom = $('btnCopyRoom');
  const btnCopyShare = $('btnCopyShare');


  const hudRoom = $('hudRoom');
  const hudTimer = $('hudTimer');
  const pausedTag = $('pausedTag');
  const scoreboard = $('scoreboard');
  const feed = $('feed');
  const chatInput = $('chatInput');
  const startToast = $('startToast');

  const menuOverlay = $('menuOverlay');
  const btnMenu = $('btnMenu');
  const btnPause = $('btnPause');
  const btnResume = $('btnResume');
  const btnQuit = $('btnQuit');
  // btnCloseMenu removed

  const gameOverOverlay = $('gameOverOverlay');
  const gameOverTitle = $('gameOverTitle');
  const gameOverText = $('gameOverText');
  const btnBackToLobby = $('btnBackToLobby');

  function show(screenName) {
    for (const [k, el] of Object.entries(screens)) {
      el.classList.toggle('hidden', k !== screenName);
    }
  }

  function setError(el, msg) {
    if (!msg) { el.classList.add('hidden'); el.textContent = ''; return; }
    el.textContent = msg;
    el.classList.remove('hidden');
  }

  function formatTime(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    const m = Math.floor(s / 60);
    const ss = String(s % 60).padStart(2, '0');
    return `${String(m).padStart(2, '0')}:${ss}`;
  }

  function pushFeed(message) {
    const div = document.createElement('div');
    div.className = 'msg';
    div.textContent = message;
    feed.prepend(div);
    // keep last 30
    while (feed.children.length > 30) feed.removeChild(feed.lastChild);
  }

  function renderLobby(payload) {
    lobbyRoomCode.textContent = payload.roomCode;
    const shareUrl = `${location.origin}/room/${payload.roomCode}`;
    lobbyShare.textContent = shareUrl;
    if (payload.duration) lobbyDuration.textContent = payload.duration;

    playerList.innerHTML = '';
    for (const p of payload.players || []) {
      const li = document.createElement('li');
      const left = document.createElement('span');
      left.textContent = p.name + (p.id === payload.hostId ? ' (host)' : '');
      const right = document.createElement('span');
      right.textContent = `Score: ${p.score ?? 0}`;
      li.appendChild(left);
      li.appendChild(right);
      playerList.appendChild(li);
    }

    const isHost = (window.Net?.state?.meId === payload.hostId);
    btnStart.classList.toggle('hidden', !isHost);
    lobbyHint.classList.toggle('hidden', isHost);
  }

  function renderScoreboard(playersObj) {
    const list = Object.entries(playersObj || {})
      .map(([id, p]) => ({ id, ...p }))
      .sort((a, b) => (b.score || 0) - (a.score || 0));

    scoreboard.innerHTML = '';
    for (const p of list) {
      const li = document.createElement('li');
      const left = document.createElement('span');
      left.textContent = p.name + (p.id === window.Net?.state?.meId ? ' (you)' : '');
      const right = document.createElement('span');
      right.textContent = String(p.score || 0);
      li.appendChild(left);
      li.appendChild(right);
      scoreboard.appendChild(li);
    }
  }

  function updateAbilityHud(playersObj) {
    const meId = window.Net?.state?.meId;
    const p = playersObj?.[meId];
    const el = $('abilityStatus');
    if (!el) return;
    if (!p) { el.textContent = ''; return; }
    const cd = p.abilityCdMs || 0;
    const ch = p.char || '—';
    el.textContent = cd > 0 ? `${ch.toUpperCase()}: ${Math.ceil(cd / 1000)}s` : `${(ch || 'ABILITY').toUpperCase()}: READY`;
  }

  function openMenu(open) {
    menuOverlay.classList.toggle('hidden', !open);
  }

  function toggleMenu() {
    const isHidden = menuOverlay.classList.contains('hidden');
    openMenu(isHidden);

    // If opening menu while playing, pause immediately
    if (isHidden && window.Net?.state?.phase === 'playing' && !window.Net.state.paused) {
      window.Net.pause();
    } else if (!isHidden && window.Net?.state?.phase === 'playing' && window.Net.state.paused) {
      // If closing menu while playing and paused, resume (triggers countdown)
      window.Net.resume();
    }
  }

  async function leaveToJoin() {
    // easiest is reload (server will handle disconnect)
    location.href = '/';
  }

  const chkSinglePlayer = $('chkSinglePlayer');
  const singlePlayerConfig = $('singlePlayerConfig');
  const botCountSelect = $('botCount');

  if (chkSinglePlayer) {
    chkSinglePlayer.addEventListener('change', () => {
      singlePlayerConfig.classList.toggle('hidden', !chkSinglePlayer.checked);
    });
  }

  const spSimpleMode = $('spSimpleMode');
  const spCustomMode = $('spCustomMode');
  const botRows = $('botRows');

  function renderBotRows() {
    if (!botRows) return;
    botRows.innerHTML = '';
    for (let i = 0; i < 3; i++) {
      const div = document.createElement('div');
      div.className = 'row';
      div.style.marginBottom = '6px';
      div.innerHTML = `
          <span style="width:50px; display:inline-block;">Bot ${i + 1}</span>
          <select class="bot-char" style="width:80px; margin-right:4px;">
            <option value="random">Rand</option>
            <option value="trump">Trump</option>
            <option value="putin">Putin</option>
            <option value="musk">Musk</option>
            <option value="kim">Kim</option>
          </select>
          <select class="bot-diff" style="width:80px;">
             <option value="easy">Easy</option>
             <option value="medium" selected>Med</option>
             <option value="hard">Hard</option>
          </select>
        `;
      botRows.appendChild(div);
    }
  }
  renderBotRows();

  document.querySelectorAll('input[name="spConfigMode"]').forEach(el => {
    el.addEventListener('change', () => {
      const isCustom = (el.value === 'custom');
      if (spSimpleMode) spSimpleMode.classList.toggle('hidden', isCustom);
      if (spCustomMode) spCustomMode.classList.toggle('hidden', !isCustom);
    });
  });

  // Buttons
  btnCreate.addEventListener('click', async () => {
    window.AudioFX?.unlock?.();
    setError(joinError, '');
    const name = nameInput.value.trim();
    if (!name) return setError(joinError, 'Please enter your name.');

    const char = getSelectedChar();
    if (!char) return setError(joinError, 'Please choose a character.');

    const duration = parseInt(durationSelect.value, 10) || 2;

    // Single Player Config
    const isSinglePlayer = chkSinglePlayer && chkSinglePlayer.checked;
    let botConfig = null;

    if (isSinglePlayer) {
      const mode = document.querySelector('input[name="spConfigMode"]:checked')?.value || 'simple';

      if (mode === 'simple') {
        const count = botCountSelect ? botCountSelect.value : 1;
        const diffEl = document.querySelector('input[name="difficulty"]:checked');
        const difficulty = diffEl ? diffEl.value : 'medium';
        botConfig = { mode: 'simple', count, difficulty };
      } else {
        const bots = [];
        if (botRows) {
          const rows = botRows.children;
          for (let i = 0; i < rows.length; i++) {
            const char = rows[i].querySelector('.bot-char').value;
            const diff = rows[i].querySelector('.bot-diff').value;
            bots.push({ name: `Bot ${i + 1}`, char, difficulty: diff });
          }
        }
        botConfig = { mode: 'custom', bots };
      }
    }

    const res = await window.Net.createRoom(name, duration, isSinglePlayer, botConfig);

    if (!res.ok) return setError(joinError, res.error || 'Create failed.');
    history.replaceState({}, '', `/room/${res.roomCode}`);
    roomInput.value = res.roomCode;
  });

  btnJoin.addEventListener('click', async () => {
    window.AudioFX?.unlock?.();
    setError(joinError, '');
    const name = nameInput.value.trim();
    const code = roomInput.value.trim().toUpperCase();
    if (!name) return setError(joinError, 'Please enter your name.');
    if (!code) return setError(joinError, 'Please enter a room code.');

    const char = getSelectedChar(); // reusing helper
    if (!char) return setError(joinError, 'Please choose a character.');

    const res = await window.Net.joinRoom(code, name);
    if (!res.ok) return setError(joinError, res.error || 'Join failed.');
    history.replaceState({}, '', `/room/${code}`);
  });

  btnStart.addEventListener('click', async () => {
    setError(lobbyError, '');
    const res = await window.Net.startGame(); // duration is already on server
    if (!res.ok) return setError(lobbyError, res.error || 'Start failed.');
  });

  btnLeaveLobby.addEventListener('click', () => {
    leaveToJoin();
  });

  // Copy Buttons
  function copyText(btn, text) {
    if (!text) return;
    navigator.clipboard.writeText(text).then(() => {
      const original = btn.textContent;
      btn.textContent = 'Copied!';
      setTimeout(() => btn.textContent = original, 1500);
    }).catch(err => {
      console.error('Copy failed', err);
      btn.textContent = 'Error';
    });
  }

  if (btnCopyRoom) {
    btnCopyRoom.addEventListener('click', () => {
      copyText(btnCopyRoom, lobbyRoomCode.textContent);
    });
  }

  if (btnCopyShare) {
    btnCopyShare.addEventListener('click', () => {
      copyText(btnCopyShare, lobbyShare.textContent);
    });
  }

  btnMenu.addEventListener('click', () => toggleMenu());
  // btnCloseMenu removed so no listener needed

  btnPause.addEventListener('click', async () => { await window.Net.pause(); openMenu(false); });
  btnResume.addEventListener('click', async () => { await window.Net.resume(); openMenu(false); });
  btnQuit.addEventListener('click', async () => { await window.Net.quit(); openMenu(false); leaveToJoin(); });

  btnBackToLobby.addEventListener('click', () => {
    gameOverOverlay.classList.add('hidden');
    leaveToJoin();
  });

  // Chat
  chatInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const txt = chatInput.value.trim();
      if (txt) {
        window.Net.sendChat(txt);
        chatInput.value = '';
      }
    }
    // prevent game input bubbling
    e.stopPropagation();
  });

  // Hooks from net.js
  let lastPhase = 'join';
  let lastPaused = false;

  window.AppUI = {
    onRoomState(payload) {
      const phase = payload.phase;
      // We might update lastPhase here too to prevent double-triggering if room:state comes before game:state
      // But game:state is the one driving the main loop. 
      // Safe to just let onGameState handle the transitions since it fires 60fps.
      if (phase === 'lobby') {
        show('lobby');
        renderLobby(payload);
      } else if (phase === 'playing' || phase === 'gameover') {
        show('game');
        hudRoom.textContent = payload.roomCode;
      }
    },
    onGameState(snap) {
      if (!snap.paused) {
        // If we were paused and now we're not, trigger countdown ONLY if we didn't just start
        // Actually, simple rule: if snap.paused is false and local state was paused? 
        // Or simplified: Just relying on standard flow.
        // We'll hook cleanly below.
      }

      // State transition logic
      const isPaused = !!snap.paused;
      const isPlaying = snap.phase === 'playing';
      const wasPlaying = lastPhase === 'playing';

      // Transition toast + countdown beep when entering playing
      // Transition toast + countdown beep when entering playing
      if (isPlaying && !wasPlaying) {
        // Game Started
        // Local countdown removed, rely on server resume or start toast
      }

      // Resume Countdown handler
      const now = Date.now() + (window.Net.timeOffset || 0); // simplistic sync
      // Actually snap.resumingUntil is server time. We should just compare raw delta carefully or assume loose sync.
      // Better: check if snap.resumingUntil exists and is in future.
      const resumingUntil = snap.resumingUntil || 0;
      // We need to approximate current server time. 
      // snap.tServer is the time the snapshot was made. 
      // We can use that + a small delta for latency, or just use snap.tServer as reference?
      // Actually, standard is: seconds left = (resumingUntil - tServer) / 1000

      if (resumingUntil > snap.tServer) {
        // We are in resume countdown
        const msLeft = resumingUntil - snap.tServer;
        const sec = Math.ceil(msLeft / 1000);

        countdownEl.classList.remove('hidden');
        if (sec !== window._lastSec) {
          window._lastSec = sec;
          countdownEl.textContent = sec;
          window.AudioFX?.beep3?.();
        }
      } else {
        // Not resuming or resume finished
        if (!countdownEl.classList.contains('hidden')) {
          // Just finished?
          if (window._lastSec > 0) {
            window._lastSec = 0;
            countdownEl.textContent = 'GO!';
            window.AudioFX?.beep3?.();
            setTimeout(() => countdownEl.classList.add('hidden'), 600);
          } else {
            // cleanup
            countdownEl.classList.add('hidden');
          }
        }
        window._lastSec = 0;
      }

      // Update local history
      lastPhase = snap.phase;
      lastPaused = isPaused;

      // HUD
      hudTimer.textContent = formatTime(snap.timeLeftMs);
      if (!snap.paused) {
        pausedTag.classList.add('hidden');
      } else {
        pausedTag.classList.remove('hidden');
        pausedTag.textContent = snap.pausedBy ? `PAUSED by ${snap.pausedBy}` : 'PAUSED';
      }

      // scoreboard
      renderScoreboard(snap.players);
      updateAbilityHud(snap.players);

      // gameover overlay
      if (snap.phase === 'gameover') {
        gameOverOverlay.classList.remove('hidden');
        const winners = (snap.events || []).find(e => e.kind === 'gameover')?.winners
          || snap.events?.winners || null;

        // winners may arrive in events list; also handle by scanning snap.events
        const e = (snap.events || []).find(x => x.kind === 'gameover');
        const winArr = e?.winners || [];
        if (winArr.length === 0) {
          gameOverTitle.textContent = 'Game Over';
          gameOverText.textContent = 'No winner info.';
        } else if (winArr.length === 1) {
          gameOverTitle.textContent = `Winner: ${winArr[0].name}`;
          const reason = e?.reason ? ` (${e.reason})` : '';
          gameOverText.textContent = `Score: ${winArr[0].score}${reason}`;
        } else {
          gameOverTitle.textContent = 'Tie!';
          gameOverText.textContent = winArr.map(w => `${w.name} (${w.score})`).join(', ');
        }
      } else {
        gameOverOverlay.classList.add('hidden');
      }

      // start toast removed in favor of countdown
    },
    pushFeed,
    toggleMenu,
  };

  // Initialize: prefill room code from URL /room/ABCD
  const m = location.pathname.match(/^\/room\/([A-Za-z0-9]{3,8})/);
  if (m) roomInput.value = m[1].toUpperCase();

  // Character selection handling
  // Legacy selection checks removed (handled by generic listeners above)

  // Also allow auto-join if name is already filled and url has code (optional)
  show('join');

  // default selection REMOVED - user must choose
  // setSelection('trump');

  // Verify selection in Create/Join
  function getSelectedChar() {
    return window._lastSelection?.char || null;
  }

  // Ask server for the representative images per-character and set them on the cards
  fetch('/img-assign').then(r => r.json()).then(map => {
    if (!map) return;
    if (map.trump && imgTrump) imgTrump.src = `/assets/img/${map.trump}`;
    if (map.putin && imgPutin) imgPutin.src = `/assets/img/${map.putin}`;
    if (map.musk && imgMusk) imgMusk.src = `/assets/img/${map.musk}`;
  }).catch(() => { });

  // Start render loop
  setTimeout(() => window.Render?.renderFrame?.(), 0);

  // Small UX: beep on first "started" announcement
  const origPushFeed = pushFeed;
  window.AppUI.pushFeed = (msg) => {
    origPushFeed(msg);
    // removed automatic start toast from here to avoid duplicate if we rely on countdown
  };

  // triggerCountdown removed in favor of server state handling
})();
