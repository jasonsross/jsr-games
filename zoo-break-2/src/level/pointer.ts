type Spot = readonly [number, number];

export interface Marker {
  x: number;
  y: number;
  /** The arrow's angle in degrees: 0 is right, 90 is down. */
  turn: number;
  inView: boolean;
}

/**
 * The marker for what to do next is only ever in one of two places:
 * - the thing is on the screen: right over it, pointing down at it (or right under it, pointing up, at the top of the screen);
 * - it isn't: close beside the animal, pointing the way to walk.
 *
 * `thing` is null when it's behind the camera. `way` is the angle on the screen to walk in, in radians. `was`: whether it was in view
 * a moment ago, so the marker doesn't jump to and fro at the edge.
 */
export function markerAt(w: number, h: number, me: Spot, thing: Spot | null, way: number, was: boolean): Marker {
  const edge = was ? 8 : 40;
  if (thing && thing[0] > edge && thing[0] < w - edge && thing[1] > edge && thing[1] < h - edge) {
    const under = thing[1] < 150;
    return { x: Math.max(36, Math.min(w - 36, thing[0])), y: thing[1] + (under ? 70 : -70), turn: under ? -90 : 90, inView: true };
  }
  const away = Math.max(105, Math.min(180, Math.min(w, h) * 0.28));
  const inside = (v: number, size: number) => Math.max(56, Math.min(size - 56, v));
  return { x: inside(me[0] + Math.cos(way) * away, w), y: inside(me[1] + Math.sin(way) * away, h), turn: (way * 180) / Math.PI, inView: false };
}
