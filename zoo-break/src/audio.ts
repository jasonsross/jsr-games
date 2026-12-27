/**
 * Zero-asset Web Audio procedural SFX synthesizer for Zoo Break.
 * Unlocks cleanly on first user gesture and respects mute toggle.
 */
export class SoundFX {
  private ctx: AudioContext | null = null;
  muted = false;

  private ensureCtx(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctor) this.ctx = new Ctor();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    endFreq: number,
    dur: number,
    type: OscillatorType = 'triangle',
    gainVal = 0.14,
    delay = 0
  ): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + dur);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(gainVal, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  playAlert(): void {
    this.tone(520, 780, 0.11, 'triangle', 0.14);
    this.tone(780, 960, 0.12, 'triangle', 0.12, 0.09);
  }

  playSuspicious(): void {
    this.tone(340, 450, 0.1, 'sine', 0.11);
    this.tone(440, 520, 0.11, 'sine', 0.09, 0.08);
  }

  playNetSwipe(): void {
    this.tone(560, 170, 0.14, 'triangle', 0.13);
  }

  playNetMiss(): void {
    this.tone(190, 90, 0.12, 'sine', 0.11);
  }

  playNetCapture(): void {
    this.tone(320, 120, 0.18, 'sawtooth', 0.12);
    this.tone(180, 95, 0.22, 'triangle', 0.16, 0.05);
  }

  playBreakFreeTap(): void {
    this.tone(260, 380, 0.07, 'triangle', 0.12);
  }

  playBreakFreePop(): void {
    this.tone(360, 720, 0.12, 'sine', 0.16);
    this.tone(540, 960, 0.16, 'triangle', 0.14, 0.07);
  }

  playDash(): void {
    this.tone(300, 620, 0.14, 'sine', 0.11);
  }

  playItemPickup(): void {
    this.tone(440, 660, 0.1, 'triangle', 0.13);
    this.tone(660, 880, 0.12, 'sine', 0.12, 0.08);
  }

  playBoxToggle(): void {
    this.tone(240, 160, 0.1, 'square', 0.07);
  }

  playKeyPickup(): void {
    this.tone(659, 659, 0.1, 'sine', 0.14, 0);
    this.tone(880, 880, 0.11, 'sine', 0.14, 0.08);
    this.tone(1174, 1318, 0.22, 'triangle', 0.15, 0.16);
  }

  playVictory(): void {
    [523, 659, 784, 1046].forEach((f, i) => {
      this.tone(f, f * 1.02, 0.2, 'triangle', 0.14, i * 0.1);
    });
  }

  playSlip(): void {
    this.tone(760, 210, 0.22, 'sine', 0.14);
    this.tone(240, 620, 0.14, 'triangle', 0.1, 0.14);
  }

  playWhoopee(): void {
    this.tone(160, 72, 0.32, 'sawtooth', 0.13);
    this.tone(110, 62, 0.24, 'square', 0.08, 0.08);
  }

  playDuck(): void {
    this.tone(540, 420, 0.09, 'sawtooth', 0.1);
    this.tone(500, 380, 0.11, 'sawtooth', 0.09, 0.11);
  }

  playAirhorn(): void {
    this.tone(420, 415, 0.36, 'sawtooth', 0.14);
    this.tone(528, 524, 0.36, 'sawtooth', 0.12);
    this.tone(630, 625, 0.34, 'square', 0.07);
  }

  playBonk(): void {
    this.tone(240, 95, 0.16, 'triangle', 0.18);
    this.tone(480, 260, 0.12, 'sine', 0.11, 0.04);
  }

  playSmoke(): void {
    this.tone(320, 90, 0.28, 'sine', 0.11);
    this.tone(180, 60, 0.34, 'triangle', 0.09, 0.04);
  }

  playCheer(): void {
    this.tone(587, 784, 0.12, 'triangle', 0.09);
    this.tone(784, 1046, 0.14, 'sine', 0.09, 0.08);
  }

  playDefeat(): void {
    this.tone(360, 260, 0.18, 'sawtooth', 0.1, 0);
    this.tone(240, 150, 0.3, 'sawtooth', 0.1, 0.16);
  }
}
