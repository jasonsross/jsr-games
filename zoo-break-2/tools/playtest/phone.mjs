export const needsLevel = false;
/** The game on a phone held sideways, with the pause menu and the speed display. */
export default async function ({ page, url }) {
  const phone = await page.context().browser().newPage({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
  await phone.goto(`${url}/level.html?level=rocky-coast&stats`);
  await phone.waitForFunction(() => window.__LEVEL__, null, { timeout: 45000 });
  await phone.evaluate(async () => { const L = window.__LEVEL__; L.still = true; await L.allIn; L.still = false; });
  await phone.waitForFunction(() => document.querySelector('.lv-speed')?.textContent, null, { timeout: 40000 });
  const { default: path } = await import('node:path');
  const out = path.resolve(import.meta.dirname, '../../art/_previews/playtest');
  await phone.screenshot({ path: `${out}/phone1.png` });
  await phone.tap('.lv-pause');
  await phone.waitForTimeout(800);
  await phone.screenshot({ path: `${out}/phone2.png` });
  console.log(await phone.textContent('.lv-speed'));
  await phone.tap('.grown');
  await phone.tap('.lv-small');
  return phone.evaluate(() => document.querySelector('.lv-speed').hidden);
}
