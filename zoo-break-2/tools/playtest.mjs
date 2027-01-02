// Plays and photographs a level in a real browser, without anyone at the keys.
//
//   npm run playtest                       play it through: every key, the lever, the gate
//   npm run playtest follow                play by following the marker and the pictures, and nothing else
//   npm run playtest keepers               getting caught, keepers' rounds, chases
//   npm run playtest stroll                walk everywhere in ?finished
//   npm run playtest look 30,8 41,75       stand here and here, and take the game's own picture
//   npm run playtest map                   the whole level from above
//   npm run playtest hidden                what hides the player, and where
//   npm run playtest phone                 a phone screen, with the speed display
//   npm run playtest fingers               every button, with a thumb held on the stick
//   npm run playtest water                 the water, as sharp as a phone shows it
//   npm run playtest marks                 footprints, splashes, and the penguin joining
//   npm run playtest sounds                records every sound, and checks none is silent or too loud
//   npm run playtest hitches               what makes the picture stick during play
//   npm run playtest models lamp table     these models side by side
//   npm run playtest motion otter Swim     four moments of one motion, from three sides
//   add --finished or --blocks to choose the view, or --level=test-park for another level
//   npm run playtest cost 13,39           what each part of the picture takes to draw there (the pause menu's speed test)
//   npm run playtest uploads 15,9         nothing is handed to the graphics chip halfway through drawing (slow on iPhones)
//   npm run playtest sides                finds models that never show their insides, which then aren't drawn
//   npm run playtest tap                  on iPhones, loading ends with a play button, so that sound is allowed
//   npm run playtest sizes                how large each model is used, so that packing can leave out what's too small to see
//   npm run playtest sharp                how many dots each model's picture has for each metre, blurriest first
//   npm run playtest same                 leaving out what's off the screen changes nothing you see
//   npm run playtest menus                the title, the map, winning a level and going on to the next
//   npm run playtest pictures             makes the menus' pictures again from the models
//   npm run playtest tour -- --level=test-park   any level: every key, then the gate
//
// Pictures go to art/_previews/playtest. Needs Playwright with Chromium (`npm i -g playwright`).
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { createServer } from 'vite';

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, 'art/_previews/playtest');
fs.mkdirSync(out, { recursive: true });
const args = process.argv.slice(2);
const view = args.includes('--blocks') ? '?blocks' : args.includes('--finished') ? '?finished' : '';
const level = args.find((a) => a.startsWith('--level='))?.slice(8);
const [name = 'play', ...rest] = args.filter((a) => !a.startsWith('--'));
const { chromium } = createRequire(path.join(execSync('npm root -g').toString().trim(), 'x.js'))('playwright');

const vite = await createServer({ root, server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
await vite.listen();
const url = `http://127.0.0.1:${vite.httpServer.address().port}`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1100, height: 620 }, deviceScaleFactor: name === 'models' ? 2 : 1 });
let failed = false;
page.on('pageerror', (e) => ((failed = true), console.log('PAGE ERROR', e.message)));
page.on('console', (m) => m.type() === 'error' && ((failed = true), console.log('ERROR', m.text().slice(0, 400))));
const shot = async (file) => {
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(out, `${file}.png`) });
  console.log(`picture: art/_previews/playtest/${file}.png`);
};
try {
  const script = await import(`./playtest/${name}.mjs`);
  if (script.needsLevel !== false) {
    await page.goto(`${url}/level.html?level=${level ?? 'rocky-coast'}${(view || script.view || '').replace('?', '&')}`);
    await page.waitForFunction(() => window.__LEVEL__, null, { timeout: 40000 });
    await page.evaluate(async () => {
      const L = window.__LEVEL__;
      // Drawing is slow without a graphics chip, and would hold up the loading.
      L.still = true;
      await L.allIn;
      L.still = false;
      L.auto = true;
      L.push = (x, z) => Object.assign(L.stick, { x, y: z });
      L.wait = (s) => { for (let i = 0; i < s * 60; i++) L.frame(1 / 60); };
      /** Walks to a place on the map by pushing the stick, going round things as a player would. */
      L.go = (m, max = 60, stop = () => false) => {
        const g = L.game;
        const t = L.at(m);
        const field = L.nav(g.animal).distances(t);
        let s = 0;
        while (s < max && !stop() && Math.hypot(g.pos.x - t.x, g.pos.z - t.z) >= 0.35) {
          const a = L.nav(g.animal).next(g.pos, t, field);
          const [dx, dz] = [a.x - g.pos.x, a.z - g.pos.z];
          const l = Math.hypot(dx, dz) || 1;
          L.push(dx / l, dz / l);
          L.frame(1 / 60);
          s += 1 / 60;
          if (g.trap) g.wriggle();
        }
        L.push(0, 0);
        return { seconds: +s.toFixed(1), at: L.map(g.pos), caught: g.caught };
      };
      L.map = (p) => [+(p.x + L.LEVEL.size[0] / 2).toFixed(1), +(L.LEVEL.size[1] / 2 - p.z).toFixed(1)];
      L.put = (m) => { const p = L.at(m); L.game.pos.x = p.x; L.game.pos.z = p.z; L.game.focus.copy(L.game.pos); const on = L.game.ground.climbs.findIndex((c) => c.rock.contains(p.x, p.z)); L.game.onRock = on >= 0; if (on >= 0) L.game.rockOn = on; };
    });
  }
  if ((await script.default({ page, run: (f, a) => page.evaluate(f, a), shot, args: rest, url })) === false) failed = true;
} catch (e) {
  failed = true;
  console.log(e);
}
await browser.close();
await vite.close();
process.exit(failed ? 1 : 0);
