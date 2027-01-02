/** Three catches send you back; every keeper keeps to his round; running away usually works. */
export default async function ({ run }) {
  const step = async (name, f) => console.log(name, JSON.stringify(await run(f)));
  await step('caught three times [seconds, times caught]:', () => {
    const L = window.__LEVEL__;
    const g = L.game;
    const k = g.keepers[0];
    const q = k.route[(k.leg + 6) % k.route.length];
    g.pos.set(q.x, 0, q.z);
    const log = [];
    for (let n = 0; n < 3; n++) {
      let t = 0;
      while (!g.trap && t < 50) { L.frame(1 / 60); t += 1 / 60; }
      log.push([+t.toFixed(1), g.caught]);
      for (let i = 0; i < 6; i++) { g.wriggle(); L.wait(0.1); }
    }
    L.wait(1.5);
    return [...log, 'then at', L.map(g.pos)];
  });
  await step('rounds [legs walked, furthest from route]:', () => {
    const L = window.__LEVEL__;
    const g = L.game;
    g.restart();
    g.safe = 9999;
    const seen = g.keepers.map(() => new Set());
    const far = g.keepers.map(() => 0);
    for (let i = 0; i < 60 * 75; i++) {
      L.frame(1 / 60);
      if (i % 30 === 0) g.keepers.forEach((k, j) => { seen[j].add(k.leg); far[j] = Math.max(far[j], Math.min(...k.route.map((r) => Math.hypot(r.x - k.pos.x, r.z - k.pos.z)))); });
    }
    return g.keepers.map((k, j) => [`${seen[j].size}/${k.route.length}`, +far[j].toFixed(2)]);
  });
  await step('running away [what the keeper does next, times caught]:', () => {
    const L = window.__LEVEL__;
    const g = L.game;
    g.freed = true;
    // Away from each keeper, to somewhere on another path
    const places = L.LEVEL.name === 'Rocky Coast' ? [[0, [35, 7]], [1, [9, 4]], [2, [5, 20]], [3, [4, 60]], [4, [45, 49]], [5, [8, 74]]] : g.keepers.map((_, j) => [j, [[31, 29], [13, 38], [32, 20]][j]]);
    return places.filter(([j]) => g.keepers[j]).map(([j, away]) => {
      const k = g.keepers[j];
      g.keepers.forEach((x) => x.reset());
      g.caught = 0;
      g.trap = null;
      const r = k.route[(k.leg + 2) % k.route.length];
      g.pos.set(r.x, 0, r.z);
      g.safe = 0;
      for (let t = 0; k.state !== 'chase' && t < 1200; t++) L.frame(1 / 60);
      L.go(away, 25);
      L.wait(4);
      return [k.state, g.caught];
    });
  });
}
