import type { PitStatus } from '@/game/PitStops';
import type { Compound } from '@/sim/Tyres';
import { tyreLetter } from './TyrePanel';
import './pit.css';

/** After the release the stop time stays up this long, seconds. */
const STOP_HOLD = 3;

const NAMES: Readonly<Record<Compound, string>> = { soft: 'YUMŞAQ', medium: 'ORTA', hard: 'SƏRT' };

/** What the pit graphics show this frame. Pure: from the pit status and the simulation clock. */
export interface PitView {
  /** the box call: the pit wall wants the car in (advice), or the stop is booked */
  readonly box: { readonly title: string; readonly sub: string; readonly booked: boolean } | null;
  /** the limiter strip: speed now and the limit, km/h; `over` above the limit in the limit zone */
  readonly limiter: { readonly kmh: number; readonly limit: number; readonly over: boolean } | null;
  /** the stop panel: counting down in the box, then the time it took */
  readonly stop: {
    readonly title: string;
    readonly time: string;
    readonly done: boolean;
    readonly tyre: Compound | null;
    readonly note: string;
  } | null;
}

/**
 * The pit graphics for a car: the box call while the car is still on the track, the limiter strip while the
 * limiter is on, the stop countdown while it stands in the box and its time for a moment after the release.
 */
export function pitView(s: PitStatus, tick: number, dt: number): PitView {
  const onTrack = s.phase === 'track';
  const box =
    onTrack && (s.boxing || s.advised)
      ? {
          title: 'BOX BOX',
          sub: s.boxing ? 'BU DÖVRƏ PİTƏ' : 'PİT DİVARI ÇAĞIRIR · P',
          booked: s.boxing,
        }
      : null;
  const limiter = s.limiter
    ? {
        kmh: Math.round(s.speedKmh),
        limit: s.limitKmh,
        over: s.limitZone && s.speedKmh > s.limitKmh + 0.5,
      }
    : null;
  let stop: PitView['stop'] = null;
  const st = s.stop;
  if (st && s.phase === 'box') {
    stop = {
      title: st.compound === null ? 'STOP-GO' : 'PİT-STOP',
      time: s.holdLeft.toFixed(1),
      done: false,
      tyre: st.compound,
      note: stopNote(st.compound, st.served),
    };
  } else if (st && s.phase === 'lane' && (tick - st.tick) * dt < st.seconds + STOP_HOLD) {
    stop = {
      title: st.compound === null ? 'STOP-GO' : 'PİT-STOP',
      time: `${st.seconds.toFixed(1)} S`,
      done: true,
      tyre: st.compound,
      note: stopNote(st.compound, st.served),
    };
  }
  return { box, limiter, stop };
}

function stopNote(compound: Compound | null, served: number): string {
  const tyre = compound === null ? 'İŞ YOXDUR' : `YENİ ${NAMES[compound]}`;
  return served > 0 ? `+${served.toFixed(0)} SAN. CƏRİMƏ · ${tyre}` : tyre;
}

/**
 * The pit graphics, plain DOM, F1 TV style: a "BOX BOX" card under the race-control notice, the stop panel
 * with its countdown and the new set above the bottom of the screen, the yellow and black limiter strip
 * under it. Text is written only when it changes.
 */
export class PitHud {
  private readonly root = document.createElement('div');
  private readonly box = document.createElement('div');
  private readonly boxTitle = document.createElement('b');
  private readonly boxSub = document.createElement('span');
  private readonly stop = document.createElement('div');
  private readonly stopTitle = document.createElement('span');
  private readonly stopTime = document.createElement('b');
  private readonly stopTyre = document.createElement('i');
  private readonly stopNote = document.createElement('span');
  private readonly limiter = document.createElement('div');
  private readonly limiterSpeed = document.createElement('b');
  private readonly limiterLimit = document.createElement('span');
  private shown = '';

  constructor(parent: HTMLElement) {
    this.root.className = 'pit-hud';
    this.box.className = 'pit-box';
    this.box.append(this.boxTitle, this.boxSub);
    this.stop.className = 'pit-stop';
    const head = document.createElement('div');
    head.className = 'ps-head';
    head.append(this.stopTitle, this.stopTime);
    const foot = document.createElement('div');
    foot.className = 'ps-foot';
    foot.append(this.stopTyre, this.stopNote);
    this.stop.append(head, foot);
    this.limiter.className = 'pit-limiter';
    const label = document.createElement('span');
    label.className = 'pl-label';
    label.textContent = 'PİT LİMİTERİ';
    const unit = document.createElement('span');
    unit.className = 'pl-unit';
    unit.textContent = 'KM/SAAT';
    this.limiter.append(label, this.limiterSpeed, unit, this.limiterLimit);
    this.root.append(this.box, this.stop, this.limiter);
    parent.append(this.root);
  }

  update(view: PitView): void {
    const key = JSON.stringify(view);
    if (key === this.shown) return;
    this.shown = key;
    const { box, stop, limiter } = view;
    this.box.classList.toggle('on', box !== null);
    if (box) {
      this.box.classList.toggle('booked', box.booked);
      this.boxTitle.textContent = box.title;
      this.boxSub.textContent = box.sub;
    }
    this.stop.classList.toggle('on', stop !== null);
    if (stop) {
      this.stop.classList.toggle('done', stop.done);
      this.stopTitle.textContent = stop.title;
      this.stopTime.textContent = stop.time;
      this.stopTyre.className = stop.tyre ? `tyre ${tyreLetter(stop.tyre)}` : 'tyre none';
      this.stopTyre.textContent = stop.tyre ? tyreLetter(stop.tyre) : '';
      this.stopNote.textContent = stop.note;
    }
    this.limiter.classList.toggle('on', limiter !== null);
    if (limiter) {
      this.limiter.classList.toggle('over', limiter.over);
      this.limiterSpeed.textContent = String(limiter.kmh);
      this.limiterLimit.textContent = `/ ${String(limiter.limit)}`;
    }
  }
}
