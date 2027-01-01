/**
 * Every sound of a level. Animals and people are recordings, cut by art/sounds/make.py; the rest is made on the spot from
 * simple waves and hiss. Listen to them in sounds.html.
 */

export type Animal = 'monkey' | 'penguin' | 'otter' | 'sea_lion' | 'puffin';
export type Person = 'man' | 'woman';
export type Surface = 'sand' | 'grass' | 'snow' | 'wood' | 'stone';
type Path = readonly (readonly [seconds: number, hz: number])[];
/** How loud, from left (-1) to right (1), and how much higher than usual. */
export interface From {
  vol?: number;
  pan?: number;
  pitch?: number;
}

/** How many recordings there are of each voice. Sea lions and puffins stay quiet until there's a good one of them. */
const TAKES = { monkey: 3, penguin: 3, otter: 3, hey_man: 2, hey_woman: 1, hm_man: 1, hm_woman: 1, whoa_man: 1, whoa_woman: 1 };
type Voice = keyof typeof TAKES;
export const speaks = (who: Animal): who is Animal & Voice => who in TAKES;

const VOLUME = { monkey: 0.42, penguin: 0.34, otter: 0.34 } as Record<Voice, number>;

/** Turns everything up together. */
const LOUD = 3.2;

export class Sounds {
  private ctx: BaseAudioContext | null = null;
  private out!: GainNode;
  private hiss!: AudioBuffer;
  private volume = 0.7;
  private woken = 0;
  private readonly takes = new Map<string, AudioBuffer>();
  private readonly lastTake = new Map<Voice, number>();

  /** Fetches the recordings. A voice that fails to load is just silent. */
  async load(): Promise<void> {
    // Unpacking them needs no touch first, unlike playing them.
    const unpack = new OfflineAudioContext(1, 1, 44100);
    await Promise.all(Object.entries(TAKES).flatMap(([v, n]) => Array.from({ length: n }, async (_, i) => {
      const name = `${v}_${i + 1}`;
      try {
        const r = await fetch(`./sounds/${name}.mp3`);
        if (r.ok) this.takes.set(name, await unpack.decodeAudioData(await r.arrayBuffer()));
      } catch { /* silent */ }
    })));
  }

  /** Plays a recording: never the same one twice running, and each time a touch higher or lower, as a real voice is. */
  private say(v: Voice, from: From, vol: number, take?: number): void {
    const p = this.place(from);
    if (!p) return;
    const n = TAKES[v];
    const last = this.lastTake.get(v) ?? -1;
    const i = take ?? (n < 2 ? 0 : last < 0 ? Math.floor(Math.random() * n) : (last + 1 + Math.floor(Math.random() * (n - 1))) % n);
    const buffer = this.takes.get(`${v}_${i + 1}`);
    if (!buffer) return;
    this.lastTake.set(v, i);
    const s = p.ctx.createBufferSource();
    const g = p.ctx.createGain();
    s.buffer = buffer;
    s.playbackRate.value = (from.pitch ?? 1) * (0.97 + Math.random() * 0.06);
    g.gain.value = vol;
    s.connect(g).connect(p.to);
    s.start(p.t);
  }

  setSettings(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    if (this.ctx) this.out.gain.value = this.volume * LOUD;
  }

  /** Browsers allow sound only after a touch or a key. */
  unlock(): void {
    if (!this.ctx) this.use(new AudioContext());
    const live = this.ctx as AudioContext;
    this.woken = performance.now();
    if (live.state === 'suspended') live.resume?.().catch(() => {});
  }

  use(ctx: BaseAudioContext): void {
    this.ctx = ctx;
    this.out = ctx.createGain();
    this.out.gain.value = this.volume * LOUD;
    // Many sounds at once never get harsh.
    const soft = ctx.createDynamicsCompressor();
    soft.threshold.value = -14;
    soft.ratio.value = 5;
    this.out.connect(soft).connect(ctx.destination);
    this.hiss = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.hiss.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  /** Where one sound goes. Null while there's no sound yet. */
  private place(f: From): { ctx: BaseAudioContext; to: AudioNode; t: number } | null {
    const vol = f.vol ?? 1;
    // Asleep, and not just being woken: sounds would pile up and all come out at once later.
    if (!this.ctx || vol < 0.02 || ('close' in this.ctx && this.ctx.state !== 'running' && performance.now() - this.woken > 500)) return null;
    const g = this.ctx.createGain();
    g.gain.value = vol;
    const pan = this.ctx.createStereoPanner();
    pan.pan.value = f.pan ?? 0;
    g.connect(pan).connect(this.out);
    return { ctx: this.ctx, to: g, t: this.ctx.currentTime + 0.005 };
  }

  private static follow(p: AudioParam, t: number, path: Path, times = 1): void {
    path.forEach(([at, hz], i) => (i ? p.exponentialRampToValueAtTime(hz * times, t + at) : p.setValueAtTime(hz * times, t + at)));
  }

  /** Swells to `peak`, holds, and dies away by `dur`. */
  private static swell(g: GainNode, t: number, dur: number, peak: number, attack: number, hold = 0): void {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    if (hold) g.gain.setValueAtTime(peak, t + attack + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }

  private tone(p: NonNullable<ReturnType<Sounds['place']>>, delay: number, dur: number, hz: Path, vol: number, type: OscillatorType = 'sine', attack = 0.008): void {
    const t = p.t + delay;
    const o = p.ctx.createOscillator();
    const g = p.ctx.createGain();
    o.type = type;
    Sounds.follow(o.frequency, t, hz);
    Sounds.swell(g, t, dur, vol, attack);
    o.connect(g).connect(p.to);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  /** Hiss through a moving filter: wind, water, cloth, sand. */
  private puff(p: NonNullable<ReturnType<Sounds['place']>>, delay: number, dur: number, hz: Path, vol: number, type: BiquadFilterType = 'bandpass', q = 1, attack = 0.01): void {
    const t = p.t + delay;
    const s = p.ctx.createBufferSource();
    const f = p.ctx.createBiquadFilter();
    const g = p.ctx.createGain();
    s.buffer = this.hiss;
    f.type = type;
    f.Q.value = q;
    Sounds.follow(f.frequency, t, hz);
    Sounds.swell(g, t, dur, vol, attack);
    s.connect(f).connect(g).connect(p.to);
    s.start(t, Math.random() * 1.2, dur + 0.02);
  }

  /**
   * A throat: a buzz at the voice's own pitch, shaped by the mouth. `mouth` is where it rings, each as a path and a
   * loudness: an open "ah" rings high, a round "oo" low. `growl` shakes it so many times a second.
   */
  private voice(p: NonNullable<ReturnType<Sounds['place']>>, delay: number, dur: number, pitch: Path, mouth: (readonly [Path, number])[], vol: number, o: { growl?: readonly [hz: number, depth: number]; type?: OscillatorType; attack?: number; hold?: number; times?: number } = {}): void {
    const t = p.t + delay;
    const times = o.times ?? 1;
    const buzz = p.ctx.createOscillator();
    buzz.type = o.type ?? 'sawtooth';
    Sounds.follow(buzz.frequency, t, pitch, times);
    const env = p.ctx.createGain();
    Sounds.swell(env, t, dur, vol, o.attack ?? 0.025, o.hold ?? dur * 0.45);
    for (const [path, loud] of mouth) {
      const f = p.ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.Q.value = 5;
      Sounds.follow(f.frequency, t, path, Math.sqrt(times));
      const g = p.ctx.createGain();
      g.gain.value = loud;
      buzz.connect(f).connect(g).connect(env);
    }
    // A little of the plain voice, for warmth
    const low = p.ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = pitch[0][1] * times * 1.5;
    const lowGain = p.ctx.createGain();
    lowGain.gain.value = 0.35;
    buzz.connect(low).connect(lowGain).connect(env);
    let last: AudioNode = env;
    if (o.growl) {
      const shake = p.ctx.createOscillator();
      const depth = p.ctx.createGain();
      const body = p.ctx.createGain();
      shake.frequency.value = o.growl[0];
      depth.gain.value = o.growl[1] / 2;
      body.gain.value = 1 - o.growl[1] / 2;
      shake.connect(depth).connect(body.gain);
      shake.start(t);
      shake.stop(t + dur + 0.05);
      last = env.connect(body);
    }
    last.connect(p.to);
    buzz.start(t);
    buzz.stop(t + dur + 0.05);
  }

  // --- Animals ---

  call(who: Animal, from: From = {}, take?: number): void {
    // The monkey's other two are for choosing between, in sounds.html.
    if (speaks(who)) this.say(who, from, VOLUME[who], take ?? (who === 'monkey' ? 0 : undefined));
  }

  // --- The player ---

  step(on: Surface, from: From = {}): void {
    const p = this.place({ ...from, vol: (from.vol ?? 1) * (1.5 + Math.random() * 0.6) });
    if (!p) return;
    const j = 0.88 + Math.random() * 0.24;
    if (on === 'sand') this.puff(p, 0, 0.09, [[0, 1100 * j], [0.09, 500]], 0.1, 'lowpass', 0.5, 0.015);
    else if (on === 'grass') this.puff(p, 0, 0.08, [[0, 3200 * j], [0.08, 2200]], 0.05, 'bandpass', 0.8, 0.02);
    else if (on === 'snow') {
      // Crunching: a few grains giving way one after the other
      for (let i = 0; i < 4; i++) this.puff(p, i * 0.022 + Math.random() * 0.01, 0.035, [[0, (1400 + Math.random() * 1800) * j]], 0.11, 'bandpass', 2.5, 0.004);
    } else if (on === 'wood') {
      this.tone(p, 0, 0.09, [[0, 210 * j], [0.09, 135]], 0.17, 'sine', 0.003);
      this.tone(p, 0, 0.035, [[0, 530 * j]], 0.05, 'triangle', 0.002);
    } else {
      this.puff(p, 0, 0.035, [[0, 2300 * j]], 0.09, 'bandpass', 3, 0.002);
      this.tone(p, 0, 0.04, [[0, 340 * j], [0.04, 240]], 0.05, 'sine', 0.002);
    }
  }

  private bubbles(p: NonNullable<ReturnType<Sounds['place']>>, n: number, over: number, vol: number): void {
    for (let i = 0; i < n; i++) {
      const hz = 380 + Math.random() * 700;
      this.tone(p, 0.05 + Math.random() * over, 0.07, [[0, hz], [0.07, hz * 1.7]], vol, 'sine', 0.01);
    }
  }

  /** `size`: 1 for jumping in, less for a dive far away. */
  splash(from: From = {}): void {
    const p = this.place(from);
    if (!p) return;
    this.puff(p, 0, 0.16, [[0, 500], [0.05, 1800], [0.16, 900]], 0.42, 'lowpass', 0.5, 0.008);
    this.puff(p, 0.05, 0.6, [[0, 3600], [0.6, 900]], 0.17, 'bandpass', 0.6, 0.05);
    this.bubbles(p, 7, 0.45, 0.07);
  }
  paddle(from: From = {}): void {
    const p = this.place(from);
    if (!p) return;
    this.puff(p, 0, 0.26, [[0, 420], [0.1, 950], [0.26, 480]], 0.2, 'bandpass', 0.9, 0.07);
    this.bubbles(p, 2, 0.18, 0.035);
  }
  slide(): void {
    const p = this.place({});
    if (p) this.puff(p, 0, 0.7, [[0, 380], [0.18, 1700], [0.7, 420]], 0.42, 'bandpass', 1.1, 0.08);
  }
  /** Changing places with a friend: leaves rustle, then whoever it is speaks up. */
  swap(to: Animal): void {
    const p = this.place({});
    if (!p) return;
    for (let i = 0; i < 4; i++) this.puff(p, i * 0.04, 0.09, [[0, 2600 + Math.random() * 1800]], 0.08, 'bandpass', 0.9, 0.015);
    setTimeout(() => this.call(to, { vol: 0.8 }, 0), 130);
  }
  peel(): void {
    const p = this.place({});
    if (!p) return;
    this.tone(p, 0, 0.1, [[0, 360], [0.1, 190]], 0.2);
    this.puff(p, 0.05, 0.07, [[0, 900]], 0.1, 'lowpass');
  }

  // --- Keepers ---

  /** "Huh?" */
  hm(who: Person, from: From = {}): void {
    this.say(`hm_${who}`, from, 0.4);
  }
  hey(who: Person, from: From = {}): void {
    this.say(`hey_${who}`, from, 0.46);
  }
  net(from: From = {}): void {
    const p = this.place(from);
    if (p) this.puff(p, 0, 0.3, [[0, 450], [0.16, 2300], [0.3, 700]], 0.42, 'bandpass', 1.4, 0.1);
  }
  /** A cry, a slide whistle up and down, then a bump. */
  whoops(who: Person, from: From = {}): void {
    this.say(`whoa_${who}`, from, 0.42);
    const p = this.place(from);
    if (!p) return;
    this.tone(p, 0, 0.3, [[0, 520], [0.24, 1500]], 0.16, 'sine', 0.03);
    this.tone(p, 0.26, 0.42, [[0, 1500], [0.4, 260]], 0.17, 'sine', 0.02);
    this.tone(p, 0.68, 0.16, [[0, 150], [0.16, 65]], 0.5, 'sine', 0.004);
    this.puff(p, 0.68, 0.1, [[0, 420]], 0.25, 'lowpass');
  }

  // --- Moments ---

  caught(): void {
    const p = this.place({});
    if (!p) return;
    this.puff(p, 0, 0.16, [[0, 1500], [0.16, 500]], 0.25);
    for (const [i, at] of [0.06, 0.24].entries()) this.tone(p, at, 0.2, [[0, 330 - i * 70], [0.2, 190 - i * 50]], 0.22, 'triangle', 0.01);
  }
  /** A tap in the net: pops that climb as you get nearer to free (`part` from 0 to 1). */
  wriggle(part: number): void {
    const p = this.place({});
    if (p) this.tone(p, 0, 0.1, [[0, 320 + part * 330], [0.1, 470 + part * 500]], 0.2);
  }
  escape(): void {
    const p = this.place({});
    if (!p) return;
    this.puff(p, 0, 0.25, [[0, 600], [0.25, 2400]], 0.18);
    [523, 659, 784].forEach((hz, i) => this.bell(p, 0.05 + i * 0.07, hz, 0.14));
  }
  private bell(p: NonNullable<ReturnType<Sounds['place']>>, delay: number, hz: number, vol: number, dur = 0.6): void {
    this.tone(p, delay, dur, [[0, hz]], vol, 'sine', 0.004);
    this.tone(p, delay, dur * 0.35, [[0, hz * 3.98]], vol * 0.3, 'sine', 0.002);
  }
  /** `n`: 1 for the first key. Each one sounds higher than the last. */
  key(n: number): void {
    const p = this.place({});
    if (!p) return;
    const root = [523.25, 587.33, 659.25, 783.99][Math.min(3, n - 1)];
    [1, 1.25, 1.5, 2].forEach((k, i) => this.bell(p, i * 0.075, root * k, 0.17, i === 3 ? 0.9 : 0.5));
  }
  lever(): void {
    const p = this.place({});
    if (!p) return;
    this.tone(p, 0, 0.13, [[0, 190], [0.13, 75]], 0.55, 'sine', 0.003);
    this.puff(p, 0, 0.05, [[0, 1900]], 0.25, 'bandpass', 2, 0.002);
    for (const hz of [612, 1017]) this.tone(p, 0.005, 0.3, [[0, hz]], 0.06, 'sine', 0.002);
  }
  /** An old wooden gate. */
  creak(from: From = {}): void {
    const p = this.place(from);
    if (!p) return;
    this.voice(p, 0, 0.85, [[0, 52], [0.3, 92], [0.55, 70], [0.85, 110]], [[[[0, 760], [0.3, 1250], [0.55, 980], [0.85, 1500]], 1], [[[0, 2100]], 0.4]], 0.34, { attack: 0.1 });
    this.tone(p, 0.9, 0.12, [[0, 170], [0.12, 90]], 0.3, 'sine', 0.003);
  }
  win(): void {
    const p = this.place({});
    if (!p) return;
    const beat = 0.15;
    const tune: [number, number][] = [[0, 523.25], [1, 659.25], [2, 783.99], [3, 1046.5], [5, 880], [6, 1046.5], [7, 1174.66], [8, 1318.5]];
    for (const [at, hz] of tune) this.bell(p, at * beat, hz, 0.19, at === 8 ? 1.6 : 0.5);
    for (const [at, hz] of [[0, 130.8], [3, 164.8], [5, 174.6], [7, 196], [8, 130.8]]) this.tone(p, at * beat, 0.4, [[0, hz]], 0.25, 'triangle', 0.006);
    for (const hz of [783.99, 1046.5]) this.bell(p, 8 * beat, hz, 0.1, 1.6);
  }
}
