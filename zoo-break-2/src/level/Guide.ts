import type { Ground } from './Ground';
import { distToSegment, type P } from './layout';
import type { Picture } from './LevelHud';
import { Nav } from './Nav';

/** What to do next. */
export interface Goal {
  p: Picture;
  at: P;
  /** How high up it is. */
  y: number;
  /** Somewhere a few steps along the way there, going round whatever is in between. */
  way: P;
  /** The thing itself, for the marker to point at: the key, the lever or the gate. */
  thing: P;
  high: number;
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

type Step = Omit<Goal, 'thing' | 'high'> & { key: number };

/** Works out what to do next, and the way to walk there. */
export class Guide {
  readonly walking: Nav;
  readonly swimming: Nav;
  private readonly fields = new Map<string, Float32Array>();
  /** The climbs that lead up to each key; none if it's on the ground. */
  private readonly ups: number[][];
  private last = -1;

  constructor(private readonly ground: Ground, private readonly keys: readonly P[], private readonly exit: P, private readonly inOrder = false) {
    this.walking = new Nav(ground, 0.47);
    this.swimming = new Nav(ground, 0.47, true);
    this.ups = keys.map((k) => {
      const on = ground.climbs.findIndex((c) => c.rock.contains(k.x, k.z));
      return on >= 0 ? ground.together(on) : [...(ground.overBridge(k.x, k.z)?.bridge.joins ?? [])];
    });
    // Worked out now, so nothing has to stop and think during play.
    for (const to of [...keys.filter((_, i) => !this.ups[i].length), ...ground.climbs.map((c) => c.foot), exit]) for (const swims of [false, true]) this.field(to, swims);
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

  /** The way along the top from here to a place up there: straight across a rock, and along the middle of a bridge. */
  private aloft(pos: P, to: P): P {
    const { bridges, climbs } = this.ground;
    const same = climbs.find((c) => c.rock.contains(pos.x, pos.z) && c.rock.contains(to.x, to.z));
    const bridge = bridges[0];
    if (same || !bridge) return to;
    const far = (p: P, q: P) => Math.hypot(p.x - q.x, p.z - q.z);
    const nearest = (p: P) => bridge.line.reduce((b, q, i) => (far(q, p) < far(bridge.line[b], p) ? i : b), 0);
    const [a, b] = [nearest(pos), nearest(to)];
    if (far(pos, bridge.line[a]) > 0.7) {
      // Round whatever stands in the middle of the rock, to where the bridge starts
      const rock = climbs.find((c) => c.rock.contains(pos.x, pos.z));
      const t = rock?.posts[0];
      const start = bridge.line[a];
      if (!t || far(t, start) < 0.1 || distToSegment(t.x, t.z, pos, start).d > t.r + 0.5) return start;
      const [from, goal] = [Math.atan2(pos.z - t.z, pos.x - t.x), Math.atan2(start.z - t.z, start.x - t.x)];
      const turn = Math.atan2(Math.sin(goal - from), Math.cos(goal - from));
      if (Math.abs(turn) < 0.5) return start;
      const r = t.r + 0.75;
      const on = from + Math.sign(turn) * 0.5;
      return { x: t.x + Math.cos(on) * r, z: t.z + Math.sin(on) * r };
    }
    return a === b ? to : bridge.line[Math.max(0, Math.min(bridge.line.length - 1, a + Math.sign(b - a) * Math.min(4, Math.abs(b - a))))];
  }

  next(who: Who): Goal {
    const { key, ...step } = this.step(who);
    const thing = key >= 0 ? this.keys[key] : who.lever ?? this.exit;
    return { ...step, thing, high: (this.ground.overBridge(thing.x, thing.z)?.y ?? this.ground.height(thing.x, thing.z)) + 1 };
  }

  private step(who: Who): Step {
    const { climbs } = this.ground;
    const here = who.rock >= 0 ? climbs[who.rock] : null;
    const straight = { climb: -1, swim: false };
    if (here) {
      if (who.lever && here.rock.contains(who.lever.x, who.lever.z)) return { p: 'lever', at: who.lever, y: here.height + 1.2, way: who.lever, key: -1, ...straight };
      const key = this.keys.findIndex((_, i) => !who.got[i] && this.ups[i].includes(who.rock));
      if (key >= 0) return { p: 'key', at: this.keys[key], y: here.height + 1.6, way: this.aloft(who.pos, this.keys[key]), key, ...straight };
    }
    // From up here, by whichever ropes are the shorter way; from the ground, the ropes nearest to where you are.
    const starts = here ? this.ground.together(who.rock) : [-1];
    const ways = this.keys.flatMap((_, key) => (who.got[key] || (this.inOrder && key !== who.got.indexOf(false)) ? [] : (this.ups[key].length ? this.ups[key] : [-1]).map((climb) => ({ key, climb }))));
    const options = starts.flatMap((down) => {
      const from = down >= 0 ? climbs[down].foot : who.pos;
      const extra = down >= 0 ? Math.hypot(climbs[down].top.x - who.pos.x, climbs[down].top.z - who.pos.z) : 0;
      return ways.map((w) => ({ ...w, down, far: extra + this.route(who, from, w.climb >= 0 ? climbs[w.climb].foot : this.keys[w.key]).far }));
    });
    // The nearest by walking. Keep to one key until another is clearly nearer, so the pointer doesn't swing to and fro.
    const pick = (o: typeof options) => o.reduce<(typeof options)[number] | null>((a, b) => (b.far < (a?.far ?? Infinity) ? b : a), null);
    let best = pick(options);
    const before = pick(options.filter((o) => o.key === this.last));
    if (best && before && before.far < best.far + 4) best = before;
    // Squeezed in somewhere odd, with no way worked out: carry on as before.
    if (!best && !who.lever && options.length) best = options.find((o) => o.key === this.last) ?? options[0];
    this.last = best?.key ?? -1;
    const key = this.last;
    const climb = best ? best.climb : who.lever ? climbs.findIndex((c) => c.rock.contains(who.lever!.x, who.lever!.z)) : -1;
    const p: Picture = best ? 'key' : who.lever ? 'lighthouse' : 'gate';
    const to = climb >= 0 ? climbs[climb].foot : key >= 0 ? this.keys[key] : this.exit;
    // Nothing left up here: to the ropes, then down them.
    if (here) {
      const down = best ? best.down : starts.reduce((a, b) => (this.route(who, climbs[b].foot, to).far < this.route(who, climbs[a].foot, to).far ? b : a));
      const { foot, top, height } = climbs[down];
      const there = Math.hypot(who.pos.x - top.x, who.pos.z - top.z) < 0.5;
      return { p, at: { x: top.x + (foot.x - top.x) * 0.35, z: top.z + (foot.z - top.z) * 0.35 }, y: height + 0.3, way: there ? foot : this.aloft(who.pos, top), key, ...straight };
    }
    const from = who.pos;
    const { swim } = this.route(who, from, to);
    const way = (swim ? this.swimming : this.walking).next(from, to, this.field(to, swim));
    if (climb < 0) return { p, at: to, y: key >= 0 ? this.ground.height(to.x, to.z) + 1.6 : 2.2, way, climb, swim, key };
    const { foot, top, height } = climbs[climb];
    return { p, at: { x: foot.x + (top.x - foot.x) * 0.4, z: foot.z + (top.z - foot.z) * 0.4 }, y: height * 0.8, way, climb, swim, key };
  }
}
