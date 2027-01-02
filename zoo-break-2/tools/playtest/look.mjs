export const view = '?finished';
/** Places like `30,8` show the game's view from there. `30,8,0,6,5,7` is the free camera: look at map 30,8 at height 0 from 6 right, 5 up, 7 back. */
export default async function ({ run, shot, args }) {
  for (const [i, a] of args.entries()) {
    await run((v) => {
      const L = window.__LEVEL__;
      if (v.length < 6) {
        if (L.orbit.enabled) L.setFree(false);
        L.put(v);
        return L.wait(1.2);
      }
      if (!L.orbit.enabled) { L.wait(0.3); L.setFree(true); }
      const c = L.at(v);
      L.orbit.target.set(c.x, v[2], c.z);
      L.camera.position.set(c.x + v[3], v[2] + v[4], c.z + v[5]);
      L.wait(0.4);
    }, a.split(',').map(Number));
    await shot(`${process.env.SHOT ?? 'look'}${i + 1}`);
  }
}
