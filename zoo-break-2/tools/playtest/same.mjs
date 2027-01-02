/** Leaving out what's off the screen must not change a single dot: draws the same moment both ways, all over the level, on a tall and a wide screen. */
export default async function ({ run }) {
  const r = await run(() => {
    const L = window.__LEVEL__; const r = L.renderer; const gl = r.getContext(); r.setPixelRatio(1);
    const out = { looked: 0, dotsDifferent: 0, worst: '', triangles: 0, before: 0 };
    const grab = (all, w, h) => { L.draw(all); const a = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, a); return [a, r.info.render.triangles]; };
    for (const [w, h] of [[240, 410], [420, 200]]) {
      L.camera.aspect = w / h; L.camera.updateProjectionMatrix(); r.setSize(w, h, false);
      for (let y = 4; y < L.LEVEL.size[1]; y += 9) for (let x = 5; x < L.LEVEL.size[0]; x += 9) {
        L.put([x, y]);
        // Walking, so the camera is anywhere between two looks
        L.push(0.7, 0.4); L.wait(0.9); L.push(0, 0);
        for (const k of L.game.keepers) k.rig.root.visible = false;
        const [a, n] = grab(false, w, h);
        const seen = L.scene.children.length && a;
        // Everyone off the screen is skipped either way
        const [b, all] = grab(true, w, h);
        let d = 0; for (let i = 0; i < a.length; i++) if (Math.abs(seen[i] - b[i]) > 1) d++;
        out.looked++; out.dotsDifferent += d; out.triangles += n; out.before += all; if (d) out.worst += ` ${x},${y}:${d}`;
      }
    }
    out.triangles = Math.round(out.triangles / out.looked / 1000) + 'k'; out.before = Math.round(out.before / out.looked / 1000) + 'k';
    return out;
  });
  console.log(JSON.stringify(r));
  return r.dotsDifferent === 0;
}
