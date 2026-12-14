import { clamp } from '@/core/math';
import { QUIET_TYRES, readTyres, type TyreSignals } from '@/fx/TyreSignals';
import type { Car } from '@/sim/Car';
import type { CarInput, SimEvent } from '@/sim/types';
import { Ambience } from './Ambience';
import { EngineModel } from './EngineModel';
import { EngineVoice } from './EngineVoice';
import { ImpactSounds } from './ImpactSounds';
import {
  distanceGain,
  engineTone,
  impactLevel,
  newEngineTone,
  newTyreTone,
  panOf,
  tyreTone,
} from './mapping';
import { Mixer } from './Mixer';
import { OpponentVoices } from './OpponentVoices';
import { newZones, type SoundscapeMap } from './soundscape';
import { ScrapeWatch, type KerbMap } from './surfaces';
import { TyreVoice } from './TyreVoice';

export interface RaceAudioOptions {
  /** the car the listener sits in */
  readonly playerId: number;
  readonly kerbs?: KerbMap | null;
  readonly soundscape?: SoundscapeMap | null;
  readonly seed?: number;
  /** master volume to start at; 0 fades in on the first setMuted(false) */
  readonly volume?: number;
  /** which parts to build; all by default (the offline renders switch some off) */
  readonly parts?: Partial<Record<'engine' | 'opponents' | 'tyres' | 'ambience', boolean>>;
}

const MAX_DT = 0.1;

/**
 * All race sound for one listener, on any BaseAudioContext (live or offline). Reads car state, inputs and
 * simulation events after the steps of a frame, never writes to them: the simulation does not know it exists.
 * `time` is the audio clock the frame's changes are scheduled at.
 */
export class RaceAudio {
  readonly mix: Mixer;
  readonly engineModel = new EngineModel();
  private readonly engine: EngineVoice | null;
  private readonly opponents: OpponentVoices | null;
  private readonly tyres: TyreVoice | null;
  private readonly impacts: ImpactSounds;
  private readonly ambience: Ambience | null;
  private readonly scrape = new ScrapeWatch();
  private readonly signals: TyreSignals = { ...QUIET_TYRES };
  private readonly tone = newEngineTone();
  private readonly tyreTone = newTyreTone();
  private readonly zones = newZones();

  constructor(
    ctx: BaseAudioContext,
    private readonly options: RaceAudioOptions,
  ) {
    const parts = { engine: true, opponents: true, tyres: true, ambience: true, ...options.parts };
    this.mix = new Mixer(ctx, options.seed ?? 5, options.volume);
    this.engine = parts.engine ? new EngineVoice(this.mix) : null;
    this.opponents = parts.opponents ? new OpponentVoices(this.mix) : null;
    this.tyres = parts.tyres ? new TyreVoice(this.mix) : null;
    this.impacts = new ImpactSounds(this.mix);
    this.ambience = parts.ambience ? new Ambience(this.mix) : null;
  }

  update(
    cars: readonly Car[],
    inputs: readonly CarInput[],
    events: readonly SimEvent[],
    frameDt: number,
    time: number,
  ): void {
    const player = cars.find((c) => c.id === this.options.playerId);
    if (!player) return;
    const dt = clamp(frameDt, 0, MAX_DT);
    const input = inputs[player.id] ?? player;
    readTyres(player, input, this.signals);
    const speed = player.speed;

    const m = this.engineModel.update(
      {
        kmh: speed * 3.6,
        reversing: player.forwardSpeed < -0.5,
        throttle: input.throttle,
        brake: input.brake,
        spin: this.signals.spin,
      },
      dt,
    );
    engineTone(m.rpm, m.load, m.boost, m.ers, this.tone);
    this.engine?.update(m, this.tone, time, dt);

    for (const e of events) this.heard(e, player, time);
    const kerb = this.options.kerbs?.amount(player.lapDistance, player.trackOffset) ?? 0;
    const grind = this.scrape.update(player);
    tyreTone(this.signals, speed, player.sideSpeed, this.tyreTone);
    this.tyres?.update(this.tyreTone, speed, kerb, grind, time);
    this.opponents?.update(cars, inputs, player, time, dt);

    const map = this.options.soundscape;
    if (map) map.at(player.lapDistance, this.zones);
    this.mix.setEcho(this.zones.stone, time);
    this.ambience?.update(this.zones, this.excitement(cars, player), time, dt);
  }

  setMuted(muted: boolean, time: number): void {
    this.mix.setMuted(muted, time);
  }

  private heard(e: SimEvent, player: Car, time: number): void {
    if (e.type === 'wallHit' && e.carId === player.id) this.scrape.hit(e);
    const mine = e.carId === player.id || (e.type === 'carHit' && e.otherId === player.id);
    const dx = e.x - player.x;
    const dy = e.y - player.y;
    const gain = mine ? 1 : distanceGain(Math.hypot(dx, dy)) * 0.9;
    const pan = panOf(dx, dy, player.heading) * (mine ? 0.5 : 1);
    this.impacts.hit(impactLevel(e.impact), pan, gain, time);
  }

  /** 0..1: fast cars close to the listener, which is what makes a grandstand stand up. */
  private excitement(cars: readonly Car[], player: Car): number {
    let sum = clamp(player.speed / 80, 0, 1) * 0.4;
    for (const c of cars) {
      if (c.id === player.id) continue;
      const d = Math.hypot(c.x - player.x, c.y - player.y);
      if (d < 90) sum += clamp(c.speed / 70, 0, 1) * (1 - d / 90) * 0.5;
    }
    return clamp(sum, 0, 1);
  }
}
