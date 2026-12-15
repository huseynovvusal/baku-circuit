import { LIVERIES } from '@/models/car/liveries';
import type { ResultRow } from '@/race/classification';
import { DRIVERS, driverFor, type DriverInfo } from '@/race/drivers';
import type { RaceControl, RacePhase } from '@/race/RaceControl';
import { formatLapTime } from '@/race/LapTimer';
import type { RestartKind, TrackState } from '@/race/Neutralisation';
import { SIM_DT } from '@/sim/Simulation';
import { hex, teamColour } from './format';
import { resultTimeText } from './RaceResult';
import './broadcast.css';

/** Seconds a driver card stays up. */
const INTRO_SECONDS = 4.5;
/** The podium stays up this long after the classification, then the full results show. */
const PODIUM_SECONDS = 12;
/** The laps-to-go card shows while the leader is this far into the lap, metres. */
const LAP_CARD_METRES = 450;
/** Laps to go (the current one included) that get a card; 1 is the final lap. */
const LAP_CARDS: readonly number[] = [10, 5, 3, 2, 1];
/** The restart card stays up this long after racing resumes, seconds. */
const RESTART_SECONDS = 4;
/** What the restart card says under its title, by how the race resumed. */
const RESTART_TEXT: Readonly<Record<RestartKind, string>> = {
  vsc: 'VSC BİTDİ',
  sc: 'TƏHLÜKƏSİZLİK MAŞINI PİTDƏ',
  standing: 'YERİNDƏN START',
};

/** The restart card's words for a restart `since` seconds ago, or null when it is not up. Pure. */
export function restartCard(kind: RestartKind, since: number): string | null {
  return since >= 0 && since < RESTART_SECONDS ? RESTART_TEXT[kind] : null;
}

/** Seconds a race-control card (safety car, VSC, red flag, green flag) stays up once its state begins. */
const FLAG_CARD_SECONDS = 7;

/** The race-control card: colour, the short mark on its badge, title and the line under it. */
export interface FlagCardText {
  readonly kind: 'sc' | 'vsc' | 'red' | 'green';
  readonly badge: string;
  readonly title: string;
  readonly sub: string;
}

const FLAG_CARDS: Partial<Readonly<Record<TrackState, FlagCardText>>> = {
  sc: { kind: 'sc', badge: 'SC', title: 'TƏHLÜKƏSİZLİK MAŞINI', sub: 'ÖTMƏK QADAĞANDIR' },
  scIn: { kind: 'sc', badge: 'SC', title: 'TƏHLÜKƏSİZLİK MAŞINI', sub: 'BU DÖVRƏ PİTƏ GİRİR' },
  vsc: {
    kind: 'vsc',
    badge: 'VSC',
    title: 'VİRTUAL TƏHLÜKƏSİZLİK MAŞINI',
    sub: 'DELTAYA ƏMƏL EDİN',
  },
  vscEnding: { kind: 'vsc', badge: 'VSC', title: 'VİRTUAL SC BİTİR', sub: 'YAŞIL BAYRAQA HAZIR' },
  red: { kind: 'red', badge: '', title: 'QIRMIZI BAYRAQ', sub: 'YARIŞ DAYANDIRILIB' },
};

/**
 * The race-control card for the track state `state` that began `stateSeconds` ago, or for racing resumed
 * `restart.since` seconds ago (green flag); null when no card is up. Pure.
 */
export function flagCard(
  state: TrackState,
  stateSeconds: number,
  restart: { readonly kind: RestartKind; readonly since: number } | null,
): FlagCardText | null {
  if (state === 'green') {
    if (!restart || restart.since < 0 || restart.since >= FLAG_CARD_SECONDS) return null;
    return { kind: 'green', badge: '', title: 'YAŞIL BAYRAQ', sub: RESTART_TEXT[restart.kind] };
  }
  const card = FLAG_CARDS[state];
  return card && stateSeconds < FLAG_CARD_SECONDS ? card : null;
}

/**
 * The race-control banner, top centre: a full-width card in the flag colour that wipes in when the safety
 * car, the VSC or the red flag comes out and when the green flag follows. The tower keeps the state after it.
 */
export class FlagCard {
  readonly root = document.createElement('div');
  private shown = '';

  constructor(parent: HTMLElement) {
    this.root.className = 'flag-card';
    parent.append(this.root);
  }

  update(card: FlagCardText | null): void {
    const key = card ? `${card.kind}|${card.title}|${card.sub}` : '';
    if (key === this.shown) return;
    this.shown = key;
    if (!card) {
      this.root.className = 'flag-card';
      return;
    }
    const badge = el('span', 'fc-badge', card.badge);
    const words = el('span', 'fc-words');
    words.append(el('b', '', card.title), el('small', '', card.sub));
    this.root.replaceChildren(badge, words);
    this.root.className = `flag-card ${card.kind} on`;
  }
}

/** A car in the race and its paint, as the game lists them. */
export interface CardEntry {
  readonly car: { readonly id: number };
  readonly livery: {
    readonly team: string;
    readonly number: number;
    readonly body: number;
    readonly trim: number;
  };
}

export interface CardTag {
  readonly code: string;
  readonly first: string;
  /** surname in capitals */
  readonly last: string;
  readonly team: string;
  readonly colour: string;
  readonly number: number;
}

/** Driver and team of every car, the way the timing graphics name them (the paint decides the driver). */
export function cardTags(entries: readonly CardEntry[]): Map<number, CardTag> {
  const tags = new Map<number, CardTag>();
  const used = new Set<DriverInfo>();
  entries.forEach(({ car, livery }, i) => {
    const seat = LIVERIES.findIndex((l) => l.team === livery.team && l.number === livery.number);
    let driver = driverFor(seat >= 0 ? seat : i);
    if (used.has(driver)) driver = DRIVERS.find((d) => !used.has(d)) ?? driver;
    used.add(driver);
    tags.set(car.id, {
      code: driver.code,
      first: driver.first,
      last: driver.last.toLocaleUpperCase('az'),
      team: livery.team.toLocaleUpperCase('az'),
      colour: hex(teamColour(livery.body, livery.trim)),
      number: livery.number,
    });
  });
  return tags;
}

/** What the starting-grid card reads from race control. */
export interface GridSource {
  standings(): readonly { readonly carId: number; readonly status: string }[];
  /** a car's box on the restart grid, 0 = pole; null when it has none */
  restartPlace(carId: number): number | null;
  /** a red flag's standing restart is under way */
  readonly restarting: boolean;
  /** standing restarts begun so far */
  readonly restartCount: number;
}

/**
 * The cars on the starting-grid card, pole first: the race order of the standing restart's grid while one is
 * under way (a car without a box there is left out), else the running order (the start grid before the
 * lights). Pure.
 */
export function gridCardOrder(race: GridSource): number[] {
  const ids = race.standings().map((s) => s.carId);
  if (!race.restarting) return ids;
  const boxed = ids.filter((id) => race.restartPlace(id) !== null);
  return boxed.sort((a, b) => (race.restartPlace(a) ?? 0) - (race.restartPlace(b) ?? 0));
}

/**
 * Must the grid card be (re)filled now? On the grid (or under the lights) when it was last filled for another
 * start: the race's own (restart count 0) or an earlier standing restart. Pure.
 */
export function gridCardDue(phase: RacePhase, filledFor: number | null, restarts: number): boolean {
  return (phase === 'grid' || phase === 'lights') && filledFor !== restarts;
}

/** Laps to go that get a card when the leader starts a lap, or null. Pure. */
export function lapCard(laps: number, lap: number): string | null {
  const left = laps - lap + 1;
  if (laps < 2 || left < 1 || !LAP_CARDS.includes(left)) return null;
  return left === 1 ? 'SON DÖVRƏ' : `${String(left)} DÖVRƏ QALIR`;
}

/**
 * Broadcast cards over the race, world-feed style: the starting grid while the cars wait for the lights,
 * a driver card when the camera picks up another car, laps to go and the final lap as the leader starts it,
 * and the podium once the classification is final (the full results follow). The race-control cards (safety
 * car, VSC, red and green flag) are the Hud's FlagCard, the fastest-lap card is the lap box's banner (Popups.ts). Reads race control and simulation time only, so a frozen screenshot shows
 * what was up at that moment.
 */
export class BroadcastCards {
  private readonly grid = document.createElement('div');
  private readonly intro = document.createElement('div');
  private readonly lap = document.createElement('div');
  private readonly podium = document.createElement('div');
  /** the start the grid card was filled for: race control's restart count then; null before the first */
  private gridFor: number | null = null;
  private introUntil = -Infinity;
  private lapText = '';
  private podiumFrom: number | null = null;
  private podiumClosed = false;
  /** the car on the driver card and its place there, kept up to date while the card is up */
  private introId: number | null = null;
  private introPos: HTMLElement | null = null;

  constructor(
    parent: HTMLElement,
    private readonly tags: ReadonlyMap<number, CardTag>,
    private readonly race: RaceControl,
    private readonly trackLength: number,
    /** 'QRAN PRİ' or 'SPRİNT' */
    private readonly title: string,
    private readonly venue = 'BAKI',
  ) {
    this.grid.className = 'bc-card bc-grid';
    this.intro.className = 'bc-card bc-intro';
    this.lap.className = 'bc-card bc-lap';
    this.podium.className = 'bc-card bc-podium';
    this.podium.addEventListener('click', () => {
      this.podiumClosed = true;
    });
    parent.append(this.grid, this.intro, this.lap, this.podium);
  }

  /** The camera picked up this car: its driver card, from simulation time `time`. */
  introduce(carId: number, time: number): void {
    const tag = this.tags.get(carId);
    if (!tag) return;
    const standing = this.race.standingOf(carId);
    const num = el('span', 'bc-num', String(tag.number));
    num.style.color = tag.colour;
    const bar = el('span', 'bc-bar');
    bar.style.background = tag.colour;
    const who = el('span', 'bc-who');
    who.append(el('small', '', tag.first), el('b', '', tag.last));
    const team = el('span', 'bc-team', tag.team);
    const pos = el('span', 'bc-pos', standing ? `P${String(standing.position)}` : '');
    this.intro.replaceChildren(pos, bar, num, who, team);
    this.introUntil = time + INTRO_SECONDS;
    this.introId = carId;
    this.introPos = pos;
  }

  /** After a replay's rewind: cards put up later in the race come down, the grid and podium can come again. */
  rewound(): void {
    this.introUntil = -Infinity;
    this.introId = null;
    this.gridFor = null;
    this.podiumFrom = null;
    this.podiumClosed = false;
    toggle(this.intro, false);
    toggle(this.podium, false);
    document.documentElement.classList.remove('pg-podium');
  }

  /** Show what is up at simulation time `time` (seconds). */
  update(time: number): void {
    const race = this.race;
    const phase = race.phase;
    // the grid, while the cars wait in their boxes for the red lights: the start's, then each restart's
    const onGrid = phase === 'grid' || phase === 'lights';
    if (gridCardDue(phase, this.gridFor, race.restartCount)) this.fillGrid();
    toggle(this.grid, onGrid);
    const introOn = time < this.introUntil;
    toggle(this.intro, introOn);
    if (introOn && this.introId !== null && this.introPos) {
      const standing = race.standingOf(this.introId);
      const posText = standing ? `P${String(standing.position)}` : '';
      if (this.introPos.textContent !== posText) this.introPos.textContent = posText;
    }
    // racing again after a neutralisation: the green-flag card (Hud's FlagCard) has the top centre then
    const resumed = race.lastRestart;
    const restarting =
      resumed !== null && restartCard(resumed.kind, time - resumed.tick * SIM_DT) !== null;
    const flags = race.flags;
    const flagUp = flags !== null && flags.state !== 'green';
    // laps to go, as the leader starts the lap
    let lapText = '';
    if (phase === 'racing' && !restarting && !flagUp) {
      const lead = race.standings()[0];
      if (lead) {
        const into = lead.progress - lead.laps * this.trackLength;
        if (into >= 0 && into < LAP_CARD_METRES) lapText = lapCard(race.laps, lead.lap) ?? '';
      }
    }
    if (lapText !== this.lapText) {
      this.lapText = lapText;
      if (lapText) {
        this.lap.className = `bc-card bc-lap${lapText === 'SON DÖVRƏ' ? ' final' : ''}`;
        this.lap.replaceChildren(el('i', 'bc-flag'), el('span', '', lapText));
      }
    }
    toggle(this.lap, lapText !== '');
    // the podium, then the full results
    const results = race.results;
    if (results && this.podiumFrom === null) {
      this.podiumFrom = time;
      this.fillPodium(results);
    }
    const podium =
      this.podiumFrom !== null && !this.podiumClosed && time - this.podiumFrom < PODIUM_SECONDS;
    toggle(this.podium, podium);
    document.documentElement.classList.toggle('pg-podium', podium);
  }

  private fillGrid(): void {
    this.gridFor = this.race.restartCount;
    const head = el('div', 'bc-head');
    head.append(el('i', 'bc-mark'), el('span', '', 'START SIRASI'), el('small', '', this.venue));
    const rows = el('div', 'bc-grid-rows');
    gridCardOrder(this.race).forEach((carId, i) => {
      const position = i + 1;
      const tag = this.tags.get(carId);
      const slot = el('div', `bc-slot ${position % 2 === 1 ? 'left' : 'right'}`);
      const bar = el('span', 'bc-bar');
      bar.style.background = tag?.colour ?? '#888';
      const name = el('span', 'bc-name');
      name.append(el('b', '', tag?.last ?? `#${String(carId)}`));
      slot.append(el('span', 'bc-p', String(position)), bar, name);
      // the staggered grid: odd places on the left, each even one half a row lower on the right
      slot.style.gridRow = `${String(position)} / span 2`;
      rows.append(slot);
    });
    this.grid.replaceChildren(head, rows);
  }

  private fillPodium(results: readonly ResultRow[]): void {
    const head = el('div', 'bc-head');
    head.append(
      el('i', 'bc-mark'),
      el('span', '', `PODİUM · ${this.venue} ${this.title}`),
      el('small', '', `${String(this.race.laps)} DÖVRƏ`),
    );
    const steps = el('div', 'bc-steps');
    // second, winner, third: the podium as it stands
    for (const place of [2, 1, 3]) {
      const r = results.find((x) => x.position === place && x.classified);
      const step = el('div', `bc-step p${String(place)}`);
      if (r) {
        const tag = this.tags.get(r.carId);
        const bar = el('span', 'bc-bar');
        bar.style.background = tag?.colour ?? '#888';
        const who = el('span', 'bc-who');
        who.append(el('small', '', tag?.first ?? ''), el('b', '', tag?.last ?? ''));
        step.append(
          el('span', 'bc-place', String(place)),
          bar,
          who,
          el('span', 'bc-team', tag?.team ?? ''),
          el('span', 'bc-time', resultTimeText(r)),
          el('span', 'bc-best', r.bestLap === null ? '' : `ƏN YAXŞI ${formatLapTime(r.bestLap)}`),
        );
      }
      steps.append(step);
    }
    this.podium.replaceChildren(head, steps);
  }
}

function el(tag: string, className = '', text = ''): HTMLElement {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text) e.textContent = text;
  return e;
}

function toggle(e: HTMLElement, on: boolean): void {
  if (e.classList.contains('on') !== on) e.classList.toggle('on', on);
}
