/** Sound on an iPhone: refused until a proper tap, so loading ends with a big play button, and the sound is on after it. */
export default async function ({ page }) {
  // This one rests meanwhile: both at once are too much for a computer without a graphics chip
  await page.evaluate(() => (window.__LEVEL__.still = true));
  const phone = await page.context().browser().newPage({ viewport: { width: 393, height: 671 }, hasTouch: true, isMobile: true });
  await phone.addInitScript(() => {
    Object.defineProperty(navigator, 'audioSession', { value: { type: 'auto' } });
    localStorage.setItem('zb2_speed', '1');
    let tapped = 0;
    let on = false;
    addEventListener('click', (e) => e.isTrusted && (tapped = performance.now()), true);
    const state = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'state').get;
    Object.defineProperty(BaseAudioContext.prototype, 'state', { get() { return on ? state.call(this) : 'suspended'; } });
    const resume = AudioContext.prototype.resume;
    AudioContext.prototype.resume = function () {
      if (!tapped || performance.now() - tapped > 1000) return new Promise(() => {});
      on = true;
      return resume.call(this);
    };
  });
  await phone.goto(page.url());
  await phone.waitForSelector('#curtain .go', { timeout: 75000 });
  await phone.waitForTimeout(400);
  const { default: path } = await import('node:path');
  await phone.screenshot({ path: path.resolve(import.meta.dirname, '../../art/_previews/playtest/tap.png') });
  const at = await phone.locator('#curtain .go').boundingBox();
  const from = Date.now();
  phone.touchscreen.tap(at.x + at.width / 2, at.y + at.height / 2).catch(() => {});
  await phone.waitForFunction(() => /sound: /.test(document.querySelector('.lv-speed')?.textContent ?? ''), null, { timeout: 50000 });
  console.log(`playing ${Date.now() - from} ms after the tap`);
  const sound = (await phone.textContent('.lv-speed')).match(/sound: .*/)[0];
  console.log(sound, await phone.evaluate(() => navigator.audioSession.type));
  return sound === 'sound: on';
}
