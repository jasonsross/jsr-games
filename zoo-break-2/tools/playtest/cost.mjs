/** The pause menu's speed test, on a phone-sized screen: `npm run playtest cost 13,39 -- --level=bamboo-jungle`. This computer has no graphics chip, so it only shows that the test works and roughly how things compare. */
export default async function ({ page, run, args }) {
  await page.setViewportSize({ width: 393, height: 671 });
  for (const a of args.length ? args : ['18,10']) {
    const r = await run(async (m) => { const L = window.__LEVEL__; L.put(m); L.wait(1); return L.test(); }, a.split(',').map(Number));
    console.log(a, JSON.stringify(r, (k, v) => (typeof v === 'number' ? Math.round(v) : v), 1));
  }
}
