/**
 * Lightweight, kid-friendly Web Audio sound effects synthesizer.
 * Uses warm marimba/bell/whoosh tones with zero external audio downloads.
 */
export class SoundFX {
  private ctx: AudioContext | null = null;
  private volume = 0.7;
  private muted = false;

  setSettings(volume: number, muted: boolean): void {
    this.volume = Math.max(0, Math.min(1, volume));
    this.muted = muted;
  }

  unlock(): void {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private gainVal(mult: number): number {
    return this.muted ? 0 : this.volume * mult;
  }

  private tone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    gainMult: number,
    delay = 0
  ): void {
    if (this.muted || this.volume <= 0.001) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }

    const peak = this.gainVal(gainMult);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(peak, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playSwitch(): void {
    this.tone(420, 620, 0.11, 'sine', 0.18, 0);
    this.tone(620, 790, 0.12, 'triangle', 0.14, 0.06);
  }

  playRustle(): void {
    for (const at of [0, 0.05, 0.11]) this.tone(300 - at * 900, 170, 0.06, 'triangle', 0.13, at);
  }

  playPeelDrop(): void {
    this.tone(360, 220, 0.10, 'triangle', 0.22, 0);
    this.tone(540, 680, 0.09, 'sine', 0.15, 0.05);
  }

  playSlide(): void {
    this.tone(680, 320, 0.24, 'sine', 0.18, 0);
    this.tone(920, 480, 0.20, 'triangle', 0.10, 0.03);
  }

  playKeyPickup(): void {
    const notes = [587.3, 740.0, 880.0, 1174.7];
    notes.forEach((n, i) => this.tone(n, n * 1.01, 0.22, 'triangle', 0.20, i * 0.065));
  }

  playCurious(): void {
    this.tone(440, 560, 0.16, 'sine', 0.16, 0);
  }

  playChase(): void {
    this.tone(340, 520, 0.11, 'triangle', 0.20, 0);
    this.tone(520, 660, 0.14, 'triangle', 0.18, 0.09);
  }

  playSlipDizzy(): void {
    this.tone(720, 210, 0.26, 'sine', 0.24, 0);
    this.tone(240, 640, 0.22, 'triangle', 0.18, 0.14);
  }

  playNetEscape(): void {
    this.tone(310, 180, 0.18, 'triangle', 0.22, 0);
    this.tone(420, 520, 0.16, 'sine', 0.15, 0.12);
  }

  playGateOpen(): void {
    const chord = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    chord.forEach((n, i) => this.tone(n, n, 0.42, 'triangle', 0.18, i * 0.075));
  }
}
