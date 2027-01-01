export const view = '?finished';
/** Walks the map in half metre steps and lists what hides an animal there. Look at a few with `look`. */
export default async function ({ run }) {
  const found = await run(() => {
    const L = window.__LEVEL__;
    const { ground } = L.game;
    const eye = L.camera.position.clone();
    const p = L.game.pos.clone();
    const by = {};
    const inside = [];
    const t0 = performance.now();
    let places = 0;
    for (let x = -ground.halfX + 0.5; x < ground.halfX; x += 0.5) {
      for (let z = -ground.halfZ + 0.5; z < ground.halfZ; z += 0.5) {
        if (!ground.isClear(x, z, 0.3) || ground.isEnclosed(x, z)) continue;
        places++;
        const up = ground.climbs.find((c) => c.rock.contains(x, z));
        p.set(x, up ? up.height : ground.landHeight(x, z), z);
        const at = L.LEVEL.size;
        eye.set(Math.max(-at[0] / 2 + 8, Math.min(at[0] / 2 - 8, x)), 14.3, z + 17.1);
        for (const { thing, parts } of L.scenery.seeThrough.hiding(p, eye)) {
          if (parts < 4) continue;
          if (up && ['crag', 'puffin_cliff'].includes(thing.name)) inside.push([thing.name, ...L.map(p)]);
          const b = (by[thing.name] ??= { places: 0, all: [] });
          b.places++;
          b.all.push(L.map(p));
        }
      }
    }
    return { places, seconds: +((performance.now() - t0) / 1000).toFixed(2), by, inside };
  });
  console.log(`${found.places} places to stand, worked out in ${found.seconds} s. Hidden by:`);
  for (const [name, b] of Object.entries(found.by).sort((a, b) => b[1].places - a[1].places)) console.log(`  ${name.padEnd(18)} ${String(b.places).padStart(4)} places, such as ${b.all[b.all.length >> 1].join()}`);
  console.log(`standing on a rock but counted as behind it: ${found.inside.length}`, JSON.stringify(found.inside.slice(0, 5)));
}
