import type { Rgb } from '@/core/color';
import { TEAMS } from '@/models/car/liveries';
import { standingFigure, type Outfit } from '@/models/people';
import { Vox } from '@/voxel/Vox';
import { VoxelModel } from '@/voxel/VoxelModel';
import { BOX_LINE, PIT_TEAMS, type PitLane } from '@/world/PitLane';
import { BakedSprite } from './BakedSprite';
import type { FollowCamera } from './FollowCamera';
import type { SceneItem, SceneLayer } from './Scene';

/** Where the crew of one team stands while no car of theirs comes in: on the apron in front of the garage. */
const IDLE_LATERAL = -5.6;
const IDLE_SPACING = 1.5;
/**
 * Working spots round a car standing in its box, metres ahead and right of the car's centre: the four wheel
 * men, the front and the rear jack.
 */
const WORK: readonly (readonly [number, number])[] = [
  [1.7, -1.55],
  [1.7, 1.55],
  [-1.75, -1.55],
  [-1.75, 1.55],
  [3.6, 0],
  [-3.5, 0],
];
/** The crew walk out to the box while their car is this close to it, metres along the lane. */
const CALL_DISTANCE = 12;
/** A car counts as in the working lane right of the lane centre up to here, metres (fast lane cars pass). */
const WORKING_LANE_EDGE = -0.8;
/** In the last part of a stop the wheel men step back from the car, seconds and metres. */
const STEP_BACK_SECONDS = 0.35;
const STEP_BACK = 0.6;
const SKIN: readonly Rgb[] = [0xd9a47c, 0xc68b5f, 0xe8bf98];
/** Only crews this close to the screen are drawn, game pixels outside the edges. */
const CULL = 60;

/** One standing crew member this frame. */
class CrewItem implements SceneItem {
  depth = 0;
  x = 0;
  y = 0;
  /** world direction the person faces, radians */
  facing = 0;
  sprite: BakedSprite | null = null;

  draw(ctx: CanvasRenderingContext2D, cam: FollowCamera): void {
    this.sprite?.draw(
      ctx,
      Math.round(cam.screenX(this.x, this.y)),
      Math.round(cam.screenY(this.x, this.y)),
      this.angle(cam),
    );
  }

  drawShadow(ctx: CanvasRenderingContext2D, cam: FollowCamera): void {
    this.sprite?.drawShadow(
      ctx,
      Math.round(cam.screenX(this.x, this.y)),
      Math.round(cam.screenY(this.x, this.y)),
      this.angle(cam),
    );
  }

  /** People are modelled facing +y: the model turns a quarter less than the way they look. */
  private angle(cam: FollowCamera): number {
    return this.facing - Math.PI / 2 + cam.phi;
  }
}

/** A car as the crew sees it: where it is (read only). */
export interface CrewCar {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly heading: number;
}

/**
 * The pit crews: six people per team in team colours. They wait in front of their garage and walk out to
 * the box when one of their cars comes in, stand round it at the wheels and the jacks during the stop and
 * step back at its end. Positions follow from the cars and the lane only (no clock of its own), so a frozen
 * picture shows the same crew every time. Draw-only: nothing here feeds back into the simulation.
 */
export class PitCrewLayer implements SceneLayer {
  private sprites: BakedSprite[] | null = null;
  private readonly items: CrewItem[] = [];

  /**
   * @param holdLeft seconds a car still stands in its box (0 when it is not stopped), if the game knows it
   */
  constructor(
    private readonly lane: PitLane,
    private readonly cars: readonly CrewCar[],
    private readonly holdLeft: (carId: number) => number = () => 0,
  ) {
    for (let i = 0; i < PIT_TEAMS * WORK.length; i++) this.items.push(new CrewItem());
  }

  collect(cam: FollowCamera, width: number, height: number, out: SceneItem[]): void {
    const lane = this.lane;
    for (let team = 0; team < PIT_TEAMS; team++) {
      const box = lane.boxOf(team).s;
      const [bx, by] = lane.pointAt(box, BOX_LINE);
      const sx = cam.screenX(bx, by);
      const sy = cam.screenY(bx, by);
      if (sx < -CULL || sx > width + CULL || sy < -CULL || sy > height + CULL) continue;
      const sprites = this.bake();
      const h = lane.headingAt(box);
      const { car, k } = this.called(team, box);
      const hold = car ? this.holdLeft(car.id) : 0;
      const back = hold > 0 && hold < STEP_BACK_SECONDS ? STEP_BACK : 0;
      // where the car stands (or will): the car itself once it is there, else the box
      const cx = car && k >= 1 ? car.x : bx;
      const cy = car && k >= 1 ? car.y : by;
      const ch = car && k >= 1 ? car.heading : h;
      const ca = Math.cos(ch);
      const sa = Math.sin(ch);
      WORK.forEach(([along, side], i) => {
        const item = this.items[team * WORK.length + i];
        if (!item) return;
        const [ix, iy] = lane.pointAt(
          box + (i - (WORK.length - 1) / 2) * IDLE_SPACING,
          IDLE_LATERAL,
        );
        // the wheel men step out sideways at the end, the jack men stay until the car rolls
        const out2 = i < 4 ? Math.sign(side) * back : 0;
        const wx = cx + ca * along - sa * (side + out2);
        const wy = cy + sa * along + ca * (side + out2);
        item.x = ix + (wx - ix) * k;
        item.y = iy + (wy - iy) * k;
        item.facing = k > 0 ? Math.atan2(cy - item.y, cx - item.x) : h + Math.PI / 2;
        item.sprite = sprites[(team * 2 + (i % 2)) % sprites.length] ?? null;
        item.depth = cam.screenY(item.x, item.y);
        out.push(item);
      });
    }
  }

  /** The team's car coming into (or standing in) its box, and how far out the crew has walked, 0..1. */
  private called(team: number, box: number): { car: CrewCar | null; k: number } {
    let best: CrewCar | null = null;
    let k = 0;
    for (const car of this.cars) {
      if (car.id % PIT_TEAMS !== team) continue;
      const at = this.lane.locate(car.x, car.y);
      // in the working lane (or turning into it), near the box
      if (at.lateral > WORKING_LANE_EDGE || at.lateral < BOX_LINE - 2) continue;
      const d = Math.abs(at.s - box);
      const kk = Math.min(1, Math.max(0, 1 - (d - 0.5) / CALL_DISTANCE));
      if (kk > k) {
        k = kk;
        best = car;
      }
    }
    return { car: best, k };
  }

  /** Two figures per team (helmet colours differ), baked on first sight of a crew. */
  private bake(): BakedSprite[] {
    if (this.sprites) return this.sprites;
    const sprites: BakedSprite[] = [];
    TEAMS.slice(0, PIT_TEAMS).forEach((t, team) => {
      for (const n of [0, 1]) {
        const outfit: Outfit = {
          legs: t.trim,
          top: t.body,
          skin: SKIN[(team + n) % SKIN.length] ?? 0xd9a47c,
          head: n === 0 ? t.accent : t.trim,
          wear: 'helmet',
          ...(n === 1 ? { bib: t.accent } : {}),
        };
        const v = new Vox(9, 6, 28);
        standingFigure(v, 2, 1, 0, outfit);
        const model = VoxelModel.fromVox(v, { outline: 'hard', castsShadow: true, grain: 0 });
        sprites.push(new BakedSprite(model, 32, 1));
        model.release();
      }
    });
    this.sprites = sprites;
    return sprites;
  }
}
