/**
 * Everything handed to the graphics chip halfway through drawing: `npm run playtest uploads 15,9 -- --level=bamboo-jungle`.
 * iPhones draw in small tiles, and each of these may make them put the whole picture away and fetch it back. There should be none.
 */
export default async function ({ page, run, args }) {
  await page.setViewportSize({ width: 393, height: 671 });
  let good = true;
  for (const a of args.length ? args : ['18,10', '9,13', '15,9']) {
    const r = await run((m) => {
      const L = window.__LEVEL__; const gl = L.renderer.getContext();
      L.put(m); L.push(0.7, 0.4); L.wait(1); L.draw(); L.wait(0.1);
      const per = []; const undo = [];
      let drawn = 0, now;
      const wrap = (name, f) => { const old = gl[name]; undo.push(() => delete gl[name]); gl[name] = function (...x) { f(name, x); return old.apply(gl, x); }; };
      for (const n of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) wrap(n, () => (drawn++, now.draws++));
      for (const n of ['bindFramebuffer']) wrap(n, () => { if (drawn) now.passes++; drawn = 0; });
      for (const n of ['texImage2D', 'texSubImage2D', 'texStorage2D', 'bufferData', 'bufferSubData', 'generateMipmap', 'readPixels', 'clear', 'getError', 'getParameter']) wrap(n, (k) => { const w = drawn ? 'mid ' + k : 'before ' + k; now[w] = (now[w] ?? 0) + 1; });
      for (let i = 0; i < 3; i++) { now = { draws: 0, passes: 1 }; drawn = 0; per.push(now); L.wait(0.016); L.draw(); }
      L.push(0, 0); undo.forEach((u) => u());
      return per;
    }, a.split(',').map(Number));
    console.log(a, r.map((p) => JSON.stringify(p)).join('\n     '));
    good &&= r.every((p) => !Object.keys(p).some((k) => /^mid (tex|buffer)/.test(k)));
  }
  return good;
}
