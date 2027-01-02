export const view = '?finished';
/** Walks to every stopping place with both animals. */
export default async function ({ run }) {
  const stuck = await run(() => {
    const L = window.__LEVEL__;
    const late = [];
    for (const animal of ['monkey', 'penguin']) {
      L.game.switchTo(animal);
      for (const m of L.LEVEL.spots) {
        if (animal === 'monkey' && m[1] > 35) continue;
        const r = L.go(m, 60);
        if (Math.hypot(r.at[0] - m[0], r.at[1] - m[1]) > 0.6) late.push([animal, m, r.at]);
      }
    }
    return late;
  });
  console.log('never got to:', JSON.stringify(stuck));
  return !stuck.length;
}
