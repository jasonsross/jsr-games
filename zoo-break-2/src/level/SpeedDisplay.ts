import type * as THREE from 'three';

/** Numbers about how smoothly the game runs, for trying it on real phones. A screenshot of it says all we need. */
export class SpeedDisplay {
  private readonly el = document.createElement('div');
  private readonly frames: number[] = [];
  private last = 0;
  private told = 0;
  private slowest = { fps: 999, at: '' };
  /** Pictures that came late while running, which is when it shows. */
  private late = { n: 0, of: 0, worst: 0, at: '' };
  private readonly chip: string;
  private started = performance.now();
  /** Seconds from opening the page until you could play, and until the last texture was in. */
  private readonly load = { ready: 0, all: 0 };

  constructor(root: HTMLElement, private readonly renderer: THREE.WebGLRenderer, private readonly where: () => number[], private readonly textureBytes: () => number) {
    this.el.className = 'lv-speed';
    // Over the game's markers, under its menus
    root.insertBefore(this.el, root.querySelector('.lv-cover'));
    const gl = renderer.getContext();
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    this.chip = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)).replace(/^ANGLE \((.*)\)$/, '$1').slice(0, 44);
    this.show(new URLSearchParams(location.search).has('stats') || localStorage.getItem('zb2_speed') === '1');
  }

  get on(): boolean {
    return !this.el.hidden;
  }
  show(on: boolean): void {
    this.el.hidden = !on;
    if (!on) this.test = '';
    localStorage.setItem('zb2_speed', on ? '1' : '0');
    this.slowest = { fps: 999, at: '' };
  }

  /** The speed test's results stay up until the display is turned off and on again. */
  private test = '';
  result(costs: Record<string, number> | null): void {
    this.show(true);
    this.test = costs ? `<br>${Object.entries(costs).map(([k, ms]) => `${k}: ${ms.toFixed(1)} ms`).join('<br>')}` : '<br>testing…';
    this.el.innerHTML = this.test.slice(4);
  }

  /** You can play. */
  ready(): void {
    this.started = performance.now();
    this.load.ready = this.started / 1000;
  }
  /** Nothing left to fetch. */
  allIn(): void {
    this.load.all = performance.now() / 1000;
  }
  private loading(): string {
    const fetched = performance.getEntriesByType('resource').reduce((n, r) => n + (r as PerformanceResourceTiming).transferSize, 0);
    return `ready after ${this.load.ready.toFixed(1)} s, all in ${this.load.all ? `after ${this.load.all.toFixed(1)} s` : '…'}<br>fetched ${(fetched / 1e6).toFixed(1)} MB · textures use ${Math.round(this.textureBytes() / 1e6)} MB`;
  }

  /** Nothing is being drawn, so the next gap isn't a stutter. */
  rest(): void {
    this.last = 0;
  }

  /** Call after every picture drawn. `now`: when it was due; `screen`: how often the screen refreshes. */
  frame(now: number, screen: number, running: boolean): void {
    const ms = this.last ? now - this.last : 9999;
    this.last = now;
    if (running && ms < 1000) {
      this.late.of++;
      if (ms > 22) this.late.n++;
      if (ms > 22 && ms > this.late.worst) Object.assign(this.late, { worst: ms, at: this.where().join(', ') });
    }
    // A long gap means the game was in a menu or another tab, not slow.
    if (!this.on || ms > 1000) return void (this.frames.length = 0);
    this.frames.push(ms);
    if (this.frames.length > 120) this.frames.shift();
    if (now - this.told < 500 || this.frames.length < 20) return;
    this.told = now;
    const fps = Math.round(1000 / (this.frames.reduce((a, b) => a + b) / this.frames.length));
    const worst = Math.round(Math.max(...this.frames));
    const place = this.where().join(', ');
    // The first few seconds are always slow: pictures are still going to the graphics chip.
    if (now - this.started > 8000 && this.frames.length > 60 && fps < this.slowest.fps) this.slowest = { fps, at: place };
    const { render, memory } = this.renderer.info;
    const { width, height } = this.renderer.domElement;
    this.el.dataset.pace = fps >= 50 ? 'good' : fps >= 30 ? 'fair' : 'poor';
    this.el.innerHTML = `<b>${fps}</b> pictures a second<br>longest wait ${worst} ms<br>while running: ${this.late.n} late of ${this.late.of}${this.late.n ? `, worst ${Math.round(this.late.worst)} ms at ${this.late.at}` : ''}<br>${this.slowest.at ? `slowest ${this.slowest.fps} at ${this.slowest.at}<br>` : ''}now at ${place}<br>${(render.triangles / 1e6).toFixed(2)}M triangles · ${render.calls} draws · ${memory.textures} textures<br>${this.loading()}<br>screen ${screen} Hz · ${width}×${height} · ${this.chip.replace(/</g, '')}${this.test}`;
  }
}
