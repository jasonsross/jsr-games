/**
 * Realistic acoustic Web Audio procedural SFX engine for Zoo Break.
 * Uses filtered noise bursts, formant filters, pea-whistle AM/FM modulation,
 * metallic overtones, and warm envelopes — zero external audio files required.
 */
export class SoundFX {
  private ctx: AudioContext | null = null;
  private noiseBuf: AudioBuffer | null = null;
  muted = false;

  private ensureCtx(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctor) this.ctx = new Ctor();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (this.ctx && !this.noiseBuf) {
      const len = Math.floor(this.ctx.sampleRate * 1.5);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuf = buf;
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    endFreq: number,
    dur: number,
    type: OscillatorType = 'triangle',
    gainVal = 0.14,
    delay = 0,
    filterFreq?: number
  ): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(25, freq), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(25, endFreq), now + dur);

    gain.gain.setValueAtTime(0.0008, now);
    gain.gain.linearRampToValueAtTime(gainVal, now + Math.min(0.014, dur * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);

    if (filterFreq) {
      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(filterFreq, now);
      osc.connect(filt);
      filt.connect(gain);
    } else {
      osc.connect(gain);
    }
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.03);
  }

  private noise(
    dur: number,
    filterType: BiquadFilterType,
    startFreq: number,
    endFreq: number,
    q: number,
    gainVal: number,
    delay = 0
  ): void {
    const ctx = this.ensureCtx();
    if (!ctx || !this.noiseBuf) return;
    const now = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;

    const filt = ctx.createBiquadFilter();
    filt.type = filterType;
    filt.Q.setValueAtTime(q, now);
    filt.frequency.setValueAtTime(Math.max(60, startFreq), now);
    filt.frequency.exponentialRampToValueAtTime(Math.max(60, endFreq), now + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0008, now);
    gain.gain.linearRampToValueAtTime(gainVal, now + Math.min(0.02, dur * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);

    src.connect(filt);
    filt.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + dur + 0.03);
  }

  /** Realistic metal zookeeper pea-whistle with rapid 38Hz trill + airy breath */
  playAlert(): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const dur = 0.26;
    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(2480, now);
    osc.frequency.linearRampToValueAtTime(2720, now + 0.06);
    osc.frequency.setValueAtTime(2680, now + dur);

    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(38, now);
    lfoGain.gain.setValueAtTime(165, now);
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.02);
    gain.gain.setValueAtTime(0.1, now + dur - 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    lfo.start(now);
    osc.stop(now + dur + 0.02);
    lfo.stop(now + dur + 0.02);

    // Breathy whistle air hiss
    this.noise(dur, 'bandpass', 2800, 2400, 3.2, 0.08, 0);
  }

  playSuspicious(): void {
    this.tone(320, 460, 0.12, 'sine', 0.09, 0, 900);
    this.tone(440, 560, 0.14, 'triangle', 0.07, 0.09, 1100);
  }

  /** Crisp pole-and-net air whoosh */
  playNetSwipe(): void {
    this.noise(0.18, 'bandpass', 1600, 340, 1.8, 0.22, 0);
    this.tone(360, 110, 0.12, 'triangle', 0.09, 0.02, 700);
  }

  /** Soft dull ground brush when net misses */
  playNetMiss(): void {
    this.noise(0.12, 'lowpass', 520, 180, 1.0, 0.12, 0);
    this.tone(140, 68, 0.1, 'sine', 0.09, 0);
  }

  /** Heavy net snare thump + rope/mesh rustle */
  playNetCapture(): void {
    this.tone(165, 52, 0.22, 'triangle', 0.24, 0, 380);
    this.noise(0.24, 'bandpass', 1200, 420, 1.4, 0.2, 0.02);
    this.noise(0.16, 'highpass', 2200, 1400, 1.0, 0.08, 0.04);
  }

  /** Rope tug / net rattle when shaking free */
  playBreakFreeTap(): void {
    this.noise(0.065, 'bandpass', 1500, 900, 2.2, 0.14, 0);
    this.tone(210, 290, 0.055, 'triangle', 0.1, 0, 800);
  }

  /** Crisp snap + burst when breaking out of the net */
  playBreakFreePop(): void {
    this.noise(0.14, 'highpass', 1800, 3600, 1.2, 0.16, 0);
    this.tone(280, 740, 0.13, 'triangle', 0.15, 0, 1800);
    this.tone(560, 1120, 0.16, 'sine', 0.12, 0.06);
  }

  /** Snappy footwork rush / breeze for dash, sprint, and slide */
  playDash(): void {
    this.noise(0.16, 'bandpass', 900, 2200, 1.5, 0.15, 0);
    this.tone(240, 520, 0.13, 'sine', 0.08, 0);
  }

  /** Tactile bright pop + warm chime for item pickup */
  playItemPickup(): void {
    this.tone(520, 780, 0.08, 'sine', 0.13, 0);
    this.tone(780, 1046, 0.13, 'triangle', 0.11, 0.055, 2400);
    this.noise(0.05, 'highpass', 3000, 4200, 1.0, 0.05, 0);
  }

  /** Crisp cardboard rustle / stealth toggle */
  playBoxToggle(): void {
    this.noise(0.11, 'bandpass', 1100, 580, 1.3, 0.16, 0);
    this.tone(180, 115, 0.08, 'triangle', 0.08, 0.01, 450);
  }

  /** Realistic brass key jingle with sparkling metallic overtones */
  playKeyPickup(): void {
    const chimes = [
      [2340, 0.14, 0],
      [3120, 0.16, 0.04],
      [4180, 0.18, 0.08],
      [2790, 0.22, 0.12],
      [3720, 0.26, 0.15],
    ];
    chimes.forEach(([f, dur, d]) => {
      this.tone(f, f * 0.992, dur, 'sine', 0.08, d);
    });
    this.noise(0.08, 'highpass', 4200, 5600, 2.0, 0.05, 0.02);
  }

  /** Warm triumphant acoustic marimba + brass chord fanfare */
  playVictory(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      const d = i * 0.1;
      this.tone(f, f * 1.005, 0.28, 'triangle', 0.13, d, 2200);
      this.tone(f * 2, f * 2, 0.16, 'sine', 0.045, d);
    });
    this.tone(523.25, 523.25, 0.45, 'sine', 0.08, 0.3);
    this.tone(783.99, 783.99, 0.45, 'sine', 0.07, 0.3);
  }

  /** Crisp banana slip slide-whistle + comedic soft thud */
  playSlip(): void {
    this.tone(420, 1420, 0.13, 'sine', 0.13, 0);
    this.tone(1420, 260, 0.19, 'sine', 0.12, 0.12);
    this.tone(145, 52, 0.16, 'triangle', 0.2, 0.26, 320);
    this.noise(0.1, 'lowpass', 420, 140, 1.0, 0.14, 0.26);
  }

  /** Realistic brassy fluttering whoopee cushion */
  playWhoopee(): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const dur = 0.38;
    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const filt = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(64, now + dur);

    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(28, now);
    lfoGain.gain.setValueAtTime(22, now);
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(420, now);
    filt.frequency.exponentialRampToValueAtTime(190, now + dur);
    filt.Q.setValueAtTime(2.6, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc.connect(filt);
    filt.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    lfo.start(now);
    osc.stop(now + dur + 0.02);
    lfo.stop(now + dur + 0.02);

    this.noise(dur * 0.85, 'bandpass', 540, 220, 1.8, 0.1, 0.02);
  }

  /** Realistic nasal formant-filtered rubber duck double-quack */
  playDuck(): void {
    const quack = (delay: number, baseF: number) => {
      const ctx = this.ensureCtx();
      if (!ctx) return;
      const now = ctx.currentTime + delay;
      const dur = 0.12;
      const osc = ctx.createOscillator();
      const f1 = ctx.createBiquadFilter();
      const f2 = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(baseF * 1.18, now);
      osc.frequency.exponentialRampToValueAtTime(baseF * 0.78, now + dur);

      f1.type = 'bandpass';
      f1.frequency.setValueAtTime(1350, now);
      f1.frequency.exponentialRampToValueAtTime(780, now + dur);
      f1.Q.setValueAtTime(4.2, now);

      f2.type = 'peaking';
      f2.frequency.setValueAtTime(2100, now);
      f2.gain.setValueAtTime(6, now);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.18, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

      osc.connect(f1);
      f1.connect(f2);
      f2.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    };
    quack(0, 390);
    quack(0.135, 360);
  }

  /** Rich brass stadium airhorn blast */
  playAirhorn(): void {
    const chord = [466.16, 554.37, 698.46, 932.33];
    chord.forEach((f, idx) => {
      this.tone(f * 0.96, f, 0.04, 'sawtooth', idx === 3 ? 0.045 : 0.09, 0, 2200);
      this.tone(f, f * 0.992, 0.36, 'sawtooth', idx === 3 ? 0.045 : 0.085, 0.035, 2100);
    });
    this.noise(0.36, 'bandpass', 1800, 1400, 2.0, 0.07, 0.02);
  }

  /** Hollow wooden knock / elephant bonk */
  playBonk(): void {
    this.tone(240, 72, 0.14, 'triangle', 0.24, 0, 520);
    this.tone(520, 290, 0.08, 'sine', 0.12, 0);
    this.noise(0.06, 'bandpass', 820, 320, 1.8, 0.14, 0);
  }

  /** Pressurized smoke canister pop + long airy steam hiss */
  playSmoke(): void {
    this.tone(210, 62, 0.09, 'triangle', 0.18, 0, 420);
    this.noise(0.55, 'bandpass', 2400, 680, 1.1, 0.22, 0.02);
    this.noise(0.45, 'highpass', 3200, 1800, 0.9, 0.08, 0.04);
  }

  /** Happy animal enclosure cheer chirp */
  playCheer(): void {
    this.tone(620, 880, 0.09, 'sine', 0.085, 0);
    this.tone(820, 1140, 0.12, 'triangle', 0.08, 0.075, 2200);
  }

  /** Muted trombone-style sad descending defeat cadence */
  playDefeat(): void {
    this.tone(330, 311, 0.2, 'sawtooth', 0.09, 0, 720);
    this.tone(293, 277, 0.2, 'sawtooth', 0.09, 0.2, 660);
    this.tone(261, 185, 0.42, 'sawtooth', 0.1, 0.4, 580);
  }
}
