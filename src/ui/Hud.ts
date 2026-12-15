import { LIVERIES } from '@/models/car/liveries';
import { COMPOUNDS } from '@/models/car/palette';
import { DRIVERS, driverFor, type DriverInfo } from '@/race/drivers';
import type { LapTimes } from '@/race/LapTimer';
import type { ResultRow } from '@/race/classification';
import type { Neutralisation } from '@/race/Neutralisation';
import type { RaceControl, RaceEvent } from '@/race/RaceControl';
import type { Car } from '@/sim/Car';
import { SIM_DT } from '@/sim/Simulation';
import type { SimEvent } from '@/sim/types';
import type { Pt } from '@/world/types';
import { compoundLetter, hex, teamColour } from './format';
import { Minimap } from './Minimap';
import type { PitEvent, PitPhase } from '@/race/PitControl';
import type { PitStatus } from '@/game/PitStops';
import { PitHud, pitView } from './PitHud';
import { boxCallLines, pitRadioLines, type BoxCallState } from './pitRadio';
import { Popups, type Tag } from './Popups';
import { radioLines, type RadioContext } from './radio';
import './raceRules.css';
import { RaceResult } from './RaceResult';
import { RaceBoard } from './RaceBoard';
import { SessionInfo, type FlagState } from './SessionInfo';
import { StartGraphic } from './StartGraphic';
import { Telemetry, type Plate } from './Telemetry';
import { TimingTower, type TowerEntry, type TowerStanding, type TowerTyre } from './TimingTower';
import { tyreLetter } from './TyrePanel';
import { tyreAge } from '@/sim/Tyres';
import { raceTitles } from './titles';
import { FlagCard, flagCard, restartCard } from './BroadcastCards';
import type { TowerState } from './TimingTower';

export { gearAt } from './format';

/** Race distance shown on the graphics without race control: the Baku race is 51 laps. */
export const RACE_LAPS = 51;
/** The timing tower and the map order are refreshed this often, seconds. */
const TOWER_EVERY = 0.1;
/** A wall hit this hard (m/s) brings out a yellow flag for YELLOW_SECONDS. */
const YELLOW_IMPACT = 8;
const YELLOW_SECONDS = 5;

/** A car in the race and the paint it wears (the part of Game's Entry the graphics need). */
export interface HudEntry {
  readonly car: Car;
  readonly livery: {
    readonly team: string;
    readonly number: number;
    readonly body: number;
    readonly trim: number;
  };
}

/**
 * The broadcast graphics over the game canvas, plain DOM: timing tower (left), session box and map (top
 * right), onboard telemetry (bottom right), lap box and banners (bottom left), start lights (top centre).
 */
export class Hud {
  private readonly root = document.createElement('div');
  /** frames drawn; from the second one the graphics animate (a frozen screenshot shows them at rest) */
  private frames = 0;
  /**
   * live timing; started afresh when the formation lap is over, so that lap never counts. Held in an object
   * of its own so a replay's rewind (rewindRoots) puts back the board itself, not only its content.
   */
  private readonly timing: { board: RaceBoard };
  /** the radio's "player" is the car followed: a replay plays the followed car's team radio */
  private readonly radio: { playerId: number; readonly code: RadioContext['code'] };
  /** the car the graphics follow (lap box, telemetry, tower highlight, radio): the player, or a replay's */
  private focusId: number;
  private readonly plates = new Map<number, Plate>();
  /** where a car is in the pit lane (PİT in the tower); left unset: no pit lane in this session */
  pitPhase: ((carId: number) => PitPhase) | null = null;
  private readonly tower: TimingTower;
  private readonly session: SessionInfo;
  private readonly map: Minimap;
  private readonly telemetry: Telemetry;
  private readonly popups: Popups;
  private readonly lights: StartGraphic;
  private readonly result: RaceResult;
  private readonly pit: PitHud;
  private readonly flagCard: FlagCard;
  /** the player's pit wall state at the last frame, for the box call */
  private boxCall: BoxCallState = { advised: false, boxing: false, onTrack: true };
  private readonly totalLaps: number;
  private cars: readonly Car[] = [];
  private standings: TowerStanding[] = [];
  private towerAt = -Infinity;
  private yellowUntil = -Infinity;
  private lastObserved: number | null = null;

  constructor(
    parent: HTMLElement,
    /** the key hint of the old dev line; the controls help (Esc) lists the keys now */
    _hint: string,
    private readonly track: { readonly points: readonly Pt[]; readonly length: number },
    entries: readonly HudEntry[],
    playerId: number,
    /** lap metre of the race's start/finish line */
    private readonly lineAt: number,
    private readonly race: RaceControl | null = null,
    /** the race runs with tyre wear: live compounds and ages in the tower, the tyre graphic onboard */
    private readonly tyres = false,
    /** the race's points table: the sprint's names the tower and results "SPRİNT" */
    points?: readonly number[],
  ) {
    this.totalLaps = race?.laps ?? RACE_LAPS;
    this.focusId = playerId;
    const titles = raceTitles(points);
    const root = this.root;
    root.id = 'race-hud';
    const towerEntries: TowerEntry[] = [];
    const tags = new Map<number, Tag>();
    const colours = new Map<number, string>();
    const used = new Set<DriverInfo>();
    entries.forEach(({ car, livery }, i) => {
      // the roster follows the livery list, so the paint decides the driver
      const seat = LIVERIES.findIndex((l) => l.team === livery.team && l.number === livery.number);
      let driver = driverFor(seat >= 0 ? seat : i);
      // two cars in the same paint still get two drivers
      if (used.has(driver)) driver = DRIVERS.find((d) => !used.has(d)) ?? driver;
      used.add(driver);
      const tyre = compoundLetter(livery.number % COMPOUNDS.length);
      const team = teamColour(livery.body, livery.trim);
      towerEntries.push({ id: car.id, code: driver.code, team, tyre });
      tags.set(car.id, {
        code: driver.code,
        name: `${driver.first.charAt(0)}. ${driver.last.toLocaleUpperCase('az')}`,
        first: driver.first,
        last: driver.last.toLocaleUpperCase('az'),
        teamName: livery.team.toLocaleUpperCase('az'),
        team,
      });
      colours.set(car.id, hex(team));
      this.plates.set(car.id, {
        first: driver.first,
        last: driver.last,
        number: driver.number,
        team,
      });
    });
    this.timing = { board: new RaceBoard(track.length, lineAt) };
    this.radio = { playerId, code: (id) => tags.get(id)?.code ?? '???' };
    this.tower = new TimingTower(root, towerEntries, playerId, this.totalLaps, titles.tower);
    const right = document.createElement('div');
    right.className = 'right-col';
    root.append(right);
    this.session = new SessionInfo(right, 'BAKI');
    this.map = new Minimap(right, track.points, colours);
    this.lights = new StartGraphic(root);
    this.popups = new Popups(root, playerId, tags);
    this.telemetry = new Telemetry(
      root,
      this.plates.get(playerId) ?? null,
      tyres ? track.length : null,
    );
    this.result = new RaceResult(root, tags, this.totalLaps, titles.result);
    this.pit = new PitHud(root);
    this.flagCard = new FlagCard(root);
    parent.append(root);
  }

  /** The live timing (whose board a gridReady replaces). */
  private get board(): RaceBoard {
    return this.timing.board;
  }

  /** What the graphics follow from now on: lap box, telemetry plate, tower and map highlight, radio. */
  private setFocus(id: number): void {
    if (id === this.focusId) return;
    this.focusId = id;
    const plate = this.plates.get(id);
    if (plate) this.telemetry.setPlate(plate);
    this.tower.setFocus(id);
    this.popups.follow(id);
    this.radio.playerId = id;
    this.towerAt = -Infinity;
  }

  /** The timing state a replay's rewind must put back with the race (see Game.rewindState). */
  rewindRoots(): object[] {
    return [this.timing];
  }

  /** After a replay's rewind to `tick`: notices and results that came later go, the lap box starts over. */
  rewound(tick: number, classified: boolean): void {
    this.result.rewind(tick, classified);
    this.popups.rewound(this.board);
    this.tower.reset();
    this.towerAt = -Infinity;
    this.yellowUntil = -Infinity;
    this.lastObserved = null;
  }

  /** Follow the race after each batch of simulation steps (also while frozen screenshots fast-forward). */
  observe(
    cars: readonly Car[],
    time: number,
    events: readonly SimEvent[],
    raceEvents: readonly RaceEvent[] = [],
  ): void {
    this.cars = cars;
    this.result.observe(raceEvents, time);
    for (const e of raceEvents) {
      if (e.type === 'gridReady') this.timing.board = new RaceBoard(this.track.length, this.lineAt);
      if (e.type === 'trackLimits') this.board.deleteLap(e.carId);
      this.popups.say(radioLines(e, this.radio), time);
    }
    const results = this.race?.results;
    if (results) this.result.showResults(results);
    // laps under the VSC, the safety car or the red flag are no session best (race control's rule too)
    if (this.race?.neutralised === true) for (const c of cars) this.board.deleteLap(c.id);
    this.board.observe(cars, time);
    const shown = cars.find((c) => c.id === this.focusId);
    if (shown) this.telemetry.observe(shown, time - (this.lastObserved ?? time));
    this.lastObserved = time;
    for (const e of events)
      if (e.type === 'wallHit' && e.impact >= YELLOW_IMPACT)
        this.yellowUntil = time + YELLOW_SECONDS;
  }

  /** What the pit lane announced (radio and race control lines), after each batch of simulation steps. */
  observePits(events: readonly PitEvent[], time: number): void {
    for (const e of events) this.popups.say(pitRadioLines(e, this.radio), time);
  }

  /**
   * The player's pit graphics for this frame (box call, stop countdown, limiter), and the engineer's box call
   * when the pit wall's state changes. Null: no pit stops in this session.
   */
  showPit(status: PitStatus | null, time: number, tick: number): void {
    if (!status) {
      this.pit.update({ box: null, limiter: null, stop: null });
      return;
    }
    const now: BoxCallState = {
      advised: status.advised,
      boxing: status.boxing,
      onTrack: status.phase === 'track',
    };
    this.popups.say(boxCallLines(this.boxCall, now), time);
    this.boxCall = now;
    this.pit.update(pitView(status, tick, SIM_DT));
  }

  /** The set a car runs now, for the tower. */
  private tyreOf(id: number): TowerTyre | null {
    const car = this.cars[id]?.id === id ? this.cars[id] : this.cars.find((c) => c.id === id);
    if (!car) return null;
    return { letter: tyreLetter(car.tyres.compound), age: tyreAge(car.tyres, this.track.length) };
  }

  /**
   * Draw the graphics for this frame. `player` is the car they follow (the player, or a replay's followed
   * car), `times` its lap times; `time` and `tick` are the simulation's.
   */
  update(player: Car, times: LapTimes, time: number, tick: number): void {
    if (++this.frames === 2) this.root.classList.add('live');
    this.setFocus(player.id);
    const race = this.race;
    const holding = race?.holding(tick) ?? false;
    const forming = race?.forming ?? false;
    if (time - this.towerAt >= TOWER_EVERY || time < this.towerAt) {
      this.towerAt = time;
      const phase = this.race?.phase;
      const final = phase === 'finishing' || phase === 'classified';
      const pit = this.pitPhase;
      this.standings =
        final && this.race
          ? classificationOrder(this.race.provisional())
          : this.board
              .standings()
              .map((st) => (pit && pit(st.id) !== 'track' ? { ...st, pit: true } : st));
      this.tower.update(
        this.standings,
        this.race?.leaderLap ?? this.board.leaderLap(),
        this.board.fastestId,
        time,
        final,
        this.tyres ? (id) => this.tyreOf(id) : undefined,
      );
      const flag: FlagState =
        phase === 'finishing' || phase === 'classified'
          ? 'chequered'
          : forming
            ? 'formation'
            : holding
              ? 'start'
              : race?.flags
                ? trackFlag(race.flags)
                : time < this.yellowUntil
                  ? 'yellow'
                  : 'green';
      this.session.update(flag, race ? deltaText(race, player) : '');
      // racing resumed after a neutralisation, seconds ago (the green-flag moment)
      const resumed = race?.lastRestart ?? null;
      const restart = resumed ? { kind: resumed.kind, since: time - resumed.tick * SIM_DT } : null;
      const greenNow =
        flag === 'green' && restart !== null && restartCard(restart.kind, restart.since) !== null;
      this.tower.setState(towerState(flag, greenNow));
      const flags = race?.flags ?? null;
      this.flagCard.update(
        flags && !final ? flagCard(flags.state, flags.stateSeconds, restart) : null,
      );
    }
    const leader = this.standings[0]?.id ?? null;
    this.map.update(this.cars, leader, this.focusId);
    const me = this.standings.find((s) => s.id === this.focusId);
    this.telemetry.update(player, me?.position ?? 1, this.standings.length, time);
    this.popups.update(times, this.board, time);
    // the gantry: green for the formation lap, then the red lights (there is none without a start sequence)
    const start = race?.lights ?? null;
    if (race && (start || forming)) {
      const sinceOut = start && !holding ? (tick - start.lightsOutTick) * SIM_DT : null;
      this.lights.update(race.lamps(tick), sinceOut, forming);
    } else this.lights.update(null, null);
  }
}

/** The tower's frame and band for the flag shown; `greenNow`: racing has just resumed. */
function towerState(flag: FlagState, greenNow: boolean): TowerState {
  switch (flag) {
    case 'formation':
    case 'start':
      return 'none';
    case 'green':
      return greenNow ? 'green' : 'none';
    default:
      return flag;
  }
}

/** The session box's flag for race control's track state (the worst local yellow while green). */
function trackFlag(flags: Neutralisation): FlagState {
  const s = flags.state;
  if (s !== 'green') return s;
  const y = flags.worstYellow;
  return y === 'none' ? 'green' : y;
}

/** The player's delta under the VSC or the safety car, as the dashboard shows it ("+0.4"); '' without one. */
function deltaText(race: RaceControl, player: Car): string {
  const d = race.flags?.delta(player.id, player, race.progressOf(player.id)) ?? null;
  if (d === null) return '';
  const shown = Math.round(Math.max(-9.9, Math.min(9.9, d)) * 10) / 10;
  return `${shown >= 0 ? '+' : '−'}${Math.abs(shown).toFixed(1)}`;
}

/** The tower order once the chequered flag is out: the classification as it stands, gaps to the winner. */
export function classificationOrder(rows: readonly ResultRow[]): TowerStanding[] {
  return rows.map((r) => {
    const gap = r.gap.kind === 'time' ? r.gap.seconds : r.gap.kind === 'winner' ? 0 : null;
    const lapsDown = r.gap.kind === 'laps' ? r.gap.laps : 0;
    return {
      id: r.carId,
      position: r.position,
      gap,
      interval: null,
      lapsDown,
      lapsDownAhead: 0,
      finished: r.status === 'finished',
      out: r.status === 'dnf',
    };
  });
}
