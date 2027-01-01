/** What the graphics chip has to get ready in the middle of play: each one can make the picture stick for a moment. */
export default async function ({ run }) {
  const found = await run(() => {
    const { renderer, scene, camera, game, LEVEL, put, frame, at } = window.__LEVEL__;
    const L = window.__LEVEL__;
    L.still = true;
    renderer.setSize(96, 170, false);
    const count = () => [renderer.info.programs.length, renderer.info.memory.geometries, renderer.info.memory.textures];
    renderer.render(scene, camera);
    let last = count();
    const start = [...last];
    const news = [];
    const times = [];
    for (const [x, y] of [[10, 8], [10, 20], [24, 24], [30, 13], [44, 10], [47, 25], [25, 28], [48, 30], [10, 48], [10, 54], [24, 52], [36, 55], [47, 66], [37, 71], [20, 70], [30, 46]]) {
      L.put([x, y]);
      for (let i = 0; i < 70; i++) { L.push(Math.sin(i / 9), Math.cos(i / 9)); const t = performance.now(); frame(1 / 30); times.push([+(performance.now() - t).toFixed(1), `${x},${y}`]); if (game.trap) game.wriggle(); }
      renderer.render(scene, camera);
      const now = count();
      const d = now.map((n, i) => n - last[i]);
      if (d.some((n) => n > 0)) news.push(`${x},${y}: ${d[0]} shaders, ${d[1]} shapes, ${d[2]} textures`);
      last = now;
    }
    times.sort((a, b) => b[0] - a[0]);
    return { start, news, end: last, slow: times.slice(0, 6), usual: times[times.length >> 1][0] };
  });
  console.log('ready at the start [shaders, shapes, textures]:', JSON.stringify(found.start), 'at the end:', JSON.stringify(found.end));
  console.log(found.news.length ? `got ready during play:\n  ${found.news.join('\n  ')}` : 'nothing new during play');
  console.log(`the game's own sums take ${found.usual} ms a picture; slowest:`, JSON.stringify(found.slow));
  return found.end[0] - found.start[0] <= 2 && found.end[1] === found.start[1];
}
