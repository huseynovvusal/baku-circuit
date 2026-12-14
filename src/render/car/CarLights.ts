import { clamp } from '@/core/math';
import { CAR_LENGTH_VOX, CAR_WIDTH_VOX, FRONT_AXLE, REAR_AXLE } from '@/models/car/frame';
import { stackPoint } from '@/render/LiveStack';
import type { CarAnim } from './CarAnim';

/** A point of the car in slice pixels from the centre of its slices, and the slice it is on. */
interface Spot {
  u: number;
  v: number;
  k: number;
}

/** Voxel (x, y) of the car, its centre, as a spot on level z. Slices are padded by one pixel. */
function spot(x: number, y: number, z: number): Spot {
  return { u: x + 1 - (CAR_LENGTH_VOX + 2) / 2, v: y + 1 - (CAR_WIDTH_VOX + 2) / 2, k: z };
}

/** The rain light on the crash structure and the strips on the endplates (see the car model). */
const RAIN_LIGHT = spot(0.5, 16, 5);
const ENDPLATE_LIGHTS = [spot(0.5, 7.5, 13), spot(0.5, 24.5, 13)] as const;
/** The brake discs, just inside each wheel at hub height: front left, front right, rear left, rear right. */
const DISCS = [
  spot(FRONT_AXLE, 5, 6),
  spot(FRONT_AXLE, 27, 6),
  spot(REAR_AXLE, 7, 6),
  spot(REAR_AXLE, 25, 6),
] as const;

/** A glowing disc cools from yellow through orange to dull red. */
const DISC_CORE = ['#b02a14', '#e84a1a', '#ff8a2a', '#ffcf66'] as const;
const DISC_HALO = 'rgb(255,84,24)';
const LIGHT_CORE = '#ffd9cf';
const LIGHT_HALO = 'rgb(255,36,30)';
/** Below this a disc does not glow. */
const GLOW_FROM = 0.28;

const at = { x: 0, y: 0 };

/**
 * Lights drawn over a car after its stack: the brake lights and the glow of hot brake discs. Plain rectangles
 * of whole pixels, the halo added on with 'lighter' so it brightens what is under it.
 */
export function drawCarLights(
  ctx: CanvasRenderingContext2D,
  anim: CarAnim,
  sx: number,
  sy: number,
  angle: number,
  roll: number,
  pitch: number,
): void {
  const light = anim.brakeLight;
  const hot = Math.max(anim.frontHeat, anim.rearHeat) > GLOW_FROM;
  if (light < 0.05 && !hot) return;
  const X = Math.round(sx);
  const Y = Math.round(sy);
  const prevOp = ctx.globalCompositeOperation;
  if (hot)
    DISCS.forEach((d, i) => {
      const heat = i < 2 ? anim.frontHeat : anim.rearHeat;
      if (heat <= GLOW_FROM) return;
      const t = (heat - GLOW_FROM) / (1 - GLOW_FROM);
      stackPoint(angle, d.u, d.v, d.k, 0, 0, at);
      const x = X + Math.floor(at.x);
      const y = Y + Math.floor(at.y);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.25 + 0.45 * t;
      ctx.fillStyle = DISC_HALO;
      ctx.fillRect(x - 1, y - 1, 3, 3);
      ctx.globalCompositeOperation = prevOp;
      ctx.globalAlpha = 1;
      ctx.fillStyle = DISC_CORE[Math.min(3, Math.floor(t * 4))] ?? DISC_CORE[0];
      ctx.fillRect(x, y, 1, 1);
    });
  // the lights face backwards: full on from behind, a glimpse from the side, nothing from the front
  const facing = clamp(0.25 - 1.5 * Math.sin(angle), 0, 1);
  const level = light * facing;
  if (level >= 0.05) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.6 * level;
    ctx.fillStyle = LIGHT_HALO;
    stackPoint(angle, RAIN_LIGHT.u, RAIN_LIGHT.v, RAIN_LIGHT.k, roll, pitch, at);
    const rx = X + Math.floor(at.x);
    const ry = Y + Math.floor(at.y);
    ctx.fillRect(rx - 2, ry - 1, 4, 3);
    for (const e of ENDPLATE_LIGHTS) {
      stackPoint(angle, e.u, e.v, e.k, roll, pitch, at);
      ctx.fillRect(X + Math.floor(at.x) - 1, Y + Math.floor(at.y) - 1, 2, 3);
    }
    ctx.globalCompositeOperation = prevOp;
    ctx.globalAlpha = Math.min(1, 1.2 * level);
    ctx.fillStyle = LIGHT_CORE;
    ctx.fillRect(rx - 1, ry, 2, 1);
    ctx.globalAlpha = 1;
  }
  ctx.globalCompositeOperation = prevOp;
}
