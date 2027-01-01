/** Rocky Coast from start to finish. Fails if the game isn't won. */
export default async function ({ page, run, shot }) {
  await run(() => {
    const L = window.__LEVEL__;
    const g = L.game;
    const toward = (t, max, stop) => {
      let n = 0;
      while (n++ < max * 60 && !stop()) {
        const to = t();
        const [dx, dz] = [to.x - g.pos.x, to.z - g.pos.z];
        const l = Math.hypot(dx, dz) || 1;
        L.push(dx / l, dz / l);
        L.frame(1 / 60);
        if (g.trap) g.wriggle();
      }
      L.push(0, 0);
      return stop();
    };
    L.to = (m, stop, max = 12) => toward(() => L.at(m), max, stop);
    L.climb = (i, up) => {
      const c = g.ground.climbs[i];
      const near = (p) => Math.hypot(p.x - g.pos.x, p.z - g.pos.z) < 0.4;
      return toward(() => (g.climb ? (up ? c.top : c.foot) : up ? (near(c.foot) ? c.top : c.foot) : near(c.top) ? c.foot : c.top), 25, () => !g.climb && g.onRock === up);
    };
  });
  const step = async (name, f) => console.log(name, JSON.stringify(await run(f)));
  await step('two keys on the near side', () => {
    const L = window.__LEVEL__;
    const g = L.game;
    return [0, 1].map(() => {
      const t = g.goal();
      const key = L.LEVEL.keys.find((k) => Math.hypot(L.at(k.at).x - t.at.x, L.at(k.at).z - t.at.z) < 0.1);
      return [key.home, L.go(key.at), g.got.filter(Boolean).length];
    });
  });
  await step('up the net', () => [window.__LEVEL__.go(window.__LEVEL__.LEVEL.lighthouse.net.foot), window.__LEVEL__.climb(0, true)]);
  await step('lever', () => { const L = window.__LEVEL__; const r = L.to(L.LEVEL.lighthouse.lever, () => !!L.game.scene || L.game.freed); L.wait(5.6); return [r, 'now the', L.game.animal, 'at', L.map(L.game.pos), 'gate open by', L.scenery.penDoor.rotation.y.toFixed(2)]; });
  await step('dock', () => window.__LEVEL__.go([25.1, 35.6]));
  await step('swim', () => [window.__LEVEL__.go([24, 40.5]), window.__LEVEL__.game.animal, window.__LEVEL__.game.swimming]);
  await step('land', () => { const L = window.__LEVEL__; const r = L.go([22.4, 48.6]); L.wait(0.4); return r; });
  await page.keyboard.press('Tab');
  await page.waitForTimeout(150);
  await page.keyboard.press('Enter');
  await step('back to the monkey', () => window.__LEVEL__.game.animal);
  await step('cliff key', () => { const L = window.__LEVEL__; return [L.go(L.LEVEL.cliff.net.foot), L.climb(1, true), L.to(L.LEVEL.keys[2].at, () => L.game.got[2]), L.climb(1, false)]; });
  await step('sea lions', () => { const L = window.__LEVEL__; return [L.go(L.LEVEL.keys[3].at), L.game.got]; });
  const won = await run(() => { const L = window.__LEVEL__; L.go([41, 79], 60, () => L.game.won); L.wait(4); return L.game.won; });
  await page.waitForTimeout(4700); // the button to play again comes up
  console.log(won ? 'WON' : 'NOT WON');
  for (const i of [1, 2, 3]) { await run((t) => window.__LEVEL__.wait(t), [0.17, 0.9, 1.3][i - 1]); await shot(i < 3 ? `win${i}` : 'win'); }
  await page.click('[data-id=again2]');
  const again = await run(() => { const g = window.__LEVEL__.game; return !g.won && !g.party && !g.got.some(Boolean) && !document.querySelector('.lv.won'); });
  console.log(again ? 'starts again' : 'DOES NOT START AGAIN');
  return won && again;
}
