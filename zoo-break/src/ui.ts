import { detectMobileTouch } from './layout';

export type QualityMode = 'auto' | 'high' | 'eco';

export interface InputState {
  dx: number;
  dz: number;
  sprint: boolean;
}

export interface HudCallbacks {
  onRetry: () => void;
  onQualityChange: (mode: QualityMode) => void;
  onBreakFreeTap: () => void;
}

export class GameUI {
  private cagesPill = document.getElementById('cages-pill')!;
  private keyPill = document.getElementById('key-pill')!;
  private statusPill = document.getElementById('status-pill')!;
  private fpsPill = document.getElementById('fps-pill')!;
  private qualityBtn = document.getElementById('quality-btn') as HTMLButtonElement;
  private breakfreeBanner = document.getElementById('breakfree-banner')!;
  private breakfreeBtn = document.getElementById('breakfree-btn') as HTMLButtonElement;
  private breakfreeFill = document.getElementById('breakfree-fill')!;
  private overlay = document.getElementById('overlay')!;
  private overlayBadge = document.getElementById('overlay-badge')!;
  private overlayTitle = document.getElementById('overlay-title')!;
  private overlayDesc = document.getElementById('overlay-desc')!;
  private overlayStats = document.getElementById('overlay-stats')!;
  private retryBtn = document.getElementById('retry-btn') as HTMLButtonElement;
  private joystick = document.getElementById('joystick')!;
  private joystickKnob = document.getElementById('joystick-knob')!;
  private sprintBtn = document.getElementById('sprint-btn') as HTMLButtonElement;

  private keys = new Set<string>();
  private stickVec = { x: 0, z: 0 };
  private stickPointerId: number | null = null;
  private touchSprint = false;
  private qualityMode: QualityMode = 'auto';
  private fpsAccum = 0;
  private fpsFrames = 0;
  private onBreakFreeTap: () => void;

  constructor(callbacks: HudCallbacks) {
    this.onBreakFreeTap = callbacks.onBreakFreeTap;

    if (detectMobileTouch()) {
      document.body.classList.add('is-touch');
    }

    window.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) {
        e.preventDefault();
      }
      if (!e.repeat && [' ', 'shift', 'w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
        this.onBreakFreeTap();
      }
      this.keys.add(k);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.touchSprint = false;
      this.sprintBtn.classList.remove('active');
    });

    this.retryBtn.addEventListener('click', () => {
      this.hideOverlay();
      callbacks.onRetry();
    });

    this.breakfreeBtn.addEventListener('click', () => this.onBreakFreeTap());

    this.qualityBtn.addEventListener('click', () => {
      const order: QualityMode[] = ['auto', 'high', 'eco'];
      this.qualityMode = order[(order.indexOf(this.qualityMode) + 1) % order.length];
      this.qualityBtn.textContent = `Quality: ${this.qualityMode[0].toUpperCase()}${this.qualityMode.slice(1)}`;
      callbacks.onQualityChange(this.qualityMode);
    });

    this.bindTouchControls();
  }

  private bindTouchControls(): void {
    const maxR = 34;

    const updateStick = (clientX: number, clientY: number) => {
      const rect = this.joystick.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let ox = clientX - cx;
      let oy = clientY - cy;
      const len = Math.hypot(ox, oy);
      if (len > maxR) {
        ox = (ox / len) * maxR;
        oy = (oy / len) * maxR;
      }
      this.joystickKnob.style.transform = `translate(${ox.toFixed(1)}px, ${oy.toFixed(1)}px)`;
      this.stickVec.x = ox / maxR;
      this.stickVec.z = oy / maxR;
    };

    const resetStick = () => {
      this.stickPointerId = null;
      this.stickVec.x = 0;
      this.stickVec.z = 0;
      this.joystickKnob.style.transform = 'translate(0px, 0px)';
    };

    this.joystick.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.stickPointerId = e.pointerId;
      this.joystick.setPointerCapture(e.pointerId);
      updateStick(e.clientX, e.clientY);
    });
    this.joystick.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.stickPointerId) return;
      updateStick(e.clientX, e.clientY);
    });
    this.joystick.addEventListener('pointerup', (e) => {
      if (e.pointerId === this.stickPointerId) resetStick();
    });
    this.joystick.addEventListener('pointercancel', (e) => {
      if (e.pointerId === this.stickPointerId) resetStick();
    });

    this.sprintBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.touchSprint = true;
      this.sprintBtn.classList.add('active');
      this.onBreakFreeTap();
    });
    const endSprint = () => {
      this.touchSprint = false;
      this.sprintBtn.classList.remove('active');
    };
    this.sprintBtn.addEventListener('pointerup', endSprint);
    this.sprintBtn.addEventListener('pointercancel', endSprint);
    this.sprintBtn.addEventListener('pointerleave', endSprint);
  }

  getInput(): InputState {
    let dx = this.stickVec.x;
    let dz = this.stickVec.z;

    if (this.keys.has('w') || this.keys.has('arrowup')) dz -= 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) dz += 1;
    if (this.keys.has('a') || this.keys.has('arrowleft')) dx -= 1;
    if (this.keys.has('d') || this.keys.has('arrowright')) dx += 1;

    const len = Math.hypot(dx, dz);
    if (len > 1) {
      dx /= len;
      dz /= len;
    }

    const sprint = this.touchSprint || this.keys.has('shift') || this.keys.has(' ');
    return { dx, dz, sprint };
  }

  setCages(used: number, max = 3): void {
    const slots = this.cagesPill.querySelectorAll('.cage-slot');
    slots.forEach((slot, i) => {
      slot.classList.toggle('used', i < used);
    });
    this.cagesPill.title = `${Math.max(0, max - used)} of ${max} cage escapes left`;
  }

  setBreakFree(active: boolean, progress = 0): void {
    this.breakfreeBanner.classList.toggle('hidden', !active);
    this.breakfreeFill.style.width = `${Math.round(Math.max(0, Math.min(1, progress)) * 100)}%`;
  }

  setKeys(collected: number, total: number): void {
    this.keyPill.innerHTML = `🔑 <span>${collected} / ${total}</span>`;
  }

  setStatus(text: string, variant: 'default' | 'hidden' | 'alert' | 'open' | 'invuln'): void {
    this.statusPill.textContent = text;
    this.statusPill.className = 'pill pill-status';
    if (variant === 'hidden') this.statusPill.classList.add('hidden-state');
    if (variant === 'alert') this.statusPill.classList.add('alert-state');
    if (variant === 'open') this.statusPill.classList.add('open-state');
    if (variant === 'invuln') this.statusPill.classList.add('invuln-state');
  }

  tickFps(dt: number): void {
    this.fpsAccum += dt;
    this.fpsFrames += 1;
    if (this.fpsAccum >= 0.45) {
      const fps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsPill.textContent = `${fps} fps`;
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }
  }

  showResult(won: boolean, elapsedSec: number, engineLabel: string, hiddenSec: number, cagesUsed: number): void {
    this.setBreakFree(false, 0);
    this.overlayBadge.textContent = engineLabel;
    this.overlayTitle.textContent = won ? 'Escaped!' : 'Caged!';
    this.overlayDesc.textContent = won
      ? 'You slipped through the tall grass, shook off the keeper, and broke out of the Savanna courtyard.'
      : 'Caught three times! Duck into the tall grass along the fence bend to break the keeper’s line of sight.';
    this.overlayStats.innerHTML = `
      <span class="stat-chip">Time: ${elapsedSec.toFixed(1)}s</span>
      <span class="stat-chip">Stealth cover: ${hiddenSec.toFixed(1)}s</span>
      <span class="stat-chip">Cages: ${cagesUsed} / 3</span>
    `;
    this.overlay.classList.remove('hidden');
  }

  hideOverlay(): void {
    this.overlay.classList.add('hidden');
  }
}
