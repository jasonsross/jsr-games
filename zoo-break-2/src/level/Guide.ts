import type { Ground } from './Ground';
import type { P } from './layout';
import type { Picture } from './LevelHud';
import { Nav } from './Nav';

/** What to do next. */
export interface Goal {
  p: Picture;
  at: P;
  /** How high up it is, for the marker over it. */
  y: number;
  /** Somewhere a few steps along the way there, going round whatever is in between. */
  way: P;
  /** The rock to climb for it, or -1. */
  climb: number;
  /** Someone has to swim to get there. */
  swim: boolean;
}

interface Who {
  pos: P;
  swims: boolean;
  /** The rock they're standing on, or -1. */
  rock: number;
  got: readonly boolean[];
  /** The lever is still to be pulled. */
  lever: P | null;
  /** One of the animals you have can swim. */
  swimmer: boolean;
}

/** Works out what to do next, and the way to walk there. */
export class Guide {
  readonly walking: Nav;
  readonly swimming: Nav;
  private readonly fields = new Map<string, Float32Array>();
  /** The rock each key is on, or -1. */
  private readonly rocks: number[];
  private last = -1;

  constructor(private readonly ground: Ground, private readonly keys: readonly P[], private readonly exit: P) {
    this.walking = new Nav(ground, 0.47);
    this.swimming = new Nav(ground, 0.47, true);
    this.rocks = keys.map((k) => ground.climbs.findIndex((c) => c.rock.contains(k.x, k.z)));
    // Worked out now, so nothing has to stop and think during play.
    for (const to of [...keys.map((_, i) => this.foot(i)), ...ground.climbs.map((c) => c.foot), exit]) for (const swims of [false, true]) this.field(to, swims);
  }

  /** Where to walk to for this key: the key, or the ropes below it. */
  private foot(key: number): P {
    return this.rocks[key] >= 0 ? this.ground.climbs[this.rocks[key]].foot : this.keys[key];
  }

  private field(to: P, swims: boolean): Float32Array {
    const id = `${to.x},${to.z},${swims}`;
    if (!this.fields.has(id)) this.fields.set(id, (swims ? this.swimming : this.walking).distances(to));
    return this.fields.get(id)!;
  }

  /** How far it is, and whether someone must swim. A way on foot always beats one through the water. */
  private route(who: Who, from: P, to: P): { far: number; swim: boolean } {
    if (!who.swims) {
      const far = this.walking.from(from, this.field(to, false));
      if (far < Infinity) return { far, swim: false };
      if (!who.swimmer) return { far, swim: false };
    }
    const far = this.swimming.from(from, this.field(to, true));
    return { far: who.swims ? far : far + 1000, swim: true };
  }

  forget(): void {
    this.last = -1;
  }

  next(who: Who): Goal {
    const { climbs } = this.ground;
    const here = who.rock >= 0 ? climbs[who.rock] : null;
    const straight = { climb: -1, swim: false };
    if (here) {
      if (who.lever && here.rock.contains(who.lever.x, who.lever.z)) return { p: 'lever', at: who.lever, y: here.height + 1.2, way: who.lever, ...straight };
      const key = this.keys.findIndex((_, i) => !who.got[i] && this.rocks[i] === who.rock);
      if (key >= 0) return { p: 'key', at: this.keys[key], y: here.height + 1.6, way: this.keys[key], ...straight };
    }
    const from = here ? here.foot : who.pos;
    // The nearest key by walking. Keep to one until another is clearly nearer, so the pointer doesn't swing to and fro.
    const far = this.keys.map((_, i) => (who.got[i] ? Infinity : this.route(who, from, this.foot(i)).far));
    let key = far.reduce((best, d, i) => (d < (far[best] ?? Infinity) ? i : best), -1);
    if (key >= 0 && this.last >= 0 && far[this.last] < far[key] + 4) key = this.last;
    // Squeezed in somewhere odd, with no way worked out: carry on as before.
    if (key < 0 && !who.lever) key = this.last >= 0 && !who.got[this.last] ? this.last : who.got.indexOf(false);
    this.last = key;
    const climb = key >= 0 ? this.rocks[key] : who.lever ? climbs.findIndex((c) => c.rock.contains(who.lever!.x, who.lever!.z)) : -1;
    const p: Picture = key >= 0 ? 'key' : who.lever ? 'lighthouse' : 'gate';
    // Nothing left up here: to the ropes, then down them.
    if (here) {
      const { foot, top } = here;
      const there = Math.hypot(who.pos.x - top.x, who.pos.z - top.z) < 0.5;
      return { p, at: { x: top.x + (foot.x - top.x) * 0.35, z: top.z + (foot.z - top.z) * 0.35 }, y: here.height + 0.3, way: there ? foot : top, ...straight };
    }
    const to = climb >= 0 ? climbs[climb].foot : key >= 0 ? this.keys[key] : this.exit;
    const { swim } = this.route(who, from, to);
    const way = (swim ? this.swimming : this.walking).next(from, to, this.field(to, swim));
    if (climb < 0) return { p, at: to, y: key >= 0 ? this.ground.height(to.x, to.z) + 1.6 : 2.2, way, climb, swim };
    const { foot, top, height } = climbs[climb];
    return { p, at: { x: foot.x + (top.x - foot.x) * 0.4, z: foot.z + (top.z - foot.z) * 0.4 }, y: height * 0.8, way, climb, swim };
  }
}
