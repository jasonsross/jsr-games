import { ICON } from '../icons';
import '../ui.css';
import { levelPage, mapPage, picture, STOPS } from './campaign';
import './menu.css';
import { here, isOpen, nextAfter, openAll, progress, startOver } from './progress';

const app = document.getElementById('app')!;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const CLOUD = '<svg viewBox="0 0 200 90" aria-hidden="true"><path d="M30 80a24 24 0 0 1 2-47 36 36 0 0 1 64-13 30 30 0 0 1 50 14 24 24 0 0 1 24 46z" fill="#fff"/><path d="M30 80a24 24 0 0 1-20-20q20 12 50 6 40 12 70 0 30 6 62-10a24 24 0 0 1-22 24z" fill="#dfeaf0"/></svg>';

app.innerHTML = `
  <main class="title">
    <picture><source media="(orientation: portrait)" srcset="${picture('title-tall')}"><img src="${picture('title')}" alt=""></picture>
    <h1 class="logo" aria-label="Zoo Break 2">${['Zoo', 'Break 2'].map((w) => `<span>${[...w].map((c) => (c === ' ' ? '<b class="gap"></b>' : `<b>${c}</b>`)).join('')}</span>`).join('')}</h1>
    <button class="btn go" aria-label="Play">${ICON.play}</button>
  </main>
  <main class="map off" aria-label="The zoo">
    <svg class="land" aria-hidden="true"></svg>
    ${STOPS.map(
      (s, i) => `<button class="stop" data-id="${s.id}" aria-label="${s.name}${s.ready ? '' : ', not open yet'}">
        <img src="${picture(s.id)}" alt="">${s.ready ? '' : `<span class="clouds" style="animation-delay:${-i * 1.7}s">${CLOUD}${CLOUD}</span>`}
        ${s.rescue ? `<i class="friend"><img src="${picture(s.rescue)}" alt=""></i>` : ''}<em>${ICON.star}</em><strong>${s.name}</strong></button>`,
    ).join('')}
    <div class="me"><img src="${picture('monkey')}" alt=""></div>
  </main>
  <button class="btn plain corner" aria-label="Settings">${ICON.settings}</button>
  <div class="cover off"><div class="panel" role="dialog" aria-label="Settings">
    <label class="sound">${ICON.sound}<input type="range" min="0" max="100" aria-label="Volume"></label>
    <button class="btn" style="--size:84px" data-do="close" aria-label="Done">${ICON.play}</button>
    <button class="grown" aria-expanded="false">For grown-ups</button><div class="more off">
      <button class="text-btn" data-do="all">Open every level</button>
      <button class="text-btn" data-do="over"><i></i>Hold to start over</button>
      <a class="text-btn" href="./courtyard.html">The old courtyard</a><a class="text-btn" href="./viewer.html">All the models</a><a class="text-btn" href="./sounds.html">All the sounds</a>
    </div></div></div>
  <div class="curtain"></div>`;
const $ = <E extends HTMLElement>(s: string) => app.querySelector<E>(s)!;
const [title, map, cover, curtain, me] = ['.title', '.map', '.cover', '.curtain', '.me'].map((s) => $(s));
const stops = [...app.querySelectorAll<HTMLElement>('.stop')];

// ---- The map
type Spot = readonly [number, number];
/** Where the stops stand, in hundredths of the screen: on a wide screen and on a tall one. The first ones get the most room. */
const WIDE: Spot[] = [[17, 66], [43, 50], [64, 77], [61, 25], [84, 54], [80, 17]];
const TALL: Spot[] = [[30, 86], [68, 66], [26, 50], [72, 38], [28, 24], [62, 12]];
let path: SVGPathElement;
/** How far along the path each stop is. */
let along: number[] = [];

function layOut(): void {
  const [w, h] = [innerWidth, innerHeight];
  const tall = h > w;
  const at = (tall ? TALL : WIDE).map(([x, y]) => [(x / 100) * w, (y / 100) * h] as const);
  const big = tall ? Math.min(w * 0.46, h * 0.25) : Math.min(w * 0.27, h * 0.56);
  stops.forEach((s, i) => {
    s.style.left = `${at[i][0]}px`;
    s.style.top = `${at[i][1]}px`;
    s.style.setProperty('--w', `${STOPS[i].ready ? big : big * 0.74}px`);
  });
  // One smooth path through all the stops, a little in front of each one's middle
  const p = at.map(([x, y], i) => [x + big * 0.07, y + big * (STOPS[i].ready ? 0.21 : 0.12)] as const);
  const get = (i: number) => p[Math.max(0, Math.min(p.length - 1, i))];
  let d = `M${p[0][0]} ${p[0][1]}`;
  const lengths: string[] = [d];
  for (let i = 0; i + 1 < p.length; i++) {
    const [a, b, c, e] = [get(i - 1), get(i), get(i + 1), get(i + 2)];
    d += `C${b[0] + (c[0] - a[0]) / 5} ${b[1] + (c[1] - a[1]) / 5} ${c[0] - (e[0] - b[0]) / 5} ${c[1] - (e[1] - b[1]) / 5} ${c[0]} ${c[1]}`;
    lengths.push(d);
  }
  const wide = big * 0.13;
  const land = map.querySelector('.land')!;
  land.setAttribute('viewBox', `0 0 ${w} ${h}`);
  // Soft patches of each place's own colour, then the path over them
  const COLOURS = ['#6ba243', '#a9cbd0', '#dcc069', '#d09a63', '#58995a', '#a79bb8'];
  const blob = (x: number, y: number, r: number, k: number) => {
    const q = Array.from({ length: 10 }, (_, n) => {
      const a = (n / 10) * Math.PI * 2;
      const s = r * (1 + 0.13 * Math.sin(n * 2.3 + k * 1.9) + 0.07 * Math.sin(n * 4.1 + k));
      return [x + Math.cos(a) * s * 1.15, y + Math.sin(a) * s * 0.8];
    });
    const mid = (a: number[], b: number[]) => `${(a[0] + b[0]) / 2} ${(a[1] + b[1]) / 2}`;
    return `M${mid(q[9], q[0])}${q.map((c, n) => `Q${c[0]} ${c[1]} ${mid(c, q[(n + 1) % 10])}`).join('')}z`;
  };
  land.innerHTML = `<defs><filter id="soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${big * 0.05}"/></filter></defs>
    <g filter="url(#soft)">${p.map(([x, y], i) => `<path d="${blob(x, y, big * (STOPS[i].ready ? 0.66 : 0.52), i)}" fill="${COLOURS[i]}"/>`).join('')}</g>
    <path d="${d}" fill="none" stroke="#8a6a3b55" stroke-width="${wide * 1.35}" stroke-linecap="round" transform="translate(0 ${wide * 0.16})"/>
    <path d="${d}" fill="none" stroke="#efd9a4" stroke-width="${wide}" stroke-linecap="round" id="way"/>
    <path d="${d}" fill="none" stroke="#cda964" stroke-width="${wide * 0.16}" stroke-linecap="round" stroke-dasharray="${wide * 0.02} ${wide * 0.62}"/>`;
  path = land.querySelector('#way')!;
  // Trees and bushes wherever there's room, the same ones each time
  const way = Array.from({ length: 80 }, (_, i) => path.getPointAtLength((path.getTotalLength() * i) / 79));
  const trees: [number, number, number, string][] = [];
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 260 && trees.length < 34; i++) {
    const [x, y, kind] = [random() * w, random() * h, Math.floor(random() * 5)];
    const size = big * (kind < 3 ? 0.2 : 0.11) * (0.85 + random() * 0.35);
    const free =
      at.every(([a, b], n) => Math.hypot((a - x) * 0.9, b - y) > big * (STOPS[n].ready ? 0.58 : 0.44)) &&
      way.every((q) => Math.hypot(q.x - x, q.y - y) > wide * 0.7 + size * 0.5) &&
      trees.every(([a, b, r]) => Math.hypot(a - x, b - y) > (r + size) * 0.52) &&
      Math.hypot(w - 40 - x, 40 - y) > 62;
    if (free) trees.push([x, y, size, kind < 3 ? 'oak' : kind === 3 ? 'bush' : 'blossom']);
  }
  land.innerHTML += trees
    .sort((a, b) => a[1] - b[1])
    .map(([x, y, r, n]) => `<ellipse cx="${x + r * 0.1}" cy="${y + r * 0.44}" rx="${r * 0.42}" ry="${r * 0.12}" fill="#2f5a2240"/><image href="${picture(n)}" x="${x - r / 2}" y="${y - r / 2}" width="${r}" height="${r}"/>`)
    .join('');
  path = land.querySelector('#way')!;
  const ruler = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  along = lengths.map((l, i) => (i ? (ruler.setAttribute('d', l), ruler.getTotalLength()) : 0));
  me.style.setProperty('--w', `${big * 0.36}px`);
}

const stand = (length: number, hop = 0) => {
  const q = path.getPointAtLength(length);
  me.style.translate = `${q.x}px ${q.y - hop}px`;
};
const number = (id: string) => STOPS.findIndex((s) => s.id === id);

/** Shows what's open, what's won, who's been freed and where you are. */
function refresh(): void {
  const p = progress();
  const now = here(p);
  for (const s of stops) {
    const id = s.dataset.id!;
    s.classList.toggle('open', isOpen(id, p));
    s.classList.toggle('won', p.won.includes(id));
    s.classList.toggle('now', id === now && !p.won.includes(id));
  }
  stand(along[number(now)]);
  $('[data-do=all]').setAttribute('aria-pressed', String(p.all));
}

let leaving = false;
/** Leaves for a level, behind the curtain. */
function goTo(id: string): void {
  if (leaving) return;
  leaving = true;
  curtain.classList.add('visible');
  setTimeout(() => (location.href = levelPage(id)), 460);
}

/** The monkey walks from a level just won to the next, and straight in. */
function walkOn(from: string): void {
  const to = nextAfter(from);
  if (!to) return;
  const [a, b] = [along[number(from)], along[number(to)]];
  const long = calm ? 1 : 1900;
  const start = performance.now() + 650;
  stand(a);
  map.classList.add('walking');
  const step = (t: number) => {
    const k = Math.max(0, Math.min(1, (t - start) / long));
    stand(a + (b - a) * k * k * (3 - 2 * k), Math.abs(Math.sin(k * Math.PI * 6)) * innerHeight * 0.03);
    if (leaving || !map.classList.contains('walking')) return;
    if (k < 1) requestAnimationFrame(step);
    else setTimeout(() => map.classList.contains('walking') && goTo(to), 350);
  };
  requestAnimationFrame(step);
}

stops.forEach((s, i) => {
  s.onclick = () => {
    map.classList.remove('walking');
    if (isOpen(STOPS[i].id)) return goTo(STOPS[i].id);
    // Not yet: a shake of the head
    s.animate([{ rotate: '0deg' }, { rotate: '-4deg' }, { rotate: '4deg' }, { rotate: '-3deg' }, { rotate: '0deg' }], 420);
  };
});

// ---- Getting about. The address remembers the map, so the phone's own back button works.
function view(): void {
  const onMap = location.hash === '#map';
  title.classList.toggle('off', onMap);
  map.classList.toggle('off', !onMap);
  if (!onMap) return;
  layOut();
  refresh();
}
$('.go').onclick = () => (location.hash = 'map');
addEventListener('hashchange', view);
addEventListener('resize', () => {
  if (map.classList.contains('off')) return;
  map.classList.remove('walking');
  layOut();
  refresh();
});
// Coming back with the back button shows the page as it was left: with the curtain closed
addEventListener('pageshow', (e) => {
  if (!e.persisted) return;
  leaving = false;
  curtain.classList.remove('visible');
  view();
});

// ---- Settings
const settings = (on: boolean) => {
  map.classList.remove('walking');
  cover.classList.toggle('off', !on);
};
$('.corner').onclick = () => settings(true);
$('[data-do=close]').onclick = () => settings(false);
cover.onclick = (e) => e.target === cover && settings(false);
addEventListener('keydown', (e) => e.key === 'Escape' && settings(cover.classList.contains('off')));
const grown = $('.grown');
grown.onclick = () => grown.setAttribute('aria-expanded', String(!$('.more').classList.toggle('off')));
const volume = $<HTMLInputElement>('input');
volume.value = String(Number(localStorage.getItem('zb2_volume') ?? 0.7) * 100);
volume.oninput = () => localStorage.setItem('zb2_volume', String(Number(volume.value) / 100));
$('[data-do=all]').onclick = () => {
  openAll(!progress().all);
  if (along.length) refresh();
  $('[data-do=all]').setAttribute('aria-pressed', String(progress().all));
};
$('[data-do=all]').setAttribute('aria-pressed', String(progress().all));
// Held for a moment, so nobody loses everything by a stray tap
const over = $('[data-do=over]');
let hold = 0;
const begin = () => {
  clearTimeout(hold);
  over.classList.add('holding');
  hold = window.setTimeout(() => {
    startOver();
    over.classList.remove('holding');
    settings(false);
    location.hash = '';
    view();
  }, 1500);
};
const end = () => {
  clearTimeout(hold);
  over.classList.remove('holding');
};
over.addEventListener('pointerdown', begin);
for (const t of ['pointerup', 'pointerleave', 'pointercancel', 'keyup', 'blur']) over.addEventListener(t, end);
over.addEventListener('keydown', (e) => !e.repeat && [' ', 'Enter'].includes(e.key) && begin());
app.addEventListener('contextmenu', (e) => e.preventDefault());

view();
const won = new URLSearchParams(location.search).get('won');
if (won) {
  // Only once: not again after going back or loading the page afresh
  history.replaceState(null, '', mapPage());
  if (!map.classList.contains('off')) walkOn(won);
}
