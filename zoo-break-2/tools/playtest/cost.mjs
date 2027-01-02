/** What each part of the picture takes to draw, on a phone-sized screen: `npm run playtest cost 13,39 -- --level=bamboo-jungle`. This computer has no graphics chip, so only compare the numbers with each other. */
export default async function ({ page, run, args }) {
  await page.setViewportSize({ width: 393, height: 671 });
  for (const a of args.length ? args : ['18,10', '9,13']) {
    const r = await run(async (m) => { const L = window.__LEVEL__; L.put(m); L.wait(1); L.draw(); const { triangles, calls } = L.renderer.info.render; return { triangles, calls, ...(await L.test()) }; }, a.split(',').map(Number));
    console.log(a, Object.entries(r).map(([k, v]) => `${k} ${Math.round(v)}`).join(', '));
  }
}
