import type { RaceControl } from '@/race/RaceControl';
import type { ReplayPlayer } from '@/race/replay/ReplayTap';
import type { Car } from '@/sim/Car';
import { SIM_DT } from '@/sim/Simulation';
import type { CardTag } from './BroadcastCards';
import { formatSplit } from './format';
import { icon, type IconName } from './icons';
import './tokens.css';
import './replay.css';

/** What the viewer drives on the game: its pause, speed, camera choice and what it reads back. */
export interface ViewerGame {
  paused: boolean;
  timeScale: number;
  follow: number | null;
  freeCam: { readonly x: number; readonly y: number; readonly angle: number } | null;
  readonly followed: Car;
  readonly race: RaceControl;
  readonly sim: { readonly tick: number; readonly time: number; readonly cars: readonly Car[] };
}

/** Speeds the viewer offers. */
export const REPLAY_SPEEDS: readonly number[] = [0.5, 1, 2, 4];
/** Free camera: pan speed (metres per real second) and turn rate (radians per second). */
const PAN_SPEED = 90;
const TURN_RATE = 1.4;

export interface ViewerActions {
  /**
   * A jump backwards: put the race back to the latest snapshot at or before this tick (the inputs are a
   * stream that runs forwards only, so the rest is run again from there). False: no snapshot to go back to.
   */
  readonly rewindTo: (tick: number) => boolean;
  /** a jump backwards without a snapshot: reload the page at this tick */
  readonly reloadAt: (tick: number, follow: number | null, speed: number) => void;
  readonly exportFile: () => void;
  readonly importFile: (file: File) => void;
  /** the camera picked up another car */
  readonly introduce: (carId: number) => void;
}

/**
 * The replay controls at the bottom centre: play and pause, 0.5x to 4x, jump to a lap, the car the camera
 * follows (by race position), a free camera, the end-state check, export and import. Keys: Space, 1-4,
 * left / right (lap), up / down (car), C (free camera; then W A S D pan, Q E turn).
 */
export class ReplayViewer {
  readonly root = document.createElement('div');
  private readonly playButton: HTMLButtonElement;
  private readonly speedButtons: HTMLButtonElement[] = [];
  private readonly lapText = document.createElement('span');
  private readonly carText = document.createElement('span');
  private readonly camButton: HTMLButtonElement;
  private readonly clock = document.createElement('span');
  private readonly status = document.createElement('span');
  private readonly bar = document.createElement('i');
  private readonly marks = document.createElement('span');
  private marked = '';
  private playing = true;
  private speed = 1;
  private readonly held = new Set<string>();
  private lastFrame = 0;
  private shown = '';

  constructor(
    parent: HTMLElement,
    private readonly game: ViewerGame,
    private readonly player: ReplayPlayer,
    private readonly tags: ReadonlyMap<number, CardTag>,
    private readonly actions: ViewerActions,
    initial: { readonly speed?: number; readonly follow?: number | null } = {},
  ) {
    this.root.className = 'rp-bar';
    const badge = el('b', 'rp-badge');
    badge.append(icon('rewind'), 'TƏKRAR');
    this.playButton = iconButton('pause', 'DAYAN', () => {
      this.setPlaying(!this.playing);
    });
    this.playButton.classList.add('rp-play');
    const speeds = el('span', 'rp-group');
    speeds.append(label('speed', 'SÜRƏT'));
    for (const s of REPLAY_SPEEDS) {
      const b = button(`${String(s)}x`, () => {
        this.setSpeed(s);
      });
      this.speedButtons.push(b);
      speeds.append(b);
    }
    const laps = el('span', 'rp-group');
    laps.append(
      iconButton('stepBack', 'ƏVVƏLKİ DÖVRƏ', () => {
        this.jumpLap(-1);
      }),
      this.lapText,
      iconButton('stepForward', 'NÖVBƏTİ DÖVRƏ', () => {
        this.jumpLap(1);
      }),
    );
    this.lapText.className = 'rp-val';
    const cars = el('span', 'rp-group');
    cars.append(
      iconButton('chevronUp', 'ÖNDƏKİ MAŞIN', () => {
        this.switchCar(-1);
      }),
      this.carText,
      iconButton('chevronDown', 'ARXADAKI MAŞIN', () => {
        this.switchCar(1);
      }),
    );
    this.carText.className = 'rp-val car';
    this.camButton = button('SƏRBƏST', () => {
      this.toggleFree();
    });
    this.camButton.prepend(icon('freeCam'));
    this.camButton.title = 'SƏRBƏST KAMERA (C)';
    this.camButton.className = 'rp-cam';
    this.clock.className = 'rp-clock';
    this.status.className = 'rp-status';
    const file = el('span', 'rp-group');
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.pgpr,application/octet-stream';
    input.hidden = true;
    input.addEventListener('change', () => {
      const f = input.files?.[0];
      if (f) actions.importFile(f);
    });
    const save = button('İXRAC', () => {
      actions.exportFile();
    });
    save.prepend(icon('download'));
    save.title = 'TƏKRARI FAYLA YAZ';
    const open = button('İDXAL', () => {
      input.click();
    });
    open.prepend(icon('upload'));
    open.title = 'TƏKRARI FAYLDAN AÇ';
    file.append(save, open, input);
    const progress = el('div', 'rp-progress');
    this.marks.className = 'rp-marks';
    progress.append(this.bar, this.marks);
    const clock = el('span', 'rp-group rp-time');
    clock.append(label('timer', 'YARIŞ VAXTI'), this.clock);
    const row = el('div', 'rp-row');
    row.append(
      badge,
      this.playButton,
      speeds,
      sep(),
      laps,
      sep(),
      cars,
      this.camButton,
      sep(),
      clock,
      file,
    );
    this.root.append(progress, row, this.status);
    parent.append(this.root);
    this.keepHudAbove();
    if (initial.follow !== undefined && initial.follow !== null) game.follow = initial.follow;
    this.setSpeed(initial.speed ?? 1);
    window.addEventListener('keydown', (e) => {
      this.onKey(e, true);
    });
    window.addEventListener('keyup', (e) => {
      this.onKey(e, false);
    });
  }

  /**
   * The bar sits at the bottom centre over the race graphics: tell the page how much room it takes
   * (`--rp-h`, replay.css), so the graphics anchored to the bottom move up above it.
   */
  private keepHudAbove(): void {
    const page = document.documentElement;
    page.classList.add('pg-replay');
    const measure = (): void => {
      const top = this.root.getBoundingClientRect().top;
      const room = Math.max(0, Math.ceil(window.innerHeight - top));
      page.style.setProperty('--rp-h', `${String(room)}px`);
    };
    measure();
    window.addEventListener('resize', measure);
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(measure).observe(this.root);
  }

  /** Once a frame: the free camera, the end of the replay and what the bar shows. */
  update(now: number): void {
    const dt = this.lastFrame === 0 ? 0 : Math.min(0.1, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    const g = this.game;
    const p = this.player;
    p.check(g.sim.cars, g.sim.tick);
    if (p.ended && this.playing) this.setPlaying(false);
    // the replay's own pause holds even when the pause menu was opened and closed over it
    if (!this.playing && !g.paused) g.paused = true;
    this.moveFree(dt);
    const lead = g.race.leaderLap;
    const tag = this.tags.get(g.followed.id);
    const pos = g.race.standingOf(g.followed.id)?.position;
    const time = Math.max(0, g.race.raceTime(g.sim.tick));
    const status = p.seeking
      ? 'SARINIR…'
      : p.verified === true
        ? `YOXLAMA: EYNİ · ${p.endHash ?? ''}`
        : p.verified === false
          ? `YOXLAMA: FƏRQLİ · ${p.endHash ?? ''} / ${p.replay.header.hash ?? '?'}`
          : p.replay.header.truncated
            ? 'QISALDILIB: ÖLÇÜ HƏDDİ'
            : '';
    const key = `${String(lead)}|${tag?.code ?? ''}|${String(pos)}|${formatSplit(time)}|${status}|${String(this.playing)}|${String(g.freeCam !== null)}`;
    const share = (g.sim.tick - p.startTick) / Math.max(1, p.endTick - p.startTick);
    this.bar.style.width = `${(Math.min(1, Math.max(0, share)) * 100).toFixed(2)}%`;
    this.markLaps();
    if (key === this.shown) return;
    this.shown = key;
    this.lapText.textContent = `DÖVRƏ ${String(lead)} / ${String(g.race.laps)}`;
    this.carText.textContent = `${pos === undefined ? '' : `P${String(pos)} `}${tag?.code ?? ''}`;
    this.clock.textContent = formatSplit(time).slice(0, -2);
    const verdict: IconName | null =
      p.verified === true ? 'check' : p.verified === false ? 'warning' : null;
    this.status.replaceChildren(...(verdict ? [icon(verdict)] : []), ...(status ? [status] : []));
    this.status.className = `rp-status${p.verified === false ? ' bad' : p.verified ? ' good' : ''}`;
    setIcon(this.playButton, this.playing ? 'pause' : 'play', this.playing ? 'DAYAN' : 'OYNAT');
    this.camButton.classList.toggle('on', g.freeCam !== null);
  }

  /** Ticks on the progress line where the leader starts each lap (once the replay knows them). */
  private markLaps(): void {
    const p = this.player;
    const span = Math.max(1, p.endTick - p.startTick);
    const at: string[] = [];
    for (let lap = 2; lap <= this.game.race.laps; lap++) {
      const t = p.lapStart(lap);
      if (t >= p.endTick) break;
      at.push(((t - p.startTick) / span).toFixed(4));
    }
    const key = at.join(',');
    if (key === this.marked) return;
    this.marked = key;
    this.marks.replaceChildren(
      ...at.map((x) => {
        const tick = document.createElement('i');
        tick.style.left = `${(Number(x) * 100).toFixed(2)}%`;
        return tick;
      }),
    );
  }

  private setPlaying(on: boolean): void {
    if (on && this.player.ended) return;
    this.playing = on;
    this.game.paused = !on;
    this.shown = '';
  }

  private setSpeed(s: number): void {
    this.speed = s;
    this.game.timeScale = s;
    REPLAY_SPEEDS.forEach((v, i) => this.speedButtons[i]?.classList.toggle('on', v === s));
  }

  /**
   * The leader's previous or next lap. Back one lap from well into a lap is the start of this lap, as on a
   * media player; backwards restores a snapshot in the page (no reload) and runs on to the lap start.
   */
  private jumpLap(dir: number): void {
    const p = this.player;
    const target = lapJumpTarget(p, this.game.race.laps, dir);
    if (target < p.tick && !this.actions.rewindTo(target)) {
      this.actions.reloadAt(target, this.game.follow, this.speed);
      return;
    }
    p.seekTo(target);
    if (!this.playing) this.setPlaying(true);
    this.shown = '';
  }

  /** The car ahead (-1) or behind (+1) the followed one in the running order. */
  private switchCar(dir: number): void {
    const order = this.game.race.standings();
    const i = order.findIndex((s) => s.carId === this.game.followed.id);
    const next = order[(i + dir + order.length) % order.length];
    if (!next) return;
    this.game.follow = next.carId;
    this.game.freeCam = null;
    this.actions.introduce(next.carId);
    this.shown = '';
  }

  private toggleFree(): void {
    const g = this.game;
    if (g.freeCam) g.freeCam = null;
    else {
      const c = g.followed;
      g.freeCam = { x: c.x, y: c.y, angle: c.heading };
    }
    this.shown = '';
  }

  /** W A S D pan along the screen, Q E turn it. */
  private moveFree(dt: number): void {
    const cam = this.game.freeCam;
    if (!cam || dt <= 0) return;
    const k = (code: string): number => (this.held.has(code) ? 1 : 0);
    const fwd = k('KeyW') - k('KeyS');
    const side = k('KeyD') - k('KeyA');
    const turn = k('KeyE') - k('KeyQ');
    if (fwd === 0 && side === 0 && turn === 0) return;
    const a = cam.angle + turn * TURN_RATE * dt;
    const step = PAN_SPEED * dt;
    // up the screen is the angle; right of it is a quarter turn clockwise (y points south)
    this.game.freeCam = {
      x: cam.x + (Math.cos(a) * fwd - Math.sin(a) * side) * step,
      y: cam.y + (Math.sin(a) * fwd + Math.cos(a) * side) * step,
      angle: a,
    };
  }

  private onKey(e: KeyboardEvent, down: boolean): void {
    // the pause menu and the other panels read their own keys
    if (document.documentElement.dataset.overlay !== 'none') return;
    if (!down) {
      this.held.delete(e.code);
      return;
    }
    this.held.add(e.code);
    if (e.repeat) return;
    const speed = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code);
    if (e.code === 'Space') this.setPlaying(!this.playing);
    else if (speed >= 0) this.setSpeed(REPLAY_SPEEDS[speed] ?? 1);
    else if (e.code === 'ArrowLeft') this.jumpLap(-1);
    else if (e.code === 'ArrowRight') this.jumpLap(1);
    else if (e.code === 'ArrowUp') this.switchCar(-1);
    else if (e.code === 'ArrowDown') this.switchCar(1);
    else if (e.code === 'KeyC') this.toggleFree();
    else return;
    e.preventDefault();
  }
}

/** Seconds into a lap after which "back" restarts that lap rather than going to the one before. */
const RESTART_LAP_AFTER = 3;

/** What a lap jump needs of the replay player. */
export interface LapClock {
  readonly tick: number;
  lapAt(tick: number): number;
  lapStart(lap: number): number;
}

/**
 * The tick a lap jump goes to: the start of the next lap (forwards), or of this lap once it has run a few
 * seconds and else of the one before (backwards). Pure.
 */
export function lapJumpTarget(p: LapClock, raceLaps: number, dir: number, dt = SIM_DT): number {
  const lap = p.lapAt(p.tick);
  // forwards never goes back (on the last lap it stays where it is)
  if (dir > 0) return Math.max(p.tick, p.lapStart(Math.min(raceLaps, lap + 1)));
  const into = (p.tick - p.lapStart(lap)) * dt;
  return p.lapStart(Math.max(1, into > RESTART_LAP_AFTER ? lap : lap - 1));
}

function el(tag: string, className = '', text = ''): HTMLElement {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text) e.textContent = text;
  return e;
}

/** A button that is only an icon, named for screen readers and the mouse-over tip. */
function iconButton(name: IconName, title: string, act: () => void): HTMLButtonElement {
  const b = button('', act);
  b.classList.add('rp-ico');
  setIcon(b, name, title);
  return b;
}

function setIcon(b: HTMLButtonElement, name: IconName, title: string): void {
  if (b.dataset.icon === name) return;
  b.dataset.icon = name;
  b.title = title;
  b.setAttribute('aria-label', title);
  b.replaceChildren(icon(name));
}

/** A small glyph naming the group next to it (speed, clock). */
function label(name: IconName, title: string): HTMLElement {
  const g = el('span', 'rp-label');
  g.title = title;
  g.append(icon(name));
  return g;
}

function sep(): HTMLElement {
  return el('i', 'rp-sep');
}

function button(text: string, act: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = text;
  b.addEventListener('click', () => {
    b.blur();
    act();
  });
  return b;
}
