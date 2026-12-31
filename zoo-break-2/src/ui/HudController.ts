import { ANIMAL_ROSTER, type AnimalId, type GameSettings, type QualityTier } from '../types';

export interface HudCallbacks {
  onSwitchAnimal: (target?: AnimalId) => void;
  onAbility: () => void;
  onEscapeTap: () => void;
  onPauseToggle: () => void;
  onRestart: () => void;
  onSettingsChange: (settings: GameSettings) => void;
}

export class HudController {
  readonly touchVector = { x: 0, y: 0 };

  private readonly loadingOverlay = document.getElementById('loading-overlay')!;
  private readonly loaderFill = document.getElementById('loader-fill')!;
  private readonly hudEl = document.getElementById('hud')!;
  private readonly squadBar = document.getElementById('squad-bar')!;
  private readonly touchControls = document.getElementById('touch-controls')!;
  private readonly toastBanner = document.getElementById('toast-banner')!;
  private readonly escapePrompt = document.getElementById('escape-prompt')!;
  private readonly escapeTapBtn = document.getElementById('btn-escape-tap')!;
  private readonly escapeFill = document.getElementById('escape-fill')!;

  private readonly keyPill = document.getElementById('hud-key')!;
  private readonly keyText = document.getElementById('hud-key-text')!;
  private readonly goalIcon = document.getElementById('hud-goal-icon')!;
  private readonly goalText = document.getElementById('hud-goal-text')!;
  private readonly heartEls = Array.from(document.querySelectorAll<HTMLElement>('#hud-nets .heart'));

  private readonly btnMonkey = document.getElementById('btn-monkey')!;
  private readonly btnPenguin = document.getElementById('btn-penguin')!;
  private readonly btnElephant = document.getElementById('btn-elephant') as HTMLButtonElement;
  private readonly elephantSub = document.getElementById('elephant-sub')!;
  private readonly btnAbilityDesktop = document.getElementById('btn-ability-desktop')!;
  private readonly desktopAbIcon = document.getElementById('desktop-ability-icon')!;
  private readonly desktopAbName = document.getElementById('desktop-ability-name')!;
  private readonly desktopAbCd = document.getElementById('desktop-ability-cd')!;

  private readonly touchSwitchBtn = document.getElementById('touch-switch')!;
  private readonly touchSwitchIcon = document.getElementById('touch-switch-icon')!;
  private readonly touchAbBtn = document.getElementById('touch-ability')!;
  private readonly touchAbIcon = document.getElementById('touch-ability-icon')!;
  private readonly touchAbLabel = document.getElementById('touch-ability-label')!;
  private readonly touchAbCd = document.getElementById('touch-ability-cd')!;

  private readonly joystickZone = document.getElementById('joystick-zone')!;
  private readonly joystickKnob = document.getElementById('joystick-knob')!;

  private readonly pauseOverlay = document.getElementById('pause-overlay')!;
  private readonly winOverlay = document.getElementById('win-overlay')!;
  private readonly winStats = document.getElementById('win-stats')!;

  private readonly optVolume = document.getElementById('opt-volume') as HTMLInputElement;
  private readonly optMuted = document.getElementById('opt-muted') as HTMLInputElement;
  private readonly optReduced = document.getElementById('opt-reduced') as HTMLInputElement;
  private readonly optQuality = document.getElementById('opt-quality') as HTMLSelectElement;

  private settings: GameSettings;
  private readonly cb: HudCallbacks;
  private unlockedAnimals: AnimalId[] = ['monkey', 'penguin'];
  private hasKey = false;
  private toastTimer: number | null = null;
  private joyPointerId: number | null = null;
  private joyOrigin = { x: 0, y: 0 };
  private readonly joyMaxR = 46;

  constructor(initialSettings: GameSettings, cb: HudCallbacks) {
    this.settings = { ...initialSettings };
    this.cb = cb;

    this.optVolume.value = String(Math.round(this.settings.volume * 100));
    this.optMuted.checked = this.settings.muted;
    this.optReduced.checked = this.settings.reducedMotion;
    this.optQuality.value = this.settings.quality;

    this.bindButtons();
    this.bindTouchJoystick();
    this.updateTouchVisibility();
    window.addEventListener('resize', () => this.updateTouchVisibility());
  }

  private updateTouchVisibility(): void {
    const isTouchLikely =
      window.matchMedia('(pointer: coarse)').matches ||
      'ontouchstart' in window ||
      window.innerWidth <= 768;
    if (!this.hudEl.classList.contains('hidden')) {
      this.touchControls.classList.toggle('hidden', !isTouchLikely);
      this.squadBar.classList.toggle('hidden', isTouchLikely);
    }
  }

  private bindButtons(): void {
    document.getElementById('btn-pause')!.addEventListener('click', () => this.cb.onPauseToggle());
    document.getElementById('btn-resume')!.addEventListener('click', () => this.cb.onPauseToggle());
    document.getElementById('btn-restart')!.addEventListener('click', () => this.cb.onRestart());
    document.getElementById('btn-play-again')!.addEventListener('click', () => this.cb.onRestart());

    this.btnMonkey.addEventListener('click', () => this.cb.onSwitchAnimal('monkey'));
    this.btnPenguin.addEventListener('click', () => this.cb.onSwitchAnimal('penguin'));
    this.btnElephant.addEventListener('click', () => this.cb.onSwitchAnimal('elephant'));
    this.btnAbilityDesktop.addEventListener('click', () => this.cb.onAbility());

    this.escapeTapBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.cb.onEscapeTap();
    });

    this.touchSwitchBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.cb.onSwitchAnimal();
    });
    this.touchAbBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.cb.onAbility();
    });

    const emitSettings = () => {
      this.settings = {
        volume: Number(this.optVolume.value) / 100,
        muted: this.optMuted.checked,
        reducedMotion: this.optReduced.checked,
        quality: this.optQuality.value as QualityTier,
      };
      this.cb.onSettingsChange({ ...this.settings });
    };
    this.optVolume.addEventListener('input', emitSettings);
    this.optMuted.addEventListener('change', emitSettings);
    this.optReduced.addEventListener('change', emitSettings);
    this.optQuality.addEventListener('change', emitSettings);
  }

  private bindTouchJoystick(): void {
    this.joystickZone.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.joyPointerId = e.pointerId;
      this.joystickZone.setPointerCapture(e.pointerId);
      const rect = this.joystickZone.getBoundingClientRect();
      this.joyOrigin.x = rect.left + rect.width * 0.5;
      this.joyOrigin.y = rect.top + rect.height * 0.5;
      this.updateJoyFromPoint(e.clientX, e.clientY);
    });

    this.joystickZone.addEventListener('pointermove', (e) => {
      if (this.joyPointerId !== e.pointerId) return;
      e.preventDefault();
      this.updateJoyFromPoint(e.clientX, e.clientY);
    });

    const endJoy = (e: PointerEvent) => {
      if (this.joyPointerId !== e.pointerId) return;
      this.joyPointerId = null;
      this.touchVector.x = 0;
      this.touchVector.y = 0;
      this.joystickKnob.style.transform = 'translate(-50%, -50%)';
    };
    this.joystickZone.addEventListener('pointerup', endJoy);
    this.joystickZone.addEventListener('pointercancel', endJoy);
  }

  private updateJoyFromPoint(cx: number, cy: number): void {
    const dx = cx - this.joyOrigin.x;
    const dy = cy - this.joyOrigin.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(this.joyMaxR, dist);
    const nx = dist > 2 ? dx / dist : 0;
    const ny = dist > 2 ? dy / dist : 0;
    this.touchVector.x = (nx * clamped) / this.joyMaxR;
    this.touchVector.y = (ny * clamped) / this.joyMaxR;
    this.joystickKnob.style.transform = `translate(calc(-50% + ${nx * clamped}px), calc(-50% + ${ny * clamped}px))`;
  }

  setLoadingProgress(pct: number): void {
    this.loaderFill.style.width = `${Math.max(10, Math.min(100, pct))}%`;
  }

  showGame(): void {
    this.loadingOverlay.classList.remove('visible');
    this.hudEl.classList.remove('hidden');
    this.updateTouchVisibility();
  }

  setPaused(paused: boolean): void {
    this.pauseOverlay.classList.toggle('visible', paused);
  }

  setWon(won: boolean, elapsedSec = 0, rescuedElephant = false): void {
    this.winOverlay.classList.toggle('visible', won);
    if (won) {
      const team = rescuedElephant ? 'Monkey, Penguin & Elephant' : 'Monkey & Penguin';
      this.winStats.textContent = `Escaped in ${elapsedSec.toFixed(1)}s! ${team} make an awesome squad.`;
    }
  }

  setUnlockedAnimals(unlocked: AnimalId[], animateNew = false): void {
    this.unlockedAnimals = [...unlocked];
    const hasElephant = unlocked.includes('elephant');
    this.btnElephant.disabled = !hasElephant;
    this.btnElephant.classList.toggle('locked', !hasElephant);
    this.btnElephant.title = hasElephant ? 'Play as Elephant (3)' : 'Rescue Elephant across the bridge! (3)';
    this.elephantSub.textContent = hasElephant ? '💨 Charge' : '🔒 Bridge';
    if (animateNew && hasElephant) {
      this.btnElephant.classList.remove('just-unlocked');
      void this.btnElephant.offsetWidth;
      this.btnElephant.classList.add('just-unlocked');
    }
    this.refreshGoalBanner();
  }

  private refreshGoalBanner(): void {
    const hasElephant = this.unlockedAnimals.includes('elephant');
    if (this.hasKey) {
      this.goalIcon.textContent = '🚪';
      this.goalText.textContent = 'Unlock the Iron Gate!';
    } else if (hasElephant) {
      this.goalIcon.textContent = '🗝️';
      this.goalText.textContent = 'Elephant rescued! Grab the Golden Key!';
    } else {
      this.goalIcon.textContent = '🗝️';
      this.goalText.textContent = 'Grab the Golden Key! (Rescue 🐘 across bridge)';
    }
  }

  setActiveAnimal(id: AnimalId): void {
    const stats = ANIMAL_ROSTER[id];
    const idx = Math.max(0, this.unlockedAnimals.indexOf(id));
    const nextId = this.unlockedAnimals[(idx + 1) % this.unlockedAnimals.length];
    const nextStats = ANIMAL_ROSTER[nextId];

    this.btnMonkey.classList.toggle('active', id === 'monkey');
    this.btnPenguin.classList.toggle('active', id === 'penguin');
    this.btnElephant.classList.toggle('active', id === 'elephant');
    this.desktopAbIcon.textContent = stats.abilityIcon;
    this.desktopAbName.textContent = stats.abilityName;

    this.touchSwitchIcon.textContent = nextStats.emoji;
    this.touchAbIcon.textContent = stats.abilityIcon;
    this.touchAbLabel.textContent = stats.abilityShort;
  }

  setKeyCollected(collected: boolean): void {
    this.hasKey = collected;
    this.keyPill.classList.toggle('collected', collected);
    this.keyText.textContent = collected ? '1 / 1' : '0 / 1';
    this.refreshGoalBanner();
  }

  setNetEscapes(remaining: number, maxEscapes = 3): void {
    this.heartEls.forEach((el, i) => {
      el.classList.toggle('hidden', i >= maxEscapes);
      el.classList.toggle('lost', i >= remaining);
    });
  }

  setAbilityCooldown(remainingSec: number): void {
    const active = remainingSec > 0.05;
    const text = active ? `${Math.ceil(remainingSec)}s` : '';
    this.desktopAbCd.textContent = text;
    this.desktopAbCd.classList.toggle('active', active);
    this.touchAbCd.textContent = text;
    this.touchAbCd.classList.toggle('active', active);
  }

  setTrappedState(trapped: boolean, taps: number, target: number): void {
    this.escapePrompt.classList.toggle('hidden', !trapped);
    const pct = target > 0 ? Math.min(100, Math.round((taps / target) * 100)) : 0;
    this.escapeFill.style.width = `${pct}%`;
    if (trapped) {
      this.squadBar.classList.add('hidden');
      this.touchControls.classList.add('hidden');
    } else {
      this.updateTouchVisibility();
    }
  }

  showToast(message: string, durationMs = 3200): void {
    this.toastBanner.textContent = message;
    this.toastBanner.classList.remove('hidden');
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastBanner.classList.add('hidden');
      this.toastTimer = null;
    }, durationMs);
  }
}
