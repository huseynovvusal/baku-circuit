import { formatGap, hex } from './format';
import type { Standing } from './RaceBoard';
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

/** What the gap column shows: interval to the car ahead, gap to the leader, or laps on the tyre set (G cycles). */
export type TowerMode = 'interval' | 'leader' | 'tyres';
const MODE_TEXT: Readonly<Record<TowerMode, string>> = {
  interval: 'İNTERVAL',
  leader: 'LİDERƏ',
  tyres: 'TƏKƏR DÖV.',
};
const NEXT_MODE: Readonly<Record<TowerMode, TowerMode>> = {
  interval: 'leader',
  leader: 'tyres',
  tyres: 'interval',
};

/**
 * Race control's state as the tower wears it, world-feed style: frame and header band in the flag colour.
 * 'none' is a plain green-flag tower; 'green' is the short track-clear moment after a neutralisation.
 */
export type TowerState =
  | 'none'
  | 'green'
  | 'yellow'
  | 'double'
  | 'vsc'
  | 'vscEnding'
  | 'sc'
  | 'scIn'
  | 'red'
  | 'suspended'
  | 'chequered';

/** The band under the tower head for each state; '' shows none. */
export const TOWER_STATE_TEXT: Readonly<Record<TowerState, string>> = {
  none: '',
  green: 'YAŞIL BAYRAQ',
  yellow: 'SARI BAYRAQ',
  double: 'İKİQAT SARI',
  vsc: 'VİRTUAL SC',
  vscEnding: 'VSC BİTİR',
  sc: 'TƏHLÜKƏSİZLİK MAŞINI',
  scIn: 'SC BU DÖVRƏ PİTDƏ',
  red: 'QIRMIZI BAYRAQ',
  suspended: 'YARIŞ DAYANDIRILIB',
  chequered: 'FİNİŞ',
};

/** Two cars this close (interval, seconds) are in a battle: the Overtake Mode distance. */
export const BATTLE_GAP = 1.0;
/** ...once they have stayed that close this long, seconds. */
export const BATTLE_HOLD = 40;

/** "3-CÜ" for 3: the Azerbaijani ordinal suffix follows the last vowel of the number's name. */
export function ordinal(n: number): string {
  const last = n % 10;
  const tens = Math.floor(n / 10) % 10;
  // the word that ends the number: its last digit, or the tens when it ends in 0 (10 on, 20 iyirmi, ...)
  const SUFFIX_UNITS = ['', 'Cİ', 'Cİ', 'CÜ', 'CÜ', 'Cİ', 'CI', 'Cİ', 'Cİ', 'CU'];
  const SUFFIX_TENS = ['CÜ', 'CU', 'Cİ', 'CU', 'CI', 'Cİ', 'CI', 'Cİ', 'Cİ', 'CI'];
  const suffix = last !== 0 ? SUFFIX_UNITS[last] : SUFFIX_TENS[tens];
  return `${String(n)}-${suffix ?? 'Cİ'}`;
}

/**
 * The battle the tower shows: the highest-placed car that has been within BATTLE_GAP of the car ahead for
 * BATTLE_HOLD seconds (same lap), as [ahead, behind]; `closeSince` holds when each car got that close and is
 * updated here. Null when there is none. Pure apart from `closeSince`.
 */
export function battlePair(
  standings: readonly TowerStanding[],
  closeSince: Map<number, number>,
  time: number,
): [TowerStanding, TowerStanding] | null {
  let found: [TowerStanding, TowerStanding] | null = null;
  for (let i = 1; i < standings.length; i++) {
    const s = standings[i];
    const ahead = standings[i - 1];
    if (!s || !ahead) continue;
    const close =
      s.interval !== null &&
      s.interval <= BATTLE_GAP &&
      s.lapsDownAhead === 0 &&
      !s.pit &&
      !s.out &&
      !ahead.pit &&
      !ahead.out;
    if (!close) {
      closeSince.delete(s.id);
      continue;
    }
    const since = closeSince.get(s.id) ?? time;
    closeSince.set(s.id, since);
    if (!found && time - since >= BATTLE_HOLD) found = [ahead, s];
  }
  return found;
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
  tyreText: string;
  /** laps on the set, for the tyre mode of the gap column; -1 unknown */
  age: number;
  slot: number;
  position: number;
  gapText: string;
  /** the flags set on the row element: gain, loss, fastest, done, off, out */
  state: string;
  arrowUntil: number;
  arrow: '' | 'gain' | 'loss';
}

/**
 * The timing tower down the left side, after the world-feed graphics: a dark head (flag mark, session word, lap
 * counter, gap mode), a state band when race control neutralises the race, then one slim row per car (place,
 * team stripe, three-letter code, italic gap, one coloured tyre letter) in fixed columns. Rows sit at `--slot`
 * and slide when the order changes; a triangle shows a place won or lost for a few seconds, a purple watch the
 * fastest lap and a chequered square a car that has finished. The frame takes the flag colour (setState).
 * Only text, classes and custom properties that changed are written.
 */
export class TimingTower {
  readonly root = document.createElement('div');
  private readonly lap = document.createElement('b');
  private readonly mode = document.createElement('span');
  private readonly stateBand = document.createElement('div');
  /** the battle insert: caption, the two cars and the gap between them */
  private readonly battle = document.createElement('div');
  private readonly battleCaption = document.createElement('b');
  private readonly battleCars: [HTMLElement, HTMLElement] = [
    document.createElement('span'),
    document.createElement('span'),
  ];
  private readonly battleGap = document.createElement('i');
  private battleKey = '';
  private readonly closeSince = new Map<number, number>();
  private readonly codes = new Map<number, { code: string; team: string }>();
  private readonly body = document.createElement('div');
  private shownRows = -1;
  private readonly rows = new Map<number, Row>();
  private readonly narrow = window.matchMedia(NARROW_QUERY);
  private gapMode: TowerMode = 'interval';
  private state: TowerState = 'none';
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
    this.mode.className = 'tw-mode';
    head.append(label, this.lap, this.mode);
    this.stateBand.className = 'tw-state';
    this.battle.className = 'tw-battle';
    const pair = document.createElement('div');
    pair.className = 'tb-pair';
    this.battleCars.forEach((c) => (c.className = 'tb-car'));
    this.battleGap.className = 'tb-gap';
    pair.append(this.battleCars[0], this.battleGap, this.battleCars[1]);
    this.battle.append(this.battleCaption, pair);
    const body = this.body;
    body.className = 'tw-rows';
    for (const e of entries) {
      this.codes.set(e.id, { code: e.code, team: hex(e.team) });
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
      el.append(arrow, pos, stripe, code, badge, gap, tyre);
      body.append(el);
      this.rows.set(e.id, {
        el,
        pos,
        gap,
        tyre,
        tyreText: e.tyre,
        age: -1,
        slot: -1,
        position: 0,
        gapText: '\u0000',
        state: '',
        arrowUntil: 0,
        arrow: '',
      });
    }
    this.root.append(brand, head, this.stateBand, this.battle, body);
    parent.append(this.root);
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'KeyG' || e.repeat) return;
      this.gapMode = NEXT_MODE[this.gapMode];
      for (const r of this.rows.values()) r.gapText = '\u0000';
    });
  }

  /** Race control's state: frame colour and the band under the head. */
  setState(state: TowerState): void {
    if (state === this.state) return;
    this.root.classList.remove(`st-${this.state}`);
    this.state = state;
    this.root.classList.add(`st-${state}`);
    this.stateBand.textContent = TOWER_STATE_TEXT[state];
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
    /** the set each car runs now; left out: the compounds the tower was made with, no age */
    tyres?: (id: number) => TowerTyre | null,
  ): void {
    // slide only once the first order is on screen: a still screenshot shows rows in place
    if (++this.updates === 2) this.root.classList.add('live');
    const lapText = `${String(Math.min(lap, this.totalLaps))}/${String(this.totalLaps)}`;
    if (lapText !== this.lapText) this.lap.textContent = this.lapText = lapText;
    // without live tyres there is no age to show: the cycle skips that mode
    if (this.gapMode === 'tyres' && !tyres) this.gapMode = 'interval';
    const modeText = final ? 'FİNİŞ' : MODE_TEXT[this.gapMode];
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
      const set = tyres?.(s.id);
      if (set) {
        r.age = set.age;
        if (set.letter !== r.tyreText) {
          r.tyreText = set.letter;
          r.tyre.className = `tyre ${set.letter}`;
          r.tyre.textContent = set.letter;
        }
      }
      const text =
        this.gapMode === 'tyres' && !final && !s.out && r.age >= 0
          ? `${String(r.age)} DÖV`
          : towerGapText(s, this.gapMode === 'interval', final);
      if (text !== r.gapText) r.gap.textContent = r.gapText = text;
    }
    const neutral = this.state !== 'none' && this.state !== 'green' && this.state !== 'yellow';
    const pair = battlePair(standings, this.closeSince, time);
    this.showBattle(final || neutral || this.narrow.matches ? null : pair);
  }

  /** The battle insert under the head: "DÖYÜŞ · 3-CÜ YER", the two codes and the gap; null hides it. */
  private showBattle(pair: [TowerStanding, TowerStanding] | null): void {
    const gap = pair?.[1].interval ?? null;
    const key =
      pair && gap !== null ? `${String(pair[0].id)}|${String(pair[1].id)}|${gap.toFixed(3)}` : '';
    if (key === this.battleKey) return;
    const was = this.battleKey;
    this.battleKey = key;
    this.battle.classList.toggle('on', key !== '');
    if (!pair || gap === null) return;
    if (was.split('|').slice(0, 2).join() !== key.split('|').slice(0, 2).join()) {
      this.battleCaption.textContent = `DÖYÜŞ · ${ordinal(pair[0].position)} YER`;
      pair.forEach((s, i) => {
        const c = this.codes.get(s.id);
        const el = this.battleCars[i];
        if (!el) return;
        el.textContent = c?.code ?? '';
        el.style.setProperty('--team', c?.team ?? '#888');
      });
    }
    this.battleGap.textContent = gap.toFixed(3);
  }

  /**
   * Forget the order shown (a replay's rewind): no place-change arrows for the jump, and the rows snap to
   * their new places instead of sliding there.
   */
  reset(): void {
    this.updates = 0;
    this.closeSince.clear();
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
