import { ICON } from '../icons';
import type { Area, Marker } from './pointer';
import { ANIMAL_ROSTER, type AnimalId } from '../types';

/** Small pictures, so nothing in the level has to be read. */
export const PICTURE = {
  lighthouse: '<svg viewBox="0 0 40 40"><path d="M14 36 17 14h6l3 22z" fill="#fff"/><path d="m16.400 18-.8 6h8.800l-.8-6zM15 29l-.9 7h11.800L25 29z" fill="#d9412f"/><path d="M17 8h6v6h-6z" fill="#ffd54a"/><path d="M15 8 20 3l5 5z" fill="#d9412f"/><path d="M27 10l9-4v9zM13 10 4 6v9z" fill="#ffd54a" opacity=".75"/></svg>',
  lever: '<svg viewBox="0 0 40 40"><path d="M6 28h28v7H6z" fill="#4a4640"/><path d="m19 28 8-17" stroke="#4a4640" stroke-width="4"/><circle cx="28" cy="9" r="6" fill="#e5482f"/></svg>',
  key: ICON.key,
  gate: '<svg viewBox="0 0 40 40"><path d="M5 35V9h5v26zm25 0V9h5v26z" fill="#8a6a4b"/><path d="M12 35V16q8-9 16 0v19M16 35V13m4 22V11m4 24V13" fill="none" stroke="#f0b429" stroke-width="2.600"/></svg>',
} as const;
export type Picture = keyof typeof PICTURE | AnimalId;

export interface HudEvents {
  ability: () => void;
  openPicker: () => void;
  pick: (id: AnimalId) => void;
  closePicker: () => void;
  wriggle: () => void;
  pause: (on: boolean) => void;
  restart: () => void;
  freeCamera: () => void;
  /** Back to the map, and on from a level that's been won. */
  map: () => void;
  next: () => void;
  speed: () => void;
  speedTest: () => void;
  volume: (v: number) => void;
}

const show = (e: HTMLElement, on: boolean) => e.classList.toggle('off', !on);

/** Works the moment it's touched, whatever other fingers are doing. (A click only ever comes from the first finger.) */
function press(button: HTMLElement, f: () => void): void {
  button.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    f();
  });
  // From the keyboard
  button.addEventListener('click', (ev) => ev.detail === 0 && f());
}

/** Everything drawn over the level: goal, catches, buttons, the animal picker, bubbles. */
export class LevelHud {
  readonly stick = { x: 0, y: 0 };
  private readonly el: Record<string, HTMLElement> = {};
  private portraits: Partial<Record<AnimalId, string>> = {};
  private caughtShown = 0;

  constructor(root: HTMLElement, private readonly on: HudEvents) {
    root.insertAdjacentHTML(
      'beforeend',
      `<div class="lv off" data-id="all">
        <div class="lv-top"><div class="lv-pill" data-id="nets" aria-label="Times caught"><i></i><i></i><i></i></div><div class="lv-pill" data-id="key" aria-label="Keys"></div></div>
        <button class="lv-round lv-pause" data-id="pauseBtn" aria-label="Pause">${ICON.pause}</button>
        <button class="lv-round lv-free" data-id="free" aria-label="Back to the game">${ICON.close}</button>
        <div class="lv-help">Drag to turn · right-drag or two fingers to move · scroll or pinch to zoom</div>
        <div class="lv-goal" data-id="goal"><b data-id="goalArrow"></b><span data-id="goalPic"></span></div>
        <button class="lv-bubble off" data-id="bubble" aria-label="Switch animal"></button>
        <div class="lv-stick" data-id="stick" aria-hidden="true"><i></i></div>
        <div class="lv-buttons">
          <button class="lv-round lv-swap off" data-id="swap" aria-label="Choose animal"></button>
          <button class="lv-round lv-ability" data-id="ability" aria-label="Trick"><span></span><em></em></button>
        </div>
        <button class="lv-net off" data-id="net" aria-label="Wriggle free"><span>👆</span><div><i></i></div></button>
        <div class="lv-cover off" data-id="picker"><div class="lv-cards"></div></div>
        <div class="lv-cover off" data-id="paused"><div class="panel" role="dialog" aria-label="Paused">
          <button class="btn" style="--size:118px" data-id="resume" aria-label="Keep playing">${ICON.play}</button>
          <div class="row"><button class="btn plain" style="--size:72px" data-id="toMap" aria-label="Back to the map">${ICON.map}</button>
          <button class="btn plain" style="--size:72px" data-id="again" aria-label="Start again">${ICON.again}</button>
          <button class="btn plain" style="--size:72px" data-id="look" aria-label="Look around">${ICON.camera}</button></div>
          <label class="sound">${ICON.sound}<input type="range" min="0" max="100" data-id="volume" aria-label="Volume"></label>
          <button class="grown" data-id="grown" aria-expanded="false">For grown-ups</button><div class="more off" data-id="more"><button class="text-btn lv-small" data-id="speed">Speed display</button><button class="text-btn" data-id="speedTest">Speed test</button><span data-id="links"></span></div></div></div>
        <div class="lv-win off" data-id="win"><button class="btn plain" style="--size:76px" data-id="again2" aria-label="Play again">${ICON.again}</button>
          <button class="btn" style="--size:124px" data-id="next" aria-label="Next"></button></div>
        <div class="lv-leaves" data-id="leaves"></div>
      </div>`,
    );
    root.querySelectorAll<HTMLElement>('.lv [data-id], .lv').forEach((e) => (this.el[e.dataset.id!] = e));
    const e = this.el;
    press(e.ability, on.ability);
    press(e.swap, on.openPicker);
    press(e.free, on.freeCamera);
    press(e.look, () => {
      on.pause(false);
      on.freeCamera();
    });
    press(e.grown, () => e.grown.setAttribute('aria-expanded', String(!e.more.classList.toggle('off'))));
    press(e.toMap, on.map);
    press(e.next, on.next);
    press(e.pauseBtn, () => on.pause(true));
    press(e.resume, () => on.pause(false));
    for (const b of [e.again, e.again2]) press(b, on.restart);
    press(e.speed, on.speed);
    press(e.speedTest, on.speedTest);
    e.picker.addEventListener('pointerdown', (ev) => ev.target === e.picker && on.closePicker());
    // In the net, a tap anywhere helps: small hands don't have to find a button. The trick button already does by itself.
    addEventListener('pointerdown', (ev) => {
      const at = ev.target as Element;
      if (!e.net.classList.contains('off') && !at.closest?.('.lv-ability, .lv-pause, .lv-free, .lv-cover')) on.wriggle();
    });
    e.net.addEventListener('click', (ev) => ev.detail === 0 && on.wriggle());
    // Holding a finger still mustn't bring up the browser's own menu, which would let go of the stick.
    e.all.addEventListener('contextmenu', (ev) => ev.preventDefault());
    e.volume.oninput = () => on.volume(Number((e.volume as HTMLInputElement).value) / 100);
    this.bindStick(e.stick);
  }

  private bindStick(zone: HTMLElement): void {
    const knob = zone.firstElementChild as HTMLElement;
    let id: number | null = null;
    const aim = (ev: PointerEvent) => {
      const r = zone.getBoundingClientRect();
      const dx = ev.clientX - r.left - r.width / 2;
      const dy = ev.clientY - r.top - r.height / 2;
      const k = Math.min(1, 46 / (Math.hypot(dx, dy) || 1)) / 46;
      this.stick.x = dx * k;
      this.stick.y = dy * k;
      knob.style.translate = `${this.stick.x * 46}px ${this.stick.y * 46}px`;
    };
    zone.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      // A second finger landing here doesn't take over.
      if (id !== null) return;
      id = ev.pointerId;
      zone.setPointerCapture(id);
      aim(ev);
    });
    zone.addEventListener('pointermove', (ev) => ev.pointerId === id && aim(ev));
    for (const end of ['pointerup', 'pointercancel'] as const)
      zone.addEventListener(end, (ev) => {
        if (ev.pointerId !== id) return;
        id = null;
        this.stick.x = this.stick.y = 0;
        knob.style.translate = '';
      });
  }

  private shown: [AnimalId, AnimalId[]] = ['monkey', ['monkey']];

  ready(portraits: Record<'monkey' | 'penguin', string>, volume: number, links: string, next: boolean): void {
    this.portraits = portraits;
    this.setAnimal(...this.shown);
    (this.el.volume as HTMLInputElement).value = String(volume * 100);
    this.el.links.innerHTML = links;
    this.el.next.innerHTML = next ? ICON.play : ICON.map;
    show(this.el.all, true);
    document.getElementById('curtain')?.classList.remove('visible');
  }

  private picture(p: Picture): string {
    const face = this.portraits[p as AnimalId];
    return face ? `<img src="${face}" alt="">` : PICTURE[p as keyof typeof PICTURE];
  }

  setAnimal(id: AnimalId, team: AnimalId[]): void {
    this.shown = [id, team];
    this.el.ability.firstElementChild!.textContent = ANIMAL_ROSTER[id].abilityIcon;
    this.el.ability.setAttribute('aria-label', ANIMAL_ROSTER[id].abilityName);
    this.el.swap.innerHTML = this.picture(id);
    show(this.el.swap, team.length > 1);
  }

  /** Somebody new joined: makes the button to change animals stand out for a while. */
  showSwap(): void {
    this.el.swap.animate([{ scale: 1 }, { scale: 1.28 }, { scale: 1 }], { duration: 750, iterations: 7, easing: 'ease-in-out' });
  }

  setCooldown(part: number): void {
    (this.el.ability.lastElementChild as HTMLElement).style.height = `${part * 100}%`;
  }

  setCaught(times: number): void {
    [...this.el.nets.children].forEach((c, i) => c.classList.toggle('hit', i < times));
    if (times > this.caughtShown) this.el.nets.animate([{ scale: 1.35 }, { scale: 1 }], 500);
    this.caughtShown = times;
  }

  /** Just looking around: nothing to count. */
  hideScore(): void {
    show(this.el.nets, false);
    show(this.el.key, false);
  }

  setKeys(got: number, of: number): void {
    this.el.key.innerHTML = Array.from({ length: of }, (_, i) => `<span${i < got ? ' class="got"' : ''}>${ICON.key}</span>`).join('');
    if (got) this.el.key.animate([{ scale: 1.25 }, { scale: 1 }], 500);
  }

  /** Points at the next thing to do, from the edge of the screen. Hidden when there's no marker. */
  setGoal(p: Picture | null, marker: Marker | null): void {
    show(this.el.goal, !!p && !!marker);
    if (!p || !marker) return;
    if (this.el.goal.dataset.p !== p) {
      this.el.goal.dataset.p = p;
      this.el.goalPic.innerHTML = this.picture(p);
    }
    this.el.goal.style.translate = `${marker.x}px ${marker.y}px`;
    this.el.goalArrow.style.rotate = `${marker.turn}deg`;
  }

  private areas: Area[] = [];
  private asked = 0;
  /** Where the buttons and counters are, for the marker to keep clear of. Looked up a few times a second. */
  taken(): Area[] {
    if (this.asked++ % 15 === 0)
      this.areas = [...this.el.all.querySelectorAll<HTMLElement>('.lv-pill, .lv-pause, .lv-round, .lv-stick, .lv-speed, button:not(.lv-bubble)')]
        .filter((e) => !e.closest('.off, [hidden]'))
        .map((e) => e.getBoundingClientRect())
        .filter((r) => r.width > 0);
    return this.areas;
  }

  /** A picture over the animal's head. Tapping an animal in it switches to that animal. */
  setBubble(p: Picture | null, x = 0, y = 0): void {
    const b = this.el.bubble;
    show(b, p !== null);
    if (!p) return;
    b.style.translate = `${Math.max(50, Math.min(innerWidth - 50, x))}px ${Math.max(100, y)}px`;
    if (b.dataset.p === p) return;
    b.dataset.p = p;
    b.innerHTML = this.picture(p);
    const animal = p in this.portraits;
    b.classList.toggle('tap', animal);
    b.onpointerdown = (ev) => {
      ev.preventDefault();
      if (animal) this.on.pick(p as AnimalId);
    };
  }

  openPicker(team: AnimalId[], now: AnimalId, allowed: (id: AnimalId) => boolean): void {
    const cards = this.el.picker.firstElementChild!;
    cards.innerHTML = '';
    for (const id of team) {
      const b = document.createElement('button');
      b.className = 'lv-card';
      b.disabled = !allowed(id);
      b.classList.toggle('now', id === now);
      b.setAttribute('aria-label', ANIMAL_ROSTER[id].name);
      b.innerHTML = `${this.picture(id)}<span>${ANIMAL_ROSTER[id].abilityIcon} ${id === 'penguin' ? '🌊' : '🧗'}</span>`;
      press(b, () => !b.disabled && this.on.pick(id));
      cards.append(b);
    }
    show(this.el.picker, true);
    this.el.all.classList.add('picking');
    (cards.querySelector('.lv-card:not(.now):not(:disabled)') as HTMLElement | null)?.focus();
  }
  closePicker(): void {
    show(this.el.picker, false);
    this.el.all.classList.remove('picking');
  }

  /** Clears the screen for looking around. */
  setFree(on: boolean): void {
    this.el.all.classList.toggle('free', on);
  }

  setPaused(on: boolean): void {
    show(this.el.paused, on);
  }

  setNet(part: number | null): void {
    show(this.el.net, part !== null);
    if (part !== null) (this.el.net.querySelector('div i') as HTMLElement).style.width = `${part * 100}%`;
  }

  /** Leaves sweep over the screen, `midway` runs while it's covered. */
  sweep(midway: () => void): void {
    const l = this.el.leaves;
    l.classList.remove('go');
    void l.offsetWidth;
    l.classList.add('go');
    setTimeout(midway, 450);
  }

  /** Nothing covers the celebration: every button goes, and after a while two come up: go on, or play again. */
  setWon(on: boolean): void {
    this.el.all.classList.toggle('won', on);
    show(this.el.win, on);
  }
}
