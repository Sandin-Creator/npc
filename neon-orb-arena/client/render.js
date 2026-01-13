(() => {
  const arena = () => document.getElementById('arena');
  const fpsEl = () => document.getElementById('fpsCounter');

  const colors = [
    'linear-gradient(135deg, rgba(124,92,255,.9), rgba(0,229,255,.55))',
    'linear-gradient(135deg, rgba(0,229,255,.9), rgba(255,255,255,.25))',
    'linear-gradient(135deg, rgba(255,77,109,.85), rgba(124,92,255,.40))',
    'linear-gradient(135deg, rgba(255,200,87,.85), rgba(0,229,255,.35))',
  ];

  const dom = {
    players: new Map(), // id -> el
    orbs: new Map(),    // id -> el
  };

  function ensurePlayer(id, name) {
    if (dom.players.has(id)) return dom.players.get(id);
    const el = document.createElement('div');
    el.className = 'player';
    el.dataset.id = id;

    const body = document.createElement('div');
    body.className = 'player-body';
    body.style.background = colors[dom.players.size % colors.length];
    el.appendChild(body);

    const label = document.createElement('div');
    label.className = 'name';
    label.textContent = name || 'Player';
    el.appendChild(label);

    const badge = document.createElement('div');
    badge.className = 'ability-badge';
    badge.textContent = '';
    el.appendChild(badge);

    arena().appendChild(el);
    dom.players.set(id, el);
    return el;
  }

  function ensureOrb(id) {
    if (dom.orbs.has(id)) return dom.orbs.get(id);
    const el = document.createElement('div');
    el.className = 'orb';
    el.dataset.id = id;
    arena().appendChild(el);
    dom.orbs.set(id, el);
    return el;
  }

  function pruneMissing(snapshot) {
    // Remove players not in snapshot
    const ids = new Set(Object.keys(snapshot.players || {}));
    for (const [id, el] of dom.players.entries()) {
      if (!ids.has(id)) {
        el.remove();
        dom.players.delete(id);
      }
    }

    // Remove orbs not in snapshot
    const orbIds = new Set((snapshot.orbs || []).map(o => String(o.id)));
    for (const [id, el] of dom.orbs.entries()) {
      if (!orbIds.has(id)) {
        el.remove();
        dom.orbs.delete(id);
      }
    }
  }

  function lerp(a, b, t) { return a + (b - a) * t; }
  function dist(a, b, c, d) { const dx = a - c, dy = b - d; return Math.sqrt(dx * dx + dy * dy); }

  function place(el, x, y, w = 0, h = 0, scale = 1) {
    // player and orb are centered; server coords are center
    const xx = x - w / 2;
    const yy = y - h / 2;
    el.style.transform = `translate3d(${xx}px, ${yy}px, 0)`;

    const body = el.querySelector('.player-body');
    if (body) {
      body.style.transform = `scale(${scale})`;
    }
  }

  function spawnFx(x, y) {
    const fx = document.createElement('div');
    fx.className = 'fx';
    fx.style.setProperty('--x', `${x}px`);
    fx.style.setProperty('--y', `${y}px`);
    fx.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    arena().appendChild(fx);
    setTimeout(() => fx.remove(), 220);
  }

  // render loop
  function renderFrame() {
    const s = window.Net?.state;
    if (!s || !s.snapA || !s.snapB) {
      requestAnimationFrame(renderFrame);
      return;
    }

    const A = s.snapA;
    const B = s.snapB;

    // interpolation factor based on server timestamps (clamped)
    const now = performance.now();
    const tA = A.tServer;
    const tB = B.tServer;
    const span = Math.max(20, tB - tA);
    // render slightly behind to allow interpolation
    const renderAt = Date.now() - 60;
    const alpha = Math.max(0, Math.min(1, (renderAt - tA) / span));

    pruneMissing(B);

    // players
    for (const [id, pb] of Object.entries(B.players || {})) {
      const pa = (A.players && A.players[id]) ? A.players[id] : pb;
      const x = lerp(pa.x, pb.x, alpha);
      const y = lerp(pa.y, pb.y, alpha);

      const el = ensurePlayer(id, pb.name);
      const body = el.querySelector('.player-body');

      const label = el.querySelector('.name');
      if (label && label.textContent !== pb.name) label.textContent = pb.name;
      // Set avatar image if available
      if (pb.avatar) {
        body.style.background = '';
        body.style.backgroundImage = `url(/assets/img/${pb.avatar})`;
      } else if (window.AvatarImages && window.AvatarImages.length) {
        // deterministically pick image from id
        const idx = Math.abs(Array.from(id).reduce((s, ch) => s + ch.charCodeAt(0), 0)) % window.AvatarImages.length;
        body.style.background = '';
        body.style.backgroundImage = `url(/assets/img/${window.AvatarImages[idx]})`;
      }

      // stunned visual
      if (pb.stunnedMs && pb.stunnedMs > 0) body.classList.add('stunned'); else body.classList.remove('stunned');

      // ability cooldown badge
      const badge = el.querySelector('.ability-badge');
      if (badge) {
        const cd = pb.abilityCdMs || 0;
        badge.textContent = cd > 0 ? `${Math.ceil(cd / 1000)}` : '';
      }

      // Buff Visuals & Timer
      const speedUntil = pb.speedBuffUntil || 0;
      const scoreUntil = pb.scoreBuffUntil || 0;
      const serverTime = B.tServer; // approx

      body.classList.remove('buff-speed', 'buff-score');
      let activeBuff = null;
      let remaining = 0;

      if (speedUntil > serverTime) {
        body.classList.add('buff-speed');
        activeBuff = 'red';
        remaining = speedUntil - serverTime;
      } else if (scoreUntil > serverTime) {
        body.classList.add('buff-score');
        activeBuff = 'blue';
        remaining = scoreUntil - serverTime;
      }

      // Buff Timer Bar
      let timer = el.querySelector('.buff-timer');
      if (activeBuff) {
        if (!timer) {
          timer = document.createElement('div');
          timer.className = 'buff-timer';
          const bar = document.createElement('div');
          bar.className = 'buff-timer-bar';
          timer.appendChild(bar);
          el.appendChild(timer);
        }
        const bar = timer.firstChild;
        bar.className = `buff-timer-bar ${activeBuff}`;
        const pct = Math.max(0, Math.min(100, (remaining / 10000) * 100)); // 10s duration hardcoded
        bar.style.transform = `scaleX(${pct / 100})`;
      } else if (timer) {
        timer.remove();
      }

      // Size Buff logic
      const sizeUntil = pb.sizeBuffUntil || 0;
      let scale = 1;
      if (sizeUntil > serverTime) {
        scale = 4.0; // Matches KIM_SIZE_MULT
      }

      place(el, x, y, 32, 32, scale);
    }

    // orbs (snap big teleports)
    const aOrbs = new Map((A.orbs || []).map(o => [String(o.id), o]));
    for (const ob of (B.orbs || [])) {
      const id = String(ob.id);
      const oa = aOrbs.get(id) || ob;

      let x = lerp(oa.x, ob.x, alpha);
      let y = lerp(oa.y, ob.y, alpha);

      // if respawn jump is big, snap
      if (dist(oa.x, oa.y, ob.x, ob.y) > 180) {
        x = ob.x; y = ob.y;
      }

      const el = ensureOrb(id);

      // Update class based on type
      el.className = 'orb'; // reset
      if (ob.type === 1) el.classList.add('super-red');
      else if (ob.type === 2) el.classList.add('super-blue');

      place(el, x, y, 16, 16);
    }

    // handle fx from events (only on fresh snapshot)
    if (s.events && s.events.length) {
      for (const e of s.events) {
        if (e.kind === 'zap' && e.hit) {
          const attacker = B.players?.[e.attackerId];
          if (attacker) spawnFx(attacker.x, attacker.y);
        }
      }
      // events are transient; clear so we don't replay fx at 60fps
      s.events = [];
    }

    requestAnimationFrame(renderFrame);
  }

  // FPS
  let lastTime = performance.now();
  let frames = 0;
  setInterval(() => {
    const t = performance.now();
    const fps = Math.round(frames * 1000 / (t - lastTime));
    const el = fpsEl();
    if (el) el.textContent = `FPS: ${fps}`;
    frames = 0;
    lastTime = t;
  }, 500);

  const origReq = requestAnimationFrame;
  window.requestAnimationFrame = (cb) => {
    origReq((t) => { frames++; cb(t); });
  };

  window.Render = { renderFrame };
})();
