// Collapsible telemetry HUD, observation bookmarks, auto-traverse toggle and touch controls.

export interface Telemetry {
  space: 'A' | 'B' | 'M' | 'N';
  d: number;
  u: number;
  rEff: number;
  lambda: number;
  lens: number;
  speed: number;
  fps: number;
  time: string;
  paused: boolean;
  /** Distance to the inside surface of space. */
  wall: number;
  /** Slipstream acclimation 0..1, or null when not relevant. */
  acclimation: number | null;
  target: string | null;
  /** The active plane. */
  plane: string;
}

export interface HudHandlers {
  onBookmark(index: number): void;
  onAuto(on: boolean): void;
  onTimeShift(hours: number): void;
  onTimePause(): void;
  onTimeRate(rate: number): void;
}

const fmt = (x: number, digits = 1) =>
  !Number.isFinite(x) ? '∞' : Math.abs(x) >= 1e4 ? x.toExponential(2) : x.toFixed(digits);

export class Hud {
  readonly stick: HTMLElement;
  readonly knob: HTMLElement;
  readonly up: HTMLElement;
  readonly down: HTMLElement;
  readonly boost: HTMLElement;
  private readonly rows: Record<keyof Telemetry, HTMLElement>;
  private readonly autoBox: HTMLInputElement;

  constructor(bookmarks: readonly string[], handlers: HudHandlers) {
    document.body.insertAdjacentHTML(
      'beforeend',
      `<details id="telemetry" open>
        <summary>Telemetry</summary>
        <dl>
          <dt>space</dt><dd data-k="space"></dd>
          <dt>d</dt><dd data-k="d"></dd>
          <dt>u</dt><dd data-k="u"></dd>
          <dt>R<sub>eff</sub></dt><dd data-k="rEff"></dd>
          <dt>λ</dt><dd data-k="lambda"></dd>
          <dt>lens g</dt><dd data-k="lens"></dd>
          <dt>speed</dt><dd data-k="speed"></dd>
          <dt>fps</dt><dd data-k="fps"></dd>
          <dt>time</dt><dd data-k="time"></dd>
          <dt>firmament</dt><dd data-k="wall"></dd>
          <dt>acclimation</dt><dd data-k="acclimation"></dd>
          <dt>target</dt><dd data-k="target"></dd>
        </dl>
        <div class="time">
          <button data-t="-1" title="−1 h ([)">−1h</button>
          <button data-t="pause" title="pause / resume (P)">⏯</button>
          <button data-t="+1" title="+1 h (])">+1h</button>
          <select title="day speed">
            <option value="0.1" selected>4 min/day</option>
            <option value="0.4">1 min/day</option>
            <option value="2.4">10 s/day</option>
          </select>
        </div>
        <label class="auto"><input type="checkbox" id="auto" /> auto-traverse</label>
        <p class="help">Click to fly · WASD · Space / C (Ctrl) up-down · Shift boost · Q/E roll · wheel speed · 1–${bookmarks.length} bookmarks · [ ] time · P pause · K star chart · V Tower-sight · T target · G go · X clear</p>
      </details>
      <div id="bookmarks" class="dock"></div>
      <div id="flash"></div>
      <div id="touch">
        <div id="stick"><div id="knob"></div></div>
        <div id="thrust"><button id="t-up">▲</button><button id="t-boost">⚡</button><button id="t-down">▼</button></div>
      </div>`,
    );
    const q = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
    this.rows = Object.fromEntries(
      [...document.querySelectorAll<HTMLElement>('#telemetry dd')].map((el) => [el.dataset.k!, el]),
    ) as Record<keyof Telemetry, HTMLElement>;
    this.autoBox = q<HTMLInputElement>('#auto');
    this.autoBox.addEventListener('change', () => handlers.onAuto(this.autoBox.checked));
    const bar = q<HTMLDivElement>('#bookmarks');
    bookmarks.forEach((name, i) => {
      const b = document.createElement('button');
      b.textContent = `${i + 1} · ${name}`;
      b.addEventListener('click', () => handlers.onBookmark(i));
      bar.append(b);
    });
    document.querySelectorAll<HTMLButtonElement>('#telemetry .time button').forEach((b) =>
      b.addEventListener('click', () => (b.dataset.t === 'pause' ? handlers.onTimePause() : handlers.onTimeShift(Number(b.dataset.t)))),
    );
    q<HTMLSelectElement>('#telemetry .time select').addEventListener('change', (e) => handlers.onTimeRate(Number((e.target as HTMLSelectElement).value)));
    window.addEventListener('keydown', (e) => {
      if (e.code === 'BracketLeft') handlers.onTimeShift(-1);
      if (e.code === 'BracketRight') handlers.onTimeShift(1);
      if (e.code === 'KeyP') handlers.onTimePause();
      const n = Number(e.key);
      if (Number.isInteger(n) && n >= 1 && n <= bookmarks.length) handlers.onBookmark(n - 1);
    });
    this.stick = q('#stick');
    this.knob = q('#knob');
    this.up = q('#t-up');
    this.down = q('#t-down');
    this.boost = q('#t-boost');
    if (matchMedia('(pointer: coarse)').matches) {
      document.body.classList.add('touch');
      q<HTMLDetailsElement>('#telemetry').open = false;
    }
  }

  private flashTimer = 0;

  /** Brief centred notice (e.g. a horizon crossing). */
  flash(text: string): void {
    const el = document.querySelector<HTMLDivElement>('#flash')!;
    el.textContent = text;
    el.classList.add('on');
    clearTimeout(this.flashTimer);
    this.flashTimer = window.setTimeout(() => el.classList.remove('on'), 1800);
  }

  setAuto(on: boolean): void {
    this.autoBox.checked = on;
  }

  update(t: Telemetry): void {
    const r = this.rows;
    r.space.textContent =
      t.space === 'A' ? `A · ${t.plane} orbit` : t.space === 'M' ? 'M · Mundus void' : t.space === 'N' ? 'N · Nirn' : `B · ${t.plane}`;
    r.space.dataset.space = t.space;
    r.d.textContent = fmt(t.d, 2);
    r.u.textContent = t.u.toFixed(4);
    r.rEff.textContent = fmt(t.rEff, 0);
    r.lambda.textContent = fmt(t.lambda, 3);
    r.lens.textContent = t.lens.toFixed(3);
    r.speed.textContent = fmt(t.speed, 1);
    r.fps.textContent = t.fps.toFixed(0);
    r.time.textContent = t.paused ? `${t.time} ⏸` : t.time;
    r.wall.textContent = fmt(t.wall, 0);
    r.acclimation.textContent = t.acclimation === null ? '—' : `${Math.round(t.acclimation * 100)}%`;
    r.target.textContent = t.target ?? '— (T to pick)';
  }
}
