class BioFlyAudioEngine {
  private ctx: AudioContext | null = null;
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  public playFlap() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(560, now + 0.09);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.12);
    } catch {
      // ignore blocked audio
    }
  }

  public playScore() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.setValueAtTime(880, now + 0.06);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.16);
    } catch {
      // ignore
    }
  }

  public playGateCorrect() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + i * 0.065);
        gain.gain.setValueAtTime(0.08, now + i * 0.065);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.065 + 0.22);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.065);
        osc.stop(now + i * 0.065 + 0.24);
      });
    } catch {
      // ignore
    }
  }

  public playGameOver() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(92, now + 0.34);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.38);
    } catch {
      // ignore
    }
  }

  public playSnakeTurn(stepIdx = 0) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      const pitchJitter = 1 + ((stepIdx % 5) - 2) * 0.03;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(220 * pitchJitter, now);
      osc.frequency.exponentialRampToValueAtTime(340 * pitchJitter, now + 0.045);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(950, now);
      gain.gain.setValueAtTime(0.038, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.06);
    } catch {
      // ignore
    }
  }

  public playSnakeMouthOpen() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(380, now);
      osc.frequency.exponentialRampToValueAtTime(590, now + 0.08);
      gain.gain.setValueAtTime(0.032, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.1);
    } catch {
      // ignore
    }
  }

  public playSnakeEat(comboCount = 1) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const pitchLift = Math.min(1.35, 1 + (comboCount % 5) * 0.05);

      // Layer 1: juicy liquid swallow pop
      const pop = ctx.createOscillator();
      const popGain = ctx.createGain();
      pop.type = 'sine';
      pop.frequency.setValueAtTime(290 * pitchLift, now);
      pop.frequency.exponentialRampToValueAtTime(790 * pitchLift, now + 0.09);
      popGain.gain.setValueAtTime(0.11, now);
      popGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      pop.connect(popGain);
      popGain.connect(ctx.destination);
      pop.start(now);
      pop.stop(now + 0.13);

      // Layer 2: sparkling Erlenmeyer harmonic chime
      [587.33, 880, 1174.66].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq * pitchLift, now + 0.03 + i * 0.045);
        gain.gain.setValueAtTime(0.075, now + 0.03 + i * 0.045);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.03 + i * 0.045 + 0.18);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + 0.03 + i * 0.045);
        osc.stop(now + 0.03 + i * 0.045 + 0.2);
      });
    } catch {
      // ignore
    }
  }

  public playSnakeCrash() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;

      // Layer 1: punchy wall-impact thud
      const thud = ctx.createOscillator();
      const thudFilter = ctx.createBiquadFilter();
      const thudGain = ctx.createGain();
      thud.type = 'triangle';
      thud.frequency.setValueAtTime(165, now);
      thud.frequency.exponentialRampToValueAtTime(42, now + 0.18);
      thudFilter.type = 'lowpass';
      thudFilter.frequency.setValueAtTime(420, now);
      thudGain.gain.setValueAtTime(0.18, now);
      thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      thud.connect(thudFilter);
      thudFilter.connect(thudGain);
      thudGain.connect(ctx.destination);
      thud.start(now);
      thud.stop(now + 0.24);

      // Layer 2: cartoon dizzy wobble + descending K.O. notes
      const wobble = ctx.createOscillator();
      const wobbleLfo = ctx.createOscillator();
      const wobbleLfoGain = ctx.createGain();
      const wobbleGain = ctx.createGain();
      wobble.type = 'sawtooth';
      wobble.frequency.setValueAtTime(340, now + 0.04);
      wobble.frequency.exponentialRampToValueAtTime(115, now + 0.56);
      wobbleLfo.frequency.setValueAtTime(16, now + 0.04);
      wobbleLfoGain.gain.setValueAtTime(28, now + 0.04);
      wobbleLfo.connect(wobbleLfoGain);
      wobbleLfoGain.connect(wobble.frequency);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(950, now + 0.04);

      wobbleGain.gain.setValueAtTime(0.075, now + 0.04);
      wobbleGain.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
      wobble.connect(filter);
      filter.connect(wobbleGain);
      wobbleGain.connect(ctx.destination);

      wobbleLfo.start(now + 0.04);
      wobble.start(now + 0.04);
      wobbleLfo.stop(now + 0.6);
      wobble.stop(now + 0.6);
    } catch {
      // ignore
    }
  }

  public playSnakeCountdown(step: 3 | 2 | 1 | 'go') {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const freq =
        step === 3
          ? 523.25
          : step === 2
          ? 659.25
          : step === 1
          ? 783.99
          : 1046.5;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      if (step === 'go') {
        osc.frequency.exponentialRampToValueAtTime(freq * 1.25, now + 0.12);
      }
      gain.gain.setValueAtTime(step === 'go' ? 0.095 : 0.07, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + (step === 'go' ? 0.18 : 0.12));
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + (step === 'go' ? 0.2 : 0.13));
    } catch {
      // ignore
    }
  }
}

export const gameAudio = new BioFlyAudioEngine();
