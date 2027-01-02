import fs from 'node:fs';
import path from 'node:path';

/** Footprints, splashes and the moment the penguin joins, as sharp as a phone draws them. */
export default async function ({ run }) {
  const take = async (name, f) => {
    await run(() => {
      const L = window.__LEVEL__;
      L.still = true;
      L.renderer.setPixelRatio(1);
      L.renderer.setSize(852, 1560, false);
      L.camera.aspect = 852 / 1560;
      L.camera.updateProjectionMatrix();
      L.calm = () => { L.game.trap = null; L.game.safe = 9; };
    });
    await run(f);
    const png = await run(() => { const L = window.__LEVEL__; L.draw(); return L.renderer.domElement.toDataURL().split(',')[1]; });
    fs.writeFileSync(path.resolve(import.meta.dirname, `../../art/_previews/playtest/${name}.png`), Buffer.from(png, 'base64'));
  };
  await take('marks0', () => { const L = window.__LEVEL__; L.game.freed = true; L.put([22, 33]); L.wait(3); L.calm(); });
  await take('marks1', () => {
    const L = window.__LEVEL__;
    Object.assign(L.game, { team: ['monkey', 'penguin'], freed: true });
    L.put([19.8, 55.5]); L.calm(); L.wait(1);
    L.go([21.4, 62.5]); L.calm();
    L.game.switchTo('penguin'); L.wait(0.8);
    L.go([20.4, 59.6]);
  });
  await take('marks2', () => { const L = window.__LEVEL__; L.game.switchTo('penguin'); L.put([25, 35]); L.calm(); L.wait(1.5); L.push(0, -1); for (let i = 0; i < 200 && !L.game.swimming; i++) L.frame(1 / 60); L.wait(0.16); });
  await take('marks3', () => { const L = window.__LEVEL__; L.calm(); L.push(-0.8, -0.3); L.wait(1.1); L.push(0, 0); });
  await take('marks4', () => { const L = window.__LEVEL__; L.game.restart(); L.put(L.LEVEL.lighthouse.lever); L.game.freed = false; L.game.bodyY = 3; for (let i = 0; i < 60 && !L.game.scene; i++) L.frame(1 / 60); L.wait(3.4); });
  await take('marks5', () => window.__LEVEL__.wait(1.2));
  const safe = await run(() => {
    const L = window.__LEVEL__;
    L.wait(9);
    return { after9s: L.game.caught, nearestKeeper: +Math.min(...L.game.keepers.map((k) => Math.hypot(k.pos.x - L.game.pos.x, k.pos.z - L.game.pos.z))).toFixed(1) };
  });
  console.log('standing still after the penguin joins:', JSON.stringify(safe));
  return safe.after9s === 0;
}
