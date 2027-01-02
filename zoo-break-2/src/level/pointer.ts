type Spot = readonly [number, number];
/** Something on the screen to keep clear of, such as a button. */
export interface Area {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface Marker {
  x: number;
  y: number;
  /** The arrow's angle in degrees: 0 is right, 90 is down. */
  turn: number;
}

/** How far the marker's middle stays from the edge of the screen, and from buttons. */
export const ROOM = 42;

const clear = (x: number, y: number, areas: readonly Area[]) => areas.every((a) => x <= a.left - ROOM || x >= a.right + ROOM || y <= a.top - ROOM || y >= a.bottom + ROOM);

/**
 * The marker for the next thing to get: at the edge of the screen, straight towards it. Nothing at all once the thing itself can be seen:
 * on the screen, and not under a button.
 *
 * `me`: where the animal is on the screen. `thing`: where the thing is, or null if it's behind the camera. `way`: the angle from one to
 * the other, in radians. `areas`: buttons, which it slides along the edge to keep clear of. `before`: where it was a moment ago, so that
 * it doesn't flicker, or hop from one side of a button to the other.
 */
export function markerAt(w: number, h: number, me: Spot, thing: Spot | null, way: number, areas: readonly Area[], before: Marker | null): Marker | null {
  // Well inside before it goes, and nearly off before it's back
  const edge = before ? 56 : 18;
  const covered = thing && areas.some((a) => thing[0] > a.left - 6 && thing[0] < a.right + 6 && thing[1] > a.top - 6 && thing[1] < a.bottom + 6);
  if (thing && !covered && thing[0] > edge && thing[0] < w - edge && thing[1] > edge && thing[1] < h - edge) return null;
  const [x0, x1, y0, y1] = [ROOM, w - ROOM, ROOM, h - ROOM];
  const [dx, dy] = [Math.cos(way), Math.sin(way)];
  const from = [Math.max(x0, Math.min(x1, me[0])), Math.max(y0, Math.min(y1, me[1]))];
  const far = Math.min(dx ? ((dx > 0 ? x1 : x0) - from[0]) / dx : Infinity, dy ? ((dy > 0 ? y1 : y0) - from[1]) / dy : Infinity);
  const want = { x: from[0] + dx * far, y: from[1] + dy * far };
  const turn = (way * 180) / Math.PI;
  if (clear(want.x, want.y, areas)) return { ...want, turn };
  // Along the edge, both ways round, to the nearest free place
  let best = want;
  let least = Infinity;
  const [wide, high] = [x1 - x0, y1 - y0];
  for (let d = 0; d < 2 * (wide + high); d += 4) {
    const x = d < wide ? x0 + d : d < wide + high ? x1 : d < 2 * wide + high ? x1 - (d - wide - high) : x0;
    const y = d < wide ? y0 : d < wide + high ? y0 + (d - wide) : d < 2 * wide + high ? y1 : y1 - (d - 2 * wide - high);
    if (!clear(x, y, areas)) continue;
    const cost = Math.hypot(x - want.x, y - want.y) + (before ? 0.4 * Math.hypot(x - before.x, y - before.y) : 0);
    if (cost < least) [least, best] = [cost, { x, y }];
  }
  return { ...best, turn };
}
