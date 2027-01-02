export const needsLevel = false;
/** Everything on a phone with one thumb held on the stick the whole time: the trick, the net, the animal picker, pause. Fails if any of it doesn't work. */
export default async function ({ page, url }) {
  let ok = true;
  for (const [name, width, height] of [['upright', 400, 730], ['on its side', 844, 390]]) {
    const phone = await page.context().browser().newPage({ viewport: { width, height }, hasTouch: true, isMobile: true });
    await phone.goto(`${url}/level.html?level=rocky-coast`);
    await phone.waitForFunction(() => window.__LEVEL__, null, { timeout: 45000 });
    await phone.evaluate(() => { const L = window.__LEVEL__; L.still = true; L.game.team = ['monkey', 'penguin']; L.game.hud.setAnimal('monkey', L.game.team); L.frame(1 / 60); });
    const touch = await phone.context().newCDPSession(phone);
    const send = (type, points) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([id, [x, y]]) => ({ id, x, y })) });
    const middle = (sel) => phone.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, sel);
    const see = (f) => phone.evaluate(f);
    const [sx, sy] = await middle('.lv-stick');
    const thumb = [0, [sx + 40, sy]];
    await send('touchStart', [thumb]);
    // At the end of a touch, name the finger that lifts.
    /** A second finger taps here, while the thumb stays. */
    const tap = async (at) => {
      await send('touchStart', [thumb, [1, at]]);
      await send('touchEnd', [[1, at]]);
      await phone.waitForTimeout(60);
    };
    const check = (what, good) => {
      if (!good) ok = false;
      console.log(`${name}: ${what}: ${good ? 'yes' : 'NO'}`);
    };
    const running = () => see(() => window.__LEVEL__.stick.x > 0.8);
    await tap(await middle('.lv-ability'));
    check('the trick works', await see(() => window.__LEVEL__.game.peels.length === 1));
    await see(() => { const g = window.__LEVEL__.game; g.catch(g.keepers[0]); });
    await tap(await middle('.lv-net'));
    check('tapping the net counts', await see(() => window.__LEVEL__.game.trap?.taps === 1));
    await tap([width * 0.5, height * 0.3]);
    check('tapping anywhere counts in the net', await see(() => window.__LEVEL__.game.trap?.taps === 2));
    await tap(await middle('.lv-ability'));
    check('the trick button counts once in the net', await see(() => window.__LEVEL__.game.trap?.taps === 3));
    for (let i = 0; i < 20 && (await see(() => !!window.__LEVEL__.game.trap)); i++) await tap([width * 0.5, height * 0.3]);
    check('free, and still running', (await see(() => !window.__LEVEL__.game.trap)) && (await running()));
    await tap(await middle('.lv-swap'));
    check('the picker opens, and stays open', await see(() => !document.querySelector('[data-id=picker]').classList.contains('off')));
    await send('touchEnd', [thumb]);
    await send('touchStart', [thumb]);
    check('letting go and running again leaves it open', await see(() => !document.querySelector('[data-id=picker]').classList.contains('off')));
    if (await see(() => !document.querySelector('.lv-card'))) return false;
    await tap(await middle('.lv-card:not(.now)'));
    check('the penguin is picked', await see(() => window.__LEVEL__.game.animal === 'penguin'));
    check('still running', await running());
    await tap(await middle('.lv-pause'));
    check('pause works', await see(() => window.__LEVEL__.game.paused));
    await tap(await middle('[data-id=resume]'));
    check('and play again', (await see(() => !window.__LEVEL__.game.paused)) && (await running()));
    await send('touchEnd', [thumb]);
    check('letting go stops', await see(() => window.__LEVEL__.stick.x === 0));
    await phone.close();
  }
  return ok;
}
