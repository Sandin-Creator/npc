(() => {
  const keys = new Set();
  const input = { up: false, down: false, left: false, right: false };

  let zapArmed = true;

  function updateDirectional() {
    input.up = keys.has('ArrowUp');
    input.down = keys.has('ArrowDown');
    input.left = keys.has('ArrowLeft');
    input.right = keys.has('ArrowRight');
  }

  function onKeyDown(e) {
    if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) {
      if (e.key === 'Escape') document.activeElement.blur();
      return;
    }

    // unlock audio on first interaction
    window.AudioFX?.unlock?.();

    keys.add(e.code);
    updateDirectional();

    if (e.code === 'Space') {
      if (zapArmed) {
        zapArmed = false;
        window.Net?.sendInput?.(input, true);
      }
      e.preventDefault();
    }

    if (e.code === 'Escape') {
      window.AppUI?.toggleMenu?.();
      e.preventDefault();
    }
  }

  function onKeyUp(e) {
    keys.delete(e.code);
    updateDirectional();
    if (e.code === 'Space') zapArmed = true;
  }

  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('keyup', onKeyUp);

  // send directional input at fixed rate
  setInterval(() => {
    const s = window.Net?.state;
    if (!s?.socket) return;
    if (s.phase !== 'playing') return;
    // Block input during resume countdown (check if resumingUntil is future)
    if (s.resumingUntil && s.resumingUntil > s.tServer) return;

    window.Net.sendInput(input, false);
  }, 1000 / 30);

  window.Input = { input };
})();
