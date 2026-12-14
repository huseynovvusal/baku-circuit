import { describe, expect, it } from 'vitest';
import { FrameCapture } from '@/audio/capture';
import { EngineModel, type EngineInput } from '@/audio/EngineModel';
import {
  cycleHz,
  DROP_RPM,
  firingHz,
  GEAR_TOPS_KMH,
  gearFor,
  IDLE_RPM,
  LIMITER_RPM,
  rpmInGear,
  SHIFT_RPM,
} from '@/audio/gearbox';
import {
  airCutoff,
  distanceGain,
  doppler,
  engineTone,
  eventsDue,
  impactLevel,
  kerbHz,
  newEngineTone,
  newTyreTone,
  panOf,
  tyreTone,
} from '@/audio/mapping';
import { drain } from '@/audio/Mixer';
import { assignVoices, opponentRpm } from '@/audio/OpponentVoices';
import { buildingBank } from '@/audio/soundBank';
import { castleSpan, newZones, SoundscapeMap } from '@/audio/soundscape';
import {
  clutchBog,
  heldRpm,
  heldThrottle,
  LAUNCH_SECONDS,
  launchChirp,
  StartPhase,
} from '@/audio/StartSounds';
import { KerbMap, ScrapeWatch } from '@/audio/surfaces';
import { encodeWav } from '@/audio/wav';
import { engineHarmonics } from '@/audio/waves';
import { QUIET_TYRES } from '@/fx/TyreSignals';
import { Car } from '@/sim/Car';
import { FORMULA_SPEC } from '@/sim/CarSpec';
import { gearAt } from '@/ui/Hud';
import { bakuCorners, bakuTrack, bakuWorld } from '@/world/baku';

const drive = (kmh: number, throttle: number, brake = 0, spin = 0): EngineInput => ({
  kmh,
  reversing: false,
  throttle,
  brake,
  spin,
});

describe('gearbox', () => {
  it('shows the same gear as the HUD at every speed', () => {
    for (let kmh = 0; kmh <= 380; kmh += 0.5)
      expect(String(gearFor(kmh, false)).replace('0', 'N')).toBe(gearAt(kmh, false));
    expect(gearFor(10, true)).toBe(-1);
  });

  it('keeps a racing engine between the drop and the shift point in gears 2 to 8', () => {
    for (let kmh = GEAR_TOPS_KMH[0]; kmh < 350; kmh += 1) {
      const rpm = rpmInGear(kmh, gearFor(kmh, false));
      expect(rpm).toBeGreaterThanOrEqual(DROP_RPM - 1);
      expect(rpm).toBeLessThanOrEqual(SHIFT_RPM + 1);
    }
  });

  it('drops 1,200 to 1,800 rpm on every upshift from second gear on', () => {
    for (let g = 2; g < 8; g++) {
      const top = GEAR_TOPS_KMH[g - 1] ?? 0;
      const drop = rpmInGear(top - 0.01, g) - rpmInGear(top, g + 1);
      expect(drop).toBeGreaterThan(1200);
      expect(drop).toBeLessThan(1800);
    }
  });

  it('fires three times per crank revolution', () => {
    expect(firingHz(12000)).toBe(600);
    expect(firingHz(10500)).toBe(525);
    expect(cycleHz(12000) * 6).toBe(600);
  });
});

describe('EngineModel', () => {
  /** Full throttle from standstill, with speed rising like a fast car; returns rpm samples per frame. */
  function launch(fps: number, seconds: number, m = new EngineModel()): number[] {
    const out: number[] = [];
    const dt = 1 / fps;
    for (let i = 0; i < seconds * fps; i++) {
      const t = i * dt;
      const kmh = Math.min(330, 300 * (1 - Math.exp(-t / 5)));
      m.update(drive(kmh, 1), dt);
      out.push(m.rpm);
    }
    return out;
  }

  it('runs in the racing band on a full-throttle run and changes up with a torque cut', () => {
    const m = new EngineModel();
    let cuts = 0;
    let gear = 0;
    for (let i = 0; i < 600; i++) {
      const t = i / 60;
      m.update(drive(Math.min(330, 300 * (1 - Math.exp(-t / 5))), 1), 1 / 60);
      if (m.cutStart) cuts++;
      if (t > 4) expect(m.rpm).toBeGreaterThan(9800);
      expect(m.rpm).toBeLessThanOrEqual(LIMITER_RPM);
      gear = m.gear;
    }
    expect(gear).toBeGreaterThanOrEqual(6);
    expect(cuts).toBe(gear - 1);
    expect(m.boost).toBeGreaterThan(0.7);
    expect(m.ers).toBeGreaterThan(0.5);
  });

  it('holds launch revs with the clutch slipping', () => {
    const m = new EngineModel();
    for (let i = 0; i < 30; i++) m.update(drive(5, 1), 1 / 60);
    expect(m.rpm).toBeGreaterThan(9500);
  });

  it('hits the limiter when revved in neutral', () => {
    const m = new EngineModel();
    let hit = false;
    for (let i = 0; i < 120; i++) {
      m.update(drive(0, 1), 1 / 60);
      hit ||= m.limiter;
    }
    expect(hit).toBe(true);
    expect(m.rpm).toBeGreaterThan(14500);
    for (let i = 0; i < 120; i++) m.update(drive(0, 0), 1 / 60);
    expect(m.rpm).toBeLessThan(IDLE_RPM + 300);
  });

  it('crackles after a lift at high revs, harvests and blips its downshifts under braking', () => {
    const m = new EngineModel();
    for (let i = 0; i < 60; i++) m.update(drive(280, 1), 1 / 60);
    m.update(drive(280, 0, 1), 1 / 60);
    expect(m.crackle).toBeGreaterThan(0.5);
    let downs = 0;
    let kmh = 280;
    for (let i = 0; i < 120; i++) {
      kmh -= 1.5;
      m.update(drive(kmh, 0, 1), 1 / 60);
      if (m.shift === -1) downs++;
    }
    expect(downs).toBeGreaterThan(2);
    expect(m.ers).toBeLessThan(-0.5);
    for (let i = 0; i < 200; i++) m.update(drive(kmh, 0, 0), 1 / 60);
    expect(m.crackle).toBe(0);
  });

  it('does not depend on the frame rate', () => {
    const a = launch(60, 3);
    const b = launch(144, 3);
    expect(Math.abs((a[a.length - 1] ?? 0) - (b[b.length - 1] ?? 0))).toBeLessThan(120);
  });

  it('is deterministic', () => {
    expect(launch(60, 4)).toEqual(launch(60, 4));
  });
});

describe('engine tone', () => {
  it('brightens and grows with load and revs', () => {
    const low = engineTone(6000, 0, 0, 0, newEngineTone());
    const high = engineTone(12000, 1, 1, 1, newEngineTone());
    expect(high.cycleHz).toBe(100);
    expect(high.firingHz).toBe(600);
    expect(high.cutoffHz).toBeGreaterThan(low.cutoffHz * 3);
    expect(high.pressGain).toBeGreaterThan(low.pressGain);
    expect(low.overGain).toBeGreaterThan(high.overGain);
    expect(high.whistleGain).toBeGreaterThan(0);
    expect(low.whistleGain).toBe(0);
    expect(high.level).toBeLessThanOrEqual(1);
  });

  it('puts the most energy on the firing harmonics, then the odd half-orders', () => {
    const { amp } = engineHarmonics('press');
    const at = (k: number): number => amp[k] ?? 0;
    expect(at(6)).toBeGreaterThan(at(3));
    expect(at(3)).toBeGreaterThan(at(4));
    expect(at(3)).toBeGreaterThan(at(5));
    expect(at(12)).toBeGreaterThan(at(11));
    expect(amp[0]).toBe(0);
    expect(engineHarmonics('press')).toEqual(engineHarmonics('press'));
  });
});

describe('placing other cars', () => {
  it('raises the pitch of a car coming closer and lowers it going away', () => {
    const v = 250 / 3.6;
    const coming = doppler(-50, 0, v, 0, 0, 0, 0, 0);
    const going = doppler(50, 0, v, 0, 0, 0, 0, 0);
    expect(coming).toBeCloseTo(343 / (343 - v), 5);
    expect(going).toBeCloseTo(343 / (343 + v), 5);
    // two cars side by side at the same speed hear no shift
    expect(doppler(0, 5, v, 0, 0, 0, v, 0)).toBeCloseTo(1, 6);
  });

  it('fades and dulls with distance', () => {
    expect(distanceGain(0)).toBe(1);
    expect(distanceGain(10)).toBeGreaterThan(distanceGain(50));
    expect(distanceGain(400)).toBeLessThan(0.02);
    expect(airCutoff(5)).toBeGreaterThan(airCutoff(200));
  });

  it('pans to the side the car is on, for any heading', () => {
    // heading east, y points south: south is on the right
    expect(panOf(0, 10, 0)).toBeGreaterThan(0.5);
    expect(panOf(0, -10, 0)).toBeLessThan(-0.5);
    expect(panOf(10, 0, 0)).toBeCloseTo(0, 6);
    // heading north (-pi/2): east is on the right
    expect(panOf(10, 0, -Math.PI / 2)).toBeGreaterThan(0.5);
  });

  it('gives voices to the nearest cars and keeps them in their slots', () => {
    const car = (id: number, x: number): Car => {
      const c = new Car(id, FORMULA_SPEC);
      c.x = x;
      return c;
    };
    const cars = [car(0, 0), car(1, 300), car(2, 20), car(3, 50), car(4, 900)];
    const first = assignVoices(cars, 0, 0, 0, [-1, -1]);
    expect(first).toEqual([2, 3]);
    const c1 = cars[1];
    if (c1) c1.x = 10;
    // car 1 comes closest: it takes the slot of the farther car, car 2 keeps its slot
    expect(assignVoices(cars, 0, 0, 0, first)).toEqual([2, 1]);
  });

  it('estimates opponent revs like the player engine', () => {
    expect(opponentRpm(200, false, 1)).toBeGreaterThan(DROP_RPM - 1);
    expect(opponentRpm(5, false, 1)).toBeGreaterThan(9500);
  });
});

describe('tyres, kerbs, walls and hits', () => {
  it('is silent when the tyres grip and squeals when they slide', () => {
    const quiet = tyreTone(QUIET_TYRES, 50, 0, newTyreTone());
    expect(quiet.squealGain).toBe(0);
    const slide = tyreTone({ slide: 1, lock: 0, spin: 0 }, 40, 8, newTyreTone());
    const lock = tyreTone({ slide: 0, lock: 1, spin: 0 }, 40, 0, newTyreTone());
    expect(slide.squealGain).toBeGreaterThan(0.2);
    expect(lock.squealHz).toBeLessThan(slide.squealHz);
    expect(tyreTone(QUIET_TYRES, 80, 0, newTyreTone()).rollGain).toBeGreaterThan(quiet.rollGain);
  });

  it('rumbles faster on a kerb at higher speed', () => {
    expect(kerbHz(40)).toBeGreaterThan(kerbHz(10));
    expect(kerbHz(0)).toBeGreaterThan(0);
  });

  it('finds the kerbs of the Baku lap only at the road edge inside a corner', () => {
    const kerbs = KerbMap.forTrack(bakuTrack);
    const t1 = bakuCorners.find((c) => c.name === 'T1');
    expect(t1).toBeDefined();
    if (!t1) return;
    const half = bakuTrack.widthAt(t1.at) / 2;
    const side = t1.dir === 'L' ? -1 : 1;
    expect(kerbs.amount(t1.at, 0)).toBe(0);
    expect(kerbs.amount(t1.at, side * (half - 0.8))).toBe(1);
    // a long straight has no kerbs
    expect(kerbs.amount(1100, side * (half - 0.8))).toBe(0);
  });

  it('hears a grind only while the car stays against the barrier it hit', () => {
    const watch = new ScrapeWatch();
    const car = new Car(0, FORMULA_SPEC);
    car.vx = 30;
    car.y = -0.95;
    expect(watch.update(car)).toBe(0);
    watch.hit({ type: 'wallHit', carId: 0, x: 0, y: 0, nx: 0, ny: -1, impact: 5, slide: 30 });
    expect(watch.update(car)).toBeGreaterThan(0.5);
    car.y = -3;
    expect(watch.update(car)).toBe(0);
  });

  it('maps impacts to a 0..1 level', () => {
    expect(impactLevel(0)).toBe(0);
    expect(impactLevel(5)).toBeLessThan(impactLevel(15));
    expect(impactLevel(100)).toBe(1);
  });

  it('turns a rate into whole events without losing the fraction', () => {
    let carry = 0;
    let total = 0;
    for (let i = 0; i < 600; i++) {
      const [n, c] = eventsDue(carry, 26, 1 / 60);
      total += n;
      carry = c;
    }
    expect(total).toBe(260);
  });
});

describe('Baku soundscape', () => {
  const map = SoundscapeMap.build(bakuTrack, bakuWorld, {
    stands: [{ from: 5815, to: 239 }],
    stone: castleSpan(bakuCorners),
  });
  const at = (d: number): ReturnType<typeof newZones> => map.at(d, newZones());

  it('hears the sea on the seafront boulevard and stone walls in the Old City', () => {
    const boulevard = at(4800);
    const castle = at(2687);
    expect(boulevard.sea).toBeGreaterThan(0.6);
    expect(castle.sea).toBeLessThan(0.15);
    expect(castle.stone).toBe(1);
    expect(boulevard.stone).toBeLessThan(0.3);
  });

  it('puts the crowd at the stands, across the start line', () => {
    expect(at(5900).crowd).toBe(1);
    expect(at(100).crowd).toBe(1);
    expect(at(3200).crowd).toBe(0);
  });

  it('stays in 0..1 and changes smoothly', () => {
    let prev = at(0);
    for (let d = 1; d < bakuTrack.length; d += 1) {
      const z = at(d);
      for (const k of ['sea', 'park', 'stone', 'crowd', 'city'] as const) {
        expect(z[k]).toBeGreaterThanOrEqual(0);
        expect(z[k]).toBeLessThanOrEqual(1);
        expect(Math.abs(z[k] - prev[k])).toBeLessThan(0.2);
      }
      prev = z;
    }
  });
});

describe('the start', () => {
  it('follows the cues: grid, five lights, lights out, then racing', () => {
    const p = new StartPhase();
    expect(p.stage).toBe('race');
    p.cue({ type: 'grid' }, 0);
    expect(p.held).toBe(true);
    for (let k = 1; k <= 5; k++) p.cue({ type: 'lightOn', index: k }, k);
    expect(p.stage).toBe('lights');
    expect(p.lit).toBe(5);
    p.cue({ type: 'lightsOut' }, 6);
    expect(p.held).toBe(false);
    p.update(6 + LAUNCH_SECONDS / 2);
    expect(p.stage).toBe('launch');
    expect(p.sinceOut(7)).toBeCloseTo(1, 9);
    p.update(6 + LAUNCH_SECONDS + 0.1);
    expect(p.stage).toBe('race');
  });

  it('holds 10,000 to 11,000 rpm under the lights and blips now and then on the grid', () => {
    for (let id = 0; id < 20; id++)
      for (let t = 0; t < 5; t += 0.05) {
        const rpm = heldRpm(heldThrottle('lights', t, id));
        expect(rpm).toBeGreaterThan(9900);
        expect(rpm).toBeLessThanOrEqual(11000);
      }
    let blips = 0;
    let frames = 0;
    for (let t = 0; t < 30; t += 1 / 60, frames++) if (heldThrottle('grid', t, 3) > 0) blips++;
    expect(blips).toBeGreaterThan(0);
    expect(blips / frames).toBeLessThan(0.15);
    expect(heldThrottle('race', 1, 3)).toBe(0);
  });

  it('bogs as the clutch bites, recovers, and chirps the tyres only just after lights out', () => {
    expect(clutchBog(-1)).toBe(1);
    expect(clutchBog(0.06)).toBeCloseTo(0.8, 6);
    expect(clutchBog(1.2)).toBeGreaterThan(0.99);
    expect(launchChirp(0)).toBe(1);
    expect(launchChirp(0.35)).toBeCloseTo(0.5, 6);
    expect(launchChirp(1)).toBe(0);
    expect(launchChirp(-0.1)).toBe(0);
  });

  it('revs a held engine to the grid revs, not into the limiter', () => {
    const m = new EngineModel();
    for (let i = 0; i < 120; i++)
      m.update({ kmh: 0, reversing: false, throttle: 0.9, brake: 0, spin: 0, held: true }, 1 / 60);
    expect(m.limiter).toBe(false);
    expect(m.rpm).toBeGreaterThan(9900);
    expect(m.rpm).toBeLessThan(11000);
    expect(m.gear).toBe(0);
    m.update({ kmh: 2, reversing: false, throttle: 1, brake: 0, spin: 1, bog: 0.8 }, 1 / 60);
    expect(m.gear).toBe(1);
  });
});

describe('recording', () => {
  /** Just enough of a window for the frame clock. */
  function fakeWindow(): Window {
    const style = { display: '', cssText: '' };
    const win = {
      performance: { now: () => 1000 },
      requestAnimationFrame: (): number => 0,
      cancelAnimationFrame: (): void => {},
      document: { createElement: () => ({ style }), body: { append: (): void => {} } },
    };
    return win as unknown as Window;
  }

  it('runs frames on its own clock and dates the marker to its frame', () => {
    const win = fakeWindow();
    const cap = new FrameCapture(win, 5);
    const seen: number[] = [];
    const frame = (now: number): void => {
      seen.push(now);
      win.requestAnimationFrame(frame);
    };
    win.requestAnimationFrame(frame);
    let begun = 0;
    cap.onBegin(() => begun++);
    cap.step(0);
    cap.step(0);
    expect(cap.time).toBeNull();
    cap.begin();
    cap.step(1000 / 30);
    expect(begun).toBe(1);
    expect(cap.time).toBe(0);
    for (let k = 1; k <= 30; k++) {
      if (k === 15) cap.marker();
      cap.step(1000 / 30);
    }
    expect(cap.time).toBeCloseTo(1, 9);
    expect(cap.takeMarker()).toBeCloseTo(0.5, 9);
    expect(cap.takeMarker()).toBeNull();
    expect(seen).toHaveLength(33);
    expect((seen[2] ?? 0) - (seen[1] ?? 0)).toBeCloseTo(1000 / 30, 9);
  });

  it('writes a 16-bit stereo WAV', () => {
    const l = Float32Array.from([0, 0.5, -1, 2]);
    const r = Float32Array.from([1, -0.5, 0, 0]);
    const bytes = encodeWav([l, r], 48000);
    const v = new DataView(bytes.buffer);
    expect(String.fromCharCode(...bytes.subarray(0, 4))).toBe('RIFF');
    expect(v.getUint16(22, true)).toBe(2);
    expect(v.getUint32(24, true)).toBe(48000);
    expect(v.getUint32(40, true)).toBe(16);
    expect(v.getInt16(44 + 4, true)).toBe(16384);
    expect(v.getInt16(44 + 8, true)).toBe(-32767);
    // clipped, not wrapped
    expect(v.getInt16(44 + 12, true)).toBe(32767);
  });

  it('makes the same noise bank in slices as in one go, within range', () => {
    const bank = drain(buildingBank(8000, 3));
    expect(drain(buildingBank(8000, 3))).toEqual(bank);
    expect(bank.white.length).toBe(24000);
    for (const data of [bank.white, bank.brown, bank.wander, bank.applause])
      for (const v of data) expect(Math.abs(v)).toBeLessThanOrEqual(1);
  });

  it('builds the soundscape the same in steps as at once', () => {
    const opts = { stone: castleSpan(bakuCorners), step: 50 };
    const steps = SoundscapeMap.building(bakuTrack, bakuWorld, opts);
    let n = 0;
    let r = steps.next();
    for (; !r.done; r = steps.next()) n++;
    const whole = SoundscapeMap.build(bakuTrack, bakuWorld, opts);
    expect(n).toBe(whole.size);
    expect(r.value.at(2687, newZones())).toEqual(whole.at(2687, newZones()));
  });
});
