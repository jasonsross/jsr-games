import fs from 'node:fs';
import path from 'node:path';

export const needsLevel = false;
/** Records every sound of sounds.html: how loud and how long each is, as .wav files in art/_previews/playtest/sounds. Fails on silence or clipping. */
export default async function ({ page, url }) {
  await page.goto(`${url}/sounds.html`);
  await page.waitForSelector('button');
  const all = await page.evaluate(async () => {
    const { Sounds } = await import('/src/level/Sounds.ts');
    const list = {
      monkey: (s) => s.call('monkey'), penguin: (s) => s.call('penguin'), otter: (s) => s.call('otter'),
      ...Object.fromEntries(['sand', 'grass', 'snow', 'wood', 'stone'].map((on) => [`step_${on}`, (s) => s.step(on)])),
      splash: (s) => s.splash(), paddle: (s) => s.paddle(), slide: (s) => s.slide(), peel: (s) => s.peel(), hm: (s) => s.hm('man'), hm_woman: (s) => s.hm('woman'), hey: (s) => s.hey('man'), hey_woman: (s) => s.hey('woman'),
      net: (s) => s.net(), whoops: (s) => s.whoops('man'), whoops_woman: (s) => s.whoops('woman'), caught: (s) => s.caught(), wriggle: (s) => s.wriggle(0.6), escape: (s) => s.escape(), key1: (s) => s.key(1), key4: (s) => s.key(4),
      lever: (s) => s.lever(), creak: (s) => s.creak(), win: (s) => s.win(),
    };
    const s = new Sounds();
    s.setSettings(0.7);
    await s.load();
    const out = [];
    for (const [name, play] of Object.entries(list)) {
      const ctx = new OfflineAudioContext(1, 32000 * 3, 32000);
      s.use(ctx);
      play(s);
      const d = (await ctx.startRendering()).getChannelData(0);
      const peak = d.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      let end = d.length;
      while (end && Math.abs(d[end - 1]) < peak * 0.02) end--;
      const loud = Math.sqrt(d.slice(0, end).reduce((m, v) => m + v * v, 0) / Math.max(1, end));
      out.push({ name, peak: +peak.toFixed(2), loud: +loud.toFixed(3), seconds: +(end / 32000).toFixed(2), pcm: Array.from(d.slice(0, end + 800), (v) => Math.round(Math.max(-1, Math.min(1, v)) * 32767)) });
    }
    return out;
  });
  const dir = path.resolve(import.meta.dirname, '../../art/_previews/playtest/sounds');
  fs.mkdirSync(dir, { recursive: true });
  for (const { name, pcm } of all) {
    const b = Buffer.alloc(44 + pcm.length * 2);
    b.write('RIFF', 0); b.writeUInt32LE(36 + pcm.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
    b.writeUInt32LE(32000, 24); b.writeUInt32LE(64000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(pcm.length * 2, 40);
    pcm.forEach((v, i) => b.writeInt16LE(v, 44 + i * 2));
    fs.writeFileSync(path.join(dir, `${name}.wav`), b);
  }
  console.log(all.map((a) => `${a.name}: peak ${a.peak}, loudness ${a.loud}, ${a.seconds} s`).join('\n'));
  return all.every((a) => a.peak > 0.01 && a.peak < 1);
}
