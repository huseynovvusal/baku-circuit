import { formatGap, hex } from './format';
import type { Standing } from './RaceBoard';

/** What the tower shows of one car that does not change during the race. */
export interface TowerEntry {
  readonly id: number;
  readonly code: string;
  readonly team: number;
  readonly tyre: 'S' | 'M' | 'H';
}

/** Rows shown on a narrow screen besides the player and the cars right around them. */
const NARROW_TOP = 3;
const NARROW_QUERY = '(max-width: 700px), (max-height: 500px)';

interface Row {
  readonly el: HTMLDivElement;
  readonly pos: HTMLSpanElement;
  readonly gap: HTMLSpanElement;
  readonly best: HTMLSpanElement;
  slot: number;
  position: number;
  gapText: string;
  hidden: boolean;
  fastest: boolean;
  /** sim time until which the row flashes after a change of place */
  flashUntil: number;
}

/**
 * The timing tower down the left side: lap counter, then one row per car with place, team colour, driver
 * code, gap (to the leader or the car ahead, G toggles) and tyre. Rows sit at `--slot` and slide when the
 * order changes. Only text and custom properties that changed are written.
 */
export class TimingTower {
  readonly root = document.createElement('div');
  private readonly lap = document.createElement('span');
  private readonly mode = document.createElement('div');
  private readonly body = document.createElement('div');
  private shownRows = -1;
  private readonly rows = new Map<number, Row>();
  private readonly narrow = window.matchMedia(NARROW_QUERY);
  private interval = true;
  private lapText = '';
  private updates = 0;

  constructor(
    parent: HTMLElement,
    entries: readonly TowerEntry[],
    private readonly playerId: number,
    private readonly totalLaps: number,
  ) {
    this.root.className = 'tower';
    const head = document.createElement('div');
    head.className = 'tower-head';
    const label = document.createElement('span');
    label.className = 'label';
    label.textContent = 'DÖVRƏ';
    this.lap.className = 'laps';
    head.append(label, this.lap);
    this.mode.className = 'tower-mode';
    const body = this.body;
    body.className = 'tower-rows';
    for (const e of entries) {
      const el = document.createElement('div');
      el.className = e.id === playerId ? 'row me' : 'row';
      const pos = document.createElement('span');
      pos.className = 'pos';
      const bar = document.createElement('span');
      bar.className = 'bar';
      bar.style.background = hex(e.team);
      const code = document.createElement('span');
      code.className = 'code';
      code.textContent = e.code;
      const gap = document.createElement('span');
      gap.className = 'gap';
      const best = document.createElement('span');
      best.className = 'best';
      const tyre = document.createElement('span');
      tyre.className = `tyre ${e.tyre}`;
      tyre.textContent = e.tyre;
      el.append(pos, bar, code, gap, best, tyre);
      body.append(el);
      this.rows.set(e.id, {
        el,
        pos,
        gap,
        best,
        slot: -1,
        position: 0,
        gapText: '\u0000',
        hidden: false,
        fastest: false,
        flashUntil: 0,
      });
    }
    this.root.append(head, this.mode, body);
    this.showMode();
    parent.append(this.root);
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'KeyG' || e.repeat) return;
      this.interval = !this.interval;
      this.showMode();
    });
  }

  private showMode(): void {
    this.mode.textContent = this.interval ? 'İNTERVAL' : 'LİDERƏ';
    for (const r of this.rows.values()) r.gapText = '\u0000';
  }

  /** Called at most ten times a second. `time` is simulation seconds, for the place-change flash. */
  update(
    standings: readonly Standing[],
    lap: number,
    fastestId: number | null,
    time: number,
  ): void {
    // slide only once the first order is on screen: a still screenshot shows rows in place
    if (++this.updates === 2) this.root.classList.add('live');
    const lapText = `${String(Math.min(lap, this.totalLaps))}/${String(this.totalLaps)}`;
    if (lapText !== this.lapText) this.lap.textContent = this.lapText = lapText;
    const visible = this.visibleSlots(standings);
    if (visible.size !== this.shownRows)
      this.body.style.setProperty('--rows', String((this.shownRows = visible.size)));
    for (const s of standings) {
      const r = this.rows.get(s.id);
      if (!r) continue;
      if (r.position !== s.position) {
        if (r.position !== 0) {
          r.el.classList.toggle('gain', s.position < r.position);
          r.el.classList.toggle('loss', s.position > r.position);
          r.flashUntil = time + 1.5;
        }
        r.position = s.position;
        r.pos.textContent = String(s.position);
      } else if (r.flashUntil !== 0 && time > r.flashUntil) {
        r.flashUntil = 0;
        r.el.classList.remove('gain', 'loss');
      }
      const slot = visible.get(s.id) ?? -1;
      const hidden = slot < 0;
      if (hidden !== r.hidden) r.el.classList.toggle('off', (r.hidden = hidden));
      if (!hidden && slot !== r.slot) r.el.style.setProperty('--slot', String((r.slot = slot)));
      const text =
        s.position === 1
          ? 'LİDER'
          : this.interval
            ? formatGap(s.interval, s.lapsDownAhead)
            : formatGap(s.gap, s.lapsDown);
      if (text !== r.gapText) r.gap.textContent = r.gapText = text;
      const fastest = fastestId === s.id;
      if (fastest !== r.fastest) r.best.classList.toggle('on', (r.fastest = fastest));
    }
  }

  /** Slot of each shown row. On a narrow screen: the top three plus the player and the cars beside them. */
  private visibleSlots(standings: readonly Standing[]): Map<number, number> {
    const slots = new Map<number, number>();
    if (!this.narrow.matches) {
      standings.forEach((s, i) => slots.set(s.id, i));
      return slots;
    }
    const me = standings.findIndex((s) => s.id === this.playerId);
    let n = 0;
    standings.forEach((s, i) => {
      if (i < NARROW_TOP || Math.abs(i - me) <= 1) slots.set(s.id, n++);
    });
    return slots;
  }
}
