export const view = '?finished';
export default async function ({ page, run, shot }) {
  await page.setViewportSize({ width: 1040, height: 1560 });
  await run(() => {
    const L = window.__LEVEL__;
    L.setFree(true);
    L.orbit.maxDistance = 200;
    L.orbit.target.set(0, 0, 0);
    L.camera.position.set(0, 134, 0.5);
    L.wait(0.2);
    document.querySelector('.lv').style.display = 'none';
  });
  await shot('map');
}
