/**
 * Plays the level knowing nothing: walks wherever the marker points, as it is drawn on the screen, and switches animal when a
 * picture over its head says so. If this can't finish, neither can a child who follows the marker.
 */
export default async function ({ run, shot }) {
  const at = async (name, x, y, who) => {
    await run(([m, w]) => { const L = window.__LEVEL__; L.game.switchTo(w); L.put(m); L.wait(1.3); }, [[x, y], who]);
    await shot(name);
  };
  const done = await run(() => {
    const L = window.__LEVEL__;
    const g = L.game;
    const log = [];
    let [s, last] = [0, ''];
    while (s < 400 && !g.won) {
      const goal = g.goal();
      const m = L.marker();
      const help = g.speech?.p;
      if ((help === 'monkey' || help === 'penguin') && help !== g.animal && g.switchTo(help)) log.push(`${s.toFixed()}s: switched to ${help}`);
      if (goal) {
        const now = `${goal.p}${goal.climb >= 0 ? ' (climb)' : ''}`;
        if (now !== last) log.push(`${s.toFixed()}s: ${(last = now)}`);
        let [x, z] = [0, 0];
        if (m && !m.inView) {
          const a = (m.turn * Math.PI) / 180;
          // On the screen, far and near are squashed by the camera's tilt.
          [x, z] = [Math.cos(a), Math.sin(a) / 0.62];
        } else {
          const foot = goal.climb >= 0 && g.ground.climbs[goal.climb].foot;
          const t = foot && Math.hypot(foot.x - g.pos.x, foot.z - g.pos.z) < 0.5 ? goal.at : goal.way;
          [x, z] = [t.x - g.pos.x, t.z - g.pos.z];
        }
        const d = Math.hypot(x, z) || 1;
        L.push(x / d, z / d);
      } else L.push(0, 0);
      L.frame(1 / 60);
      s += 1 / 60;
      if (g.trap) g.wriggle();
    }
    L.push(0, 0);
    return { won: g.won, seconds: Math.round(s), keys: g.got.filter(Boolean).length, log, stuck: g.won ? '' : L.map(g.pos) };
  });
  console.log(JSON.stringify(done, null, 1));
  if ((await run(() => window.__LEVEL__.LEVEL.name)) !== 'Rocky Coast') return done.won;
  // What the two of them look like where it used to go wrong
  await run(() => { const L = window.__LEVEL__; L.game.restart(); L.game.freed = true; L.game.team = ['monkey', 'penguin']; L.game.got = [true, true, false, false]; L.game.keepers.forEach((k) => k.reset(L.at([26, 5]))); });
  await at('follow1', 8.6, 55.2, 'penguin');
  await at('follow2', 11.8, 53.5, 'penguin');
  await at('follow3', 22, 72, 'monkey');
  await at('follow4', 12, 33, 'monkey');
  return done.won;
}
