/** Plays any level that one animal can finish alone: fetches every key, climbing where it must, then leaves by the gate. */
export default async function ({ run, shot }) {
  await shot('tour1');
  const done = await run(() => {
    const L = window.__LEVEL__;
    const g = L.game;
    const log = [];
    const push = (to, s) => { for (let i = 0; i < s * 60 && !g.won; i++) { const [x, z] = [to.x - g.pos.x, to.z - g.pos.z]; const d = Math.hypot(x, z) || 1; L.push(x / d, z / d); L.frame(1 / 60); if (g.trap) g.wriggle(); if (d < 0.2) break; } L.push(0, 0); };
    for (const k of L.LEVEL.keys) {
      const t = L.at(k.at);
      const c = g.ground.climbs.find((r) => r.rock.contains(t.x, t.z));
      if (!c) L.go(k.at);
      else {
        L.go(L.map(c.foot));
        push(c.top, 3);
        L.wait(0.3);
        push(t, 3);
        push(c.top, 3);
        push(c.foot, 3);
        L.wait(1.5);
      }
      log.push([k.home, g.got.filter(Boolean).length]);
    }
    L.go(L.LEVEL.gates.exit, 60, () => g.won);
    L.wait(4);
    return { log, team: g.team, won: g.won };
  });
  console.log(JSON.stringify(done));
  await shot('tour2');
  return done.won;
}
