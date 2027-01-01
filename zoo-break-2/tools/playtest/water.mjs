import fs from 'node:fs';
import path from 'node:path';

/** The water exactly as a sharp, upright phone draws it, at three places, and at one of them a moment later. */
export default async function ({ run }) {
  for (const [i, [m, wait]] of [[[22, 33], 3], [[22, 33], 1.5], [[11, 24], 3], [[20, 54], 3]].entries()) {
    const png = await run(([to, s]) => {
      const L = window.__LEVEL__;
      L.still = true;
      L.game.freed = true;
      L.renderer.setPixelRatio(1);
      L.renderer.setSize(852, 1560, false);
      L.camera.aspect = 852 / 1560;
      L.camera.updateProjectionMatrix();
      L.put(to);
      L.wait(s);
      L.draw();
      return L.renderer.domElement.toDataURL().split(',')[1];
    }, [m, wait]);
    fs.writeFileSync(path.resolve(import.meta.dirname, `../../art/_previews/playtest/water${i}.png`), Buffer.from(png, 'base64'));
  }
}
