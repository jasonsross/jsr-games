/** The marker for what's next, on a phone-sized screen, at a few places: `npm run playtest marker 20,10 8,26`. */
export default async function ({ page, run, shot, args }) {
  await page.setViewportSize({ width: 844, height: 390 });
  for (const [i, a] of args.entries()) {
    await run((m) => { const L = window.__LEVEL__; L.put(m); L.wait(1.5); }, a.split(',').map(Number));
    await shot(`marker${i}`);
  }
}
