import { formatGap, hex, type SectorColour } from './format';
import { SECTORS, type Standing } from './RaceBoard';
import './tyres.css';

/** What the tower shows of one car that does not change during the race. */
export interface TowerEntry {
  readonly id: number;
  readonly code: string;
  readonly team: number;
  readonly tyre: 'S' | 'M' | 'H';
}

/** The set a car runs now: compound letter and laps on it. */
export interface TowerTyre {
  readonly letter: 'S' | 'M' | 'H';
  readonly age: number;
}

/** A line of the tower: the running order, plus what race control knows once the flag is out. */
export interface TowerStanding extends Standing {
  /** took the chequered flag */
  readonly finished?: boolean;
  /** retired */
  readonly out?: boolean;
  /** in the pit lane or standing in its box */
  readonly pit?: boolean;
}

/**
 * The gap column of one row: ÇIXDI for a retired car, LİDER / QALİB for the first, PİT for a car in the pit
 * lane (its last gap would be stale), else the interval or the gap to the leader ("+1.234", "+1 DÖV").
 */
export function towerGapText(s: TowerStanding, interval: boolean, final: boolean): string {
  if (s.out) return 'ÇIXDI';
  if (s.pit && !final) return 'PİT';
  if (s.position === 1) return final ? 'QALİB' : 'LİDER';
  return interval && !final ? formatGap(s.interval, s.lapsDownAhead) : formatGap(s.gap, s.lapsDown);
}

/** Rows shown on a narrow screen besides the player and the cars right around them. */
const NARROW_TOP = 3;
const NARROW_QUERY = '(max-width: 700px), (max-height: 500px)';
/** Seconds a place-change arrow stays up. */
const ARROW_SECONDS = 3;

interface Row {
  readonly el: HTMLDivElement;
  readonly pos: HTMLSpanElement;
  readonly gap: HTMLSpanElement;
  readonly tyre: HTMLSpanElement;
  readonly age: HTMLSpanElement;
  tyreText: string;
  /** the mini-sector bars under the code and gap */
  readonly secs: HTMLElement[];
  secText: string;
  slot: number;
  position: number;
  gapText: string;
  /** the flags set on the row element: gain, loss, fastest, done, off, out */
  state: string;
  arrowUntil: number;
  arrow: '' | 'gain' | 'loss';
}

/**
 * The timing tower down the left side, after the world-feed graphics: lap counter on a black head, then one
 * slim row per car (place, team stripe, three-letter code, gap, tyre and its laps). Rows sit at `--slot` and slide when the
 * order changes; a triangle shows a place won or lost for a few seconds, a purple watch the fastest lap and a
 * chequered square a car that has finished. Only text, classes and custom properties that changed are written.
 */
export class TimingTower {
  readonly root = document.createElement('div');
  private readonly lap = document.createElement('b');
  private readonly mode = document.createElement('div');
  private readonly body = document.createElement('div');
  private shownRows = -1;
  private readonly rows = new Map<number, Row>();
  private readonly narrow = window.matchMedia(NARROW_QUERY);
  private interval = true;
  private lapText = '';
  private modeText = '';
  private updates = 0;

  constructor(
    parent: HTMLElement,
    entries: readonly TowerEntry[],
    /** the highlighted row: the player, or the car a replay follows (setFocus) */
    private playerId: number,
    private readonly totalLaps: number,
    /** the head: 'QRAN PRİ' or 'SPRİNT' */
    heading = 'QRAN PRİ',
  ) {
    this.root.className = 'tower';
    const brand = document.createElement('div');
    brand.className = 'tw-brand';
    const mark = document.createElement('i');
    mark.className = 'mark';
    const name = document.createElement('span');
    name.textContent = heading;
    brand.append(mark, name);
    const head = document.createElement('div');
    head.className = 'tw-lap';
    const label = document.createElement('span');
    label.textContent = 'DÖVRƏ';
    head.append(label, this.lap);
    this.mode.className = 'tw-mode';
    const body = this.body;
    body.className = 'tw-rows';
    for (const e of entries) {
      const el = document.createElement('div');
      el.className = e.id === playerId ? 'row me' : 'row';
      const pos = document.createElement('span');
      pos.className = 'pos';
      const arrow = document.createElement('i');
      arrow.className = 'arrow';
      const stripe = document.createElement('i');
      stripe.className = 'stripe';
      stripe.style.background = hex(e.team);
      const code = document.createElement('span');
      code.className = 'code';
      code.textContent = e.code;
      const gap = document.createElement('span');
      gap.className = 'gap';
      const badge = document.createElement('i');
      badge.className = 'badge';
      const tyre = document.createElement('span');
      tyre.className = `tyre ${e.tyre}`;
      tyre.textContent = e.tyre;
      const age = document.createElement('span');
      age.className = 'age';
      const sectors = document.createElement('div');
      sectors.className = 'secs';
      const secs = Array.from({ length: SECTORS }, () => document.createElement('i'));
      sectors.append(...secs);
      el.append(pos, arrow, stripe, code, gap, badge, tyre, age, sectors);
      body.append(el);
      this.rows.set(e.id, {
        el,
        pos,
        gap,
        tyre,
        age,
        tyreText: e.tyre,
        secs,
        secText: '',
        slot: -1,
        position: 0,
        gapText: '\u0000',
        state: '',
        arrowUntil: 0,
        arrow: '',
      });
    }
    this.root.append(brand, head, this.mode, body);
    parent.append(this.root);
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'KeyG' || e.repeat) return;
      this.interval = !this.interval;
      for (const r of this.rows.values()) r.gapText = '\u0000';
    });
  }

  /**
   * Called at most ten times a second. `time` is simulation seconds, for the place-change arrows.
   * `final`: the flag is out, the order is the classification and no longer moves.
   */
  update(
    standings: readonly TowerStanding[],
    lap: number,
    fastestId: number | null,
    time: number,
    final = false,
    /** colour of each car's latest time in every sector (purple, green, yellow), null before the first */
    sectors: (id: number) => readonly (SectorColour | null)[] = () => [],
    /** the set each car runs now; left out: the compounds the tower was made with, no age */
    tyres?: (id: number) => TowerTyre | null,
  ): void {
    // slide only once the first order is on screen: a still screenshot shows rows in place
    if (++this.updates === 2) this.root.classList.add('live');
    const lapText = `${String(Math.min(lap, this.totalLaps))}/${String(this.totalLaps)}`;
    if (lapText !== this.lapText) this.lap.textContent = this.lapText = lapText;
    const modeText = final ? 'FİNİŞ' : this.interval ? 'İNTERVAL' : 'LİDERƏ';
    if (modeText !== this.modeText) this.mode.textContent = this.modeText = modeText;
    const visible = this.visibleSlots(standings);
    if (visible.size !== this.shownRows)
      this.body.style.setProperty('--rows', String((this.shownRows = visible.size)));
    for (const s of standings) {
      const r = this.rows.get(s.id);
      if (!r) continue;
      if (r.position !== s.position) {
        if (r.position !== 0 && !final) {
          r.arrow = s.position < r.position ? 'gain' : 'loss';
          r.arrowUntil = time + ARROW_SECONDS;
        }
        r.position = s.position;
        r.pos.textContent = String(s.position);
      } else if (r.arrow !== '' && time > r.arrowUntil) r.arrow = '';
      const slot = visible.get(s.id) ?? -1;
      if (slot >= 0 && slot !== r.slot) r.el.style.setProperty('--slot', String((r.slot = slot)));
      const state = [
        r.arrow,
        fastestId === s.id ? 'fastest' : '',
        s.finished ? 'done' : '',
        s.out ? 'out' : '',
        s.pit && !final ? 'in-pit' : '',
        slot < 0 ? 'off' : '',
        s.position === 1 ? 'p1' : '',
      ].join(' ');
      if (state !== r.state) {
        r.state = state;
        r.el.className = `row${s.id === this.playerId ? ' me' : ''} ${state}`;
      }
      const text = towerGapText(s, this.interval, final);
      if (text !== r.gapText) r.gap.textContent = r.gapText = text;
      const set = tyres?.(s.id);
      if (set) {
        const tyreText = `${set.letter}${String(set.age)}`;
        if (tyreText !== r.tyreText) {
          r.tyreText = tyreText;
          r.tyre.className = `tyre ${set.letter}`;
          r.tyre.textContent = set.letter;
          r.age.textContent = String(set.age);
        }
      }
      const colours = sectors(s.id);
      const secText = colours.join();
      if (secText !== r.secText) {
        r.secText = secText;
        r.secs.forEach((el, i) => (el.className = colours[i] ?? ''));
      }
    }
  }

  /**
   * Forget the order shown (a replay's rewind): no place-change arrows for the jump, and the rows snap to
   * their new places instead of sliding there.
   */
  reset(): void {
    this.updates = 0;
    this.root.classList.remove('live');
    for (const r of this.rows.values()) {
      r.position = 0;
      r.arrow = '';
      r.arrowUntil = 0;
      r.state = '\u0000';
      r.gapText = '\u0000';
    }
  }

  /** Highlight another car's row (a replay's followed car). */
  setFocus(id: number): void {
    if (id === this.playerId) return;
    this.playerId = id;
    for (const r of this.rows.values()) r.state = '\u0000';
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
