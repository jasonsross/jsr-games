import { detectMobileTouch } from './layout';
import { PLAYABLE_ANIMALS, PlayableAnimalDef, PlayableAnimalId } from './animals/AnimalCatalog';

export type QualityMode = 'auto' | 'high' | 'eco';
export type ZoomPreset = 'close' | 'med' | 'wide';

export interface InputState {
  dx: number;
  dz: number;
  hasDirectInput: boolean;
}

export interface HudCallbacks {
  onRetry: () => void;
  onQualityChange: (mode: QualityMode) => void;
  onZoomChange: (preset: ZoomPreset) => void;
  onAnimalSelect: (id: PlayableAnimalId) => void;
  onBiomeToggle: () => void;
  onMuteToggle: () => boolean;
  onBreakFreeTap: () => void;
  onDashTrigger: () => void;
  onItemTrigger: () => void;
}

const ZOOM_ORDER: ZoomPreset[] = ['close', 'med', 'wide'];
const ZOOM_LABELS: Record<ZoomPreset, string> = {
  close: '🔍 Close',
  med: '🔍 Med',
  wide: '🔍 Wide',
};

export class GameUI {
  private netsPill = document.getElementById('nets-pill')!;
  private keyPill = document.getElementById('key-pill')!;
  private statusPill = document.getElementById('status-pill')!;
  private fpsPill = document.getElementById('fps-pill')!;
  private animalBtn = document.getElementById('animal-btn') as HTMLButtonElement;
  private zoomBtn = document.getElementById('zoom-btn') as HTMLButtonElement;
  private biomeBtn = document.getElementById('biome-btn') as HTMLButtonElement;
  private muteBtn = document.getElementById('mute-btn') as HTMLButtonElement;
  private qualityBtn = document.getElementById('quality-btn') as HTMLButtonElement;
  private animalModal = document.getElementById('animal-modal')!;
  private animalGrid = document.getElementById('animal-grid')!;
  private animalCloseBtn = document.getElementById('animal-close-btn') as HTMLButtonElement;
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
  private dashBtn = document.getElementById('dash-btn') as HTMLButtonElement;
  private dashIcon = document.getElementById('dash-icon')!;
  private dashLabel = document.getElementById('dash-label')!;
  private itemBtn = document.getElementById('item-btn') as HTMLButtonElement;
  private itemLabel = document.getElementById('item-label')!;
  readonly minimapCanvas = document.getElementById('minimap') as HTMLCanvasElement;

  private keys = new Set<string>();
  private stickVec = { x: 0, z: 0 };
  private stickPointerId: number | null = null;
  private qualityMode: QualityMode = 'auto';
  private zoomPreset: ZoomPreset = 'med';
  private currentAnimalId: PlayableAnimalId = 'monkey';
  private currentAbilityName = 'Peel';
  private fpsAccum = 0;
  private fpsFrames = 0;
  private callbacks: HudCallbacks;

  constructor(callbacks: HudCallbacks) {
    this.callbacks = callbacks;

    if (detectMobileTouch()) {
      document.body.classList.add('is-touch');
    }

    // Restore persisted zoom preference if valid
    try {
      const savedZoom = window.localStorage.getItem('zb_zoom') as ZoomPreset | null;
      if (savedZoom && ZOOM_ORDER.includes(savedZoom)) {
        this.zoomPreset = savedZoom;
      }
    } catch {
      // ignore storage errors
    }
    this.zoomBtn.textContent = ZOOM_LABELS[this.zoomPreset];

    window.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) {
        e.preventDefault();
      }
      if (!e.repeat) {
        if (k === 'escape' && !this.animalModal.classList.contains('hidden')) {
          this.animalModal.classList.add('hidden');
          return;
        }
        if (k === 'z') {
          this.cycleZoom();
          return;
        }
        if ([' ', 'shift', 'w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
          this.callbacks.onBreakFreeTap();
        }
        if (k === 'shift' || k === ' ') {
          this.callbacks.onDashTrigger();
        }
        if (k === 'e' || k === 'q') {
          this.callbacks.onItemTrigger();
        }
      }
      this.keys.add(k);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => {
      this.keys.clear();
    });

    this.retryBtn.addEventListener('click', () => {
      this.hideOverlay();
      this.callbacks.onRetry();
    });

    this.breakfreeBtn.addEventListener('click', () => this.callbacks.onBreakFreeTap());

    this.zoomBtn.addEventListener('click', () => this.cycleZoom());

    this.animalBtn.addEventListener('click', () => {
      this.renderAnimalGrid();
      this.animalModal.classList.remove('hidden');
    });
    this.animalCloseBtn.addEventListener('click', () => {
      this.animalModal.classList.add('hidden');
    });
    this.animalModal.addEventListener('click', (e) => {
      if (e.target === this.animalModal) {
        this.animalModal.classList.add('hidden');
      }
    });

    this.biomeBtn.addEventListener('click', () => this.callbacks.onBiomeToggle());

    this.muteBtn.addEventListener('click', () => {
      const muted = this.callbacks.onMuteToggle();
      this.muteBtn.textContent = muted ? '🔇' : '🔊';
    });

    this.qualityBtn.addEventListener('click', () => {
      const order: QualityMode[] = ['auto', 'high', 'eco'];
      this.qualityMode = order[(order.indexOf(this.qualityMode) + 1) % order.length];
      this.qualityBtn.textContent = `Quality: ${this.qualityMode[0].toUpperCase()}${this.qualityMode.slice(1)}`;
      this.callbacks.onQualityChange(this.qualityMode);
    });

    this.dashBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.dashBtn.classList.add('active');
      this.callbacks.onBreakFreeTap();
      this.callbacks.onDashTrigger();
    });
    const endDash = () => this.dashBtn.classList.remove('active');
    this.dashBtn.addEventListener('pointerup', endDash);
    this.dashBtn.addEventListener('pointercancel', endDash);
    this.dashBtn.addEventListener('pointerleave', endDash);

    this.itemBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.callbacks.onItemTrigger();
    });

    this.bindJoystick();
    this.renderAnimalGrid();
  }

  getZoomPreset(): ZoomPreset {
    return this.zoomPreset;
  }

  private cycleZoom(): void {
    this.zoomPreset = ZOOM_ORDER[(ZOOM_ORDER.indexOf(this.zoomPreset) + 1) % ZOOM_ORDER.length];
    this.zoomBtn.textContent = ZOOM_LABELS[this.zoomPreset];
    try {
      window.localStorage.setItem('zb_zoom', this.zoomPreset);
    } catch {
      // ignore
    }
    this.callbacks.onZoomChange(this.zoomPreset);
  }

  private renderAnimalGrid(): void {
    this.animalGrid.innerHTML = '';
    for (const animal of PLAYABLE_ANIMALS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `animal-card${animal.id === this.currentAnimalId ? ' selected' : ''}`;
      btn.innerHTML = `
        <div class="animal-card-head">
          <span>${animal.emoji} ${animal.name}</span>
          <span class="animal-card-ability">${animal.abilityIcon} ${animal.abilityName}</span>
        </div>
        <div class="animal-card-meta">${animal.meta}</div>
        <div class="animal-card-desc">${animal.desc}</div>
      `;
      btn.addEventListener('click', () => {
        this.animalModal.classList.add('hidden');
        this.callbacks.onAnimalSelect(animal.id);
      });
      this.animalGrid.appendChild(btn);
    }
  }

  setAnimal(def: PlayableAnimalDef): void {
    this.currentAnimalId = def.id;
    this.currentAbilityName = def.abilityName;
    this.animalBtn.textContent = `${def.emoji} ${def.name}`;
    this.dashIcon.textContent = def.abilityIcon;
    this.dashLabel.textContent = def.abilityName;
    this.dashBtn.title = `${def.name} ${def.abilityName} (Shift / Space)`;
    this.renderAnimalGrid();
  }

  private bindJoystick(): void {
    const maxR = 32;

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
      e.stopPropagation();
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

    return { dx, dz, hasDirectInput: len > 0.08 };
  }

  setBiomeLabel(isNight: boolean, label: string): void {
    this.biomeBtn.textContent = `${isNight ? '🌙' : '☀️'} ${label.split(' ')[0]}`;
    this.biomeBtn.classList.toggle('night', isNight);
  }

  setNets(used: number, max = 3): void {
    if (this.netsPill.children.length !== max) {
      this.netsPill.innerHTML = '';
      for (let i = 0; i < max; i++) {
        const span = document.createElement('span');
        span.className = 'net-slot';
        span.dataset.idx = String(i);
        this.netsPill.appendChild(span);
      }
    }
    const slots = this.netsPill.querySelectorAll('.net-slot');
    slots.forEach((slot, i) => {
      slot.classList.toggle('used', i < used);
    });
    this.netsPill.title = `${Math.max(0, max - used)} of ${max} net escapes left`;
  }

  setDashCooldown(remainingSec: number): void {
    const onCd = remainingSec > 0.05;
    this.dashBtn.classList.toggle('cooldown', onCd);
    this.dashLabel.textContent = onCd ? `${remainingSec.toFixed(1)}s` : this.currentAbilityName;
  }

  setItemState(hasBox: boolean, disguiseRemaining: number): void {
    this.itemBtn.classList.toggle('empty', !hasBox && disguiseRemaining <= 0);
    this.itemBtn.classList.toggle('active-disguise', disguiseRemaining > 0);
    if (disguiseRemaining > 0) {
      this.itemLabel.textContent = `${disguiseRemaining.toFixed(1)}s`;
    } else if (hasBox) {
      this.itemLabel.textContent = 'Box (E)';
    } else {
      this.itemLabel.textContent = 'Empty';
    }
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

  showResult(won: boolean, elapsedSec: number, biomeLabel: string, hiddenSec: number, netsUsed: number, maxNets = 3): void {
    this.setBreakFree(false, 0);
    this.overlayBadge.textContent = `${biomeLabel} · Zoo Break`;
    this.overlayTitle.textContent = won ? 'Escaped!' : 'Netted!';
    this.overlayDesc.textContent = won
      ? 'You outsmarted the keeper, dodged the net, and broke out through the courtyard gate.'
      : `Caught in the net ${maxNets} times! Use tall grass, fences, your animal ability, or the Cardboard Box disguise to shake the keeper.`;
    this.overlayStats.innerHTML = `
      <span class="stat-chip">Time: ${elapsedSec.toFixed(1)}s</span>
      <span class="stat-chip">Stealth: ${hiddenSec.toFixed(1)}s</span>
      <span class="stat-chip">Nets: ${netsUsed} / ${maxNets}</span>
    `;
    this.overlay.classList.remove('hidden');
  }

  hideOverlay(): void {
    this.overlay.classList.add('hidden');
  }
}
