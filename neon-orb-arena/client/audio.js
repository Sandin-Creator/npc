(() => {
  const audio = {
    ctx: null,
    unlocked: false,
    ensure() {
      if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      return this.ctx;
    },
    unlock() {
      const ctx = this.ensure();
      if (ctx.state === 'suspended') ctx.resume();
      this.unlocked = true;
    },
    tone(freq = 440, dur = 0.08, type = 'sine', gain = 0.08) {
      if (!this.unlocked) return;
      const ctx = this.ensure();
      const t0 = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      g.gain.value = 0.0001;
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t0);
      g.gain.exponentialRampToValueAtTime(gain, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.stop(t0 + dur + 0.02);
    },
    beep3() {
      this.tone(740, 0.06, 'sine', 0.09);
      setTimeout(() => this.tone(740, 0.06, 'sine', 0.09), 120);
      setTimeout(() => this.tone(940, 0.08, 'sine', 0.10), 260);
    },
    pickup() { this.tone(1000, 0.05, 'triangle', 0.08); },
    hit() { this.tone(180, 0.08, 'square', 0.07); },
    win() { this.tone(520, 0.10, 'sine', 0.10); setTimeout(()=>this.tone(820,0.12,'sine',0.10),120); },
  };

  window.AudioFX = audio;
})();
