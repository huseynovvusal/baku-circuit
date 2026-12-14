import { clamp } from '@/core/math';

/**
 * The sound's gearbox. The simulation has no engine or gears, so engine speed is read off road speed the way
 * the HUD does it (ui/Hud.ts gearAt): eight forward gears, gears 1 to 7 end at the HUD's speeds.
 *
 * Numbers follow a current 1.6 litre V6 turbo-hybrid: on track it lives between about 10,000 and 12,500 rpm,
 * the seamless box changes up in 30 to 50 ms and drops 1,200 to 1,800 rpm, and the limiter is at 15,000.
 */

/** Top speed of each gear, km/h. The first seven are the HUD's GEAR_TOPS. */
export const GEAR_TOPS_KMH = [85, 130, 170, 210, 250, 285, 315, 350] as const;
export const GEARS = GEAR_TOPS_KMH.length;
export const IDLE_RPM = 4500;
/** where the driver changes up */
export const SHIFT_RPM = 12000;
/** engine speed straight after an upshift in gears 2 to 8 */
export const DROP_RPM = 10400;
/** what the clutch holds the engine at for a standing start */
export const LAUNCH_RPM = 10500;
export const LIMITER_RPM = 15000;
/** revs a driver holds on the grid with the clutch in while the lights come on */
export const GRID_RPM = 11000;

/** Gear for a road speed: -1 reverse, 0 neutral, 1..8. Agrees with the HUD's gear readout. */
export function gearFor(kmh: number, reversing: boolean): number {
  if (reversing) return -1;
  if (kmh < 1) return 0;
  const i = GEAR_TOPS_KMH.findIndex((top) => kmh < top);
  return i < 0 ? GEARS : i + 1;
}

/**
 * Engine speed with the clutch closed in `gear` at `kmh`. First gear is a plain ratio; in the higher gears the
 * engine sweeps from DROP_RPM at the previous gear's top to SHIFT_RPM at this gear's top, which is how a
 * closely spaced eight-speed box sounds (the HUD's gear speeds are wider apart than a real box).
 */
export function rpmInGear(kmh: number, gear: number): number {
  if (gear === 0) return IDLE_RPM;
  if (gear < 0) return IDLE_RPM + Math.abs(kmh) * 180;
  const g = Math.min(gear, GEARS);
  const hi = GEAR_TOPS_KMH[g - 1] ?? 350;
  if (g === 1) return Math.max(IDLE_RPM, (SHIFT_RPM * kmh) / hi);
  const lo = GEAR_TOPS_KMH[g - 2] ?? 0;
  const u = (kmh - lo) / (hi - lo);
  return clamp(DROP_RPM + (SHIFT_RPM - DROP_RPM) * u, IDLE_RPM, LIMITER_RPM);
}

/** 0 at idle, 1 at the shift point. */
export function rpmFraction(rpm: number): number {
  return clamp((rpm - IDLE_RPM) / (SHIFT_RPM - IDLE_RPM), 0, 1.4);
}

/** Firing frequency of a four-stroke V6: three firings per crank revolution, Hz. */
export function firingHz(rpm: number): number {
  return (rpm / 60) * 3;
}

/** One engine cycle (two crank revolutions), Hz. The engine's harmonic series is built on this. */
export function cycleHz(rpm: number): number {
  return rpm / 120;
}
