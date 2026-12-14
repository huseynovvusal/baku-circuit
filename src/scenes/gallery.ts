import { TAU } from '@/core/math';
import { buildFormulaCar, LIVERIES } from '@/models/formulaCar';
import { isPropId, PROP_IDS, PropCatalog, type PropId } from '@/models/PropCatalog';
import { PROP_SPECS } from '@/models/propSpecs';
import { BakedSprite } from '@/render/BakedSprite';
import { makeSurface } from '@/render/canvas';
import { LiveStack } from '@/render/LiveStack';
import { SHADOW_DX, SHADOW_DY, SQUASH } from '@/render/projection';
import { VoxelModel } from '@/voxel/VoxelModel';

/**
 * Model sheet, a development view opened with ?scene=gallery.
 *   ?scene=gallery                          every model once, with its name
 *   ?scene=gallery&model=<id>               one model from 8 sides, with its shadow (ids: the prop ids, car0..car19)
 *   ?scene=gallery&model=<id>&angles=16     from 16 sides (any number from 1 to 32)
 *   ?scene=gallery&model=<id>,<id>,...      several models, each from that many sides
 *   &zoom=<n>                               screen pixels per game pixel; chosen to fit when left out
 */

const GROUND = '#5b5c62';
const LABEL = '#e9e6dc';
const GAP = 6;
/** room under every exhibit for its name, game pixels */
const LABEL_ROOM = 9;
/** room above the first shelf for the title */
const TOP = 14;
/** the three-quarter view used on the overview sheet */
const SHEET_ANGLE = TAU / 16;
const ZOOMS = [4, 3, 2, 1, 0.5] as const;

/** One model at one angle, with what is needed to draw it. (x, y) is the model's ground centre. */
interface Exhibit {
  readonly label: string;
  readonly model: VoxelModel;
  /** game pixels per voxel of the model */
  readonly scale: number;
  readonly angle: number;
  draw(ctx: CanvasRenderingContext2D, x: number, y: number): void;
  drawShadow(ctx: CanvasRenderingContext2D, x: number, y: number): void;
}

/** How far an exhibit reaches from its ground centre, shadow included. */
interface Reach {
  readonly left: number;
  readonly right: number;
  readonly up: number;
  readonly down: number;
}

interface Placed {
  readonly exhibit: Exhibit;
  readonly x: number;
  readonly y: number;
}

interface Sheet {
  readonly placed: Placed[];
  /** lowest used line, game pixels */
  readonly bottom: number;
}

function reachOf(e: Exhibit): Reach {
  const k = e.scale;
  const sw = e.model.sw * k;
  const sh = e.model.sh * k;
  const n = e.model.n * k;
  const c = Math.abs(Math.cos(e.angle));
  const s = Math.abs(Math.sin(e.angle));
  const halfX = Math.ceil((sw * c + sh * s) / 2) + 1;
  const halfY = Math.ceil(((sw * s + sh * c) / 2) * SQUASH) + 1;
  const shadow = e.model.castsShadow ? n : 0;
  return {
    left: halfX,
    right: halfX + Math.ceil(shadow * SHADOW_DX),
    up: halfY + n,
    down: halfY + Math.ceil(shadow * SHADOW_DY),
  };
}

function spriteExhibit(label: string, sprite: BakedSprite, angle: number, scale: number): Exhibit {
  return {
    label,
    model: sprite.model,
    scale,
    angle,
    draw: (ctx, x, y) => {
      sprite.draw(ctx, x, y, angle);
    },
    drawShadow: (ctx, x, y) => {
      sprite.drawShadow(ctx, x, y, angle);
    },
  };
}

function carModels(): VoxelModel[] {
  return LIVERIES.map((l) => VoxelModel.fromVox(buildFormulaCar(l)));
}

function carExhibit(label: string, model: VoxelModel, live: LiveStack, angle: number): Exhibit {
  return {
    label,
    model,
    scale: 1,
    angle,
    draw: (ctx, x, y) => {
      live.draw(ctx, model, x, y, angle);
    },
    drawShadow: (ctx, x, y) => {
      live.drawShadow(ctx, model, x, y, angle);
    },
  };
}

function liveStackFor(models: readonly VoxelModel[]): LiveStack {
  return new LiveStack(
    Math.max(...models.map((m) => m.radius)),
    Math.max(...models.map((m) => m.n)),
  );
}

/** Every car and every prop once. */
function overview(): Exhibit[] {
  const cars = carModels();
  const live = liveStackFor(cars);
  const catalog = new PropCatalog();
  return [
    ...PROP_IDS.map((id) => {
      const spec = PROP_SPECS[id];
      const angle = spec.aligned && id !== 'maidenTower' ? SHEET_ANGLE : 0;
      return spriteExhibit(id, catalog.get(id), angle, spec.scale);
    }),
    ...cars.map((m, i) => carExhibit(`car${String(i)}`, m, live, SHEET_ANGLE)),
  ];
}

/** One prop from `count` sides, and how long it took to build. */
function propTurnaround(id: PropId, count: number): { exhibits: Exhibit[]; note: string } {
  const spec = PROP_SPECS[id];
  const t0 = performance.now();
  const vox = spec.build();
  const t1 = performance.now();
  const model = VoxelModel.fromVox(vox, {
    outline: spec.outline,
    castsShadow: spec.shadow,
    grain: spec.grain,
  });
  const t2 = performance.now();
  const sprite = new BakedSprite(model, count, spec.scale);
  const t3 = performance.now();
  const ms = (a: number, b: number): string => `${(b - a).toFixed(0)} ms`;
  const note =
    `${String(vox.sx)} x ${String(vox.sy)} x ${String(model.n)} voxels at ${spec.scale === 1 ? '16' : '8'}/m, ` +
    `${String(spec.length)} x ${String(spec.width)} x ${String(spec.height)} m, ` +
    `build ${ms(t0, t1)}, shade ${ms(t1, t2)}, bake ${String(count)} angles ${ms(t2, t3)} ` +
    `(the game bakes ${String(spec.angles)})`;
  return {
    exhibits: turnaround(count, (a) => spriteExhibit(degrees(a), sprite, a, spec.scale)),
    note,
  };
}

function carTurnaround(index: number, count: number): Exhibit[] {
  const models = carModels();
  const model = models[index] ?? models[0];
  if (!model) return [];
  const live = liveStackFor(models);
  return turnaround(count, (a) => carExhibit(degrees(a), model, live, a));
}

function turnaround(count: number, make: (angle: number) => Exhibit): Exhibit[] {
  return Array.from({ length: count }, (_, i) => make((i / count) * TAU));
}

const degrees = (a: number): string => `${((a / TAU) * 360).toFixed(0)}°`;

/** Label text height in output pixels, for `k` output pixels per game pixel. */
const fontSize = (k: number): number => Math.max(10, Math.round(7 * k));

/** Width an exhibit needs on its shelf, game pixels: the model with its shadow, or its name if that is wider. */
function widthOf(e: Exhibit, k: number): number {
  const r = reachOf(e);
  return Math.max(r.left + r.right, Math.ceil((e.label.length * fontSize(k) * 0.62) / k));
}

/** Break a list of exhibits into rows no wider than `width`. */
function shelves(exhibits: readonly Exhibit[], width: number, k: number): Exhibit[][] {
  const rows: Exhibit[][] = [];
  let row: Exhibit[] = [];
  let used = 0;
  for (const e of exhibits) {
    const w = widthOf(e, k) + GAP;
    if (used + w > width && row.length > 0) {
      rows.push(row);
      row = [];
      used = 0;
    }
    row.push(e);
    used += w;
  }
  if (row.length > 0) rows.push(row);
  return rows;
}

/**
 * Put the exhibits on shelves, left to right, top to bottom, without overlaps. All exhibits of a shelf stand
 * on one ground line. Very tall ones (the tower) get a column of their own on the left of a crowded sheet so
 * they do not waste a whole shelf.
 */
function layout(exhibits: readonly Exhibit[], width: number, k: number): Sheet {
  const top = TOP;
  const placed: Placed[] = [];
  const tall = exhibits.length > 8 ? exhibits.filter((e) => reachOf(e).up > 360) : [];
  let left = GAP;
  let bottom = top;
  for (const e of tall) {
    const r = reachOf(e);
    placed.push({ exhibit: e, x: left + r.left, y: top + r.up });
    left += widthOf(e, k) + GAP;
    bottom = Math.max(bottom, top + r.up + r.down + LABEL_ROOM);
  }
  let y = top;
  for (const row of shelves(
    exhibits.filter((e) => !tall.includes(e)),
    width - left,
    k,
  )) {
    const reaches = row.map(reachOf);
    const up = Math.max(...reaches.map((r) => r.up));
    const down = Math.max(...reaches.map((r) => r.down));
    let x = left;
    row.forEach((e, i) => {
      const r = reaches[i];
      const w = widthOf(e, k);
      // centre the model with its shadow in its slot
      if (r) placed.push({ exhibit: e, x: x + r.left + ((w - r.left - r.right) >> 1), y: y + up });
      x += w + GAP;
    });
    y += up + down + LABEL_ROOM + GAP;
  }
  return { placed, bottom: Math.max(bottom, y) };
}

function draw(
  ctx: CanvasRenderingContext2D,
  placed: readonly Placed[],
  width: number,
  height: number,
): void {
  ctx.fillStyle = GROUND;
  ctx.fillRect(0, 0, width, height);
  const shadows = makeSurface(width, height);
  for (const p of placed) p.exhibit.drawShadow(shadows.ctx, p.x, p.y);
  ctx.globalAlpha = 0.3;
  ctx.drawImage(shadows.canvas, 0, 0);
  ctx.globalAlpha = 1;
  // back to front, so a near exhibit may cover the foot of a far one's shadow but never the other way
  for (const p of [...placed].sort((a, b) => a.y - b.y)) p.exhibit.draw(ctx, p.x, p.y);
}

function labels(
  out: CanvasRenderingContext2D,
  placed: readonly Placed[],
  k: number,
  title: string,
): void {
  out.font = `${String(fontSize(k))}px ui-monospace, Menlo, Consolas, monospace`;
  out.fillStyle = LABEL;
  out.textBaseline = 'top';
  out.textAlign = 'left';
  out.fillText(title, GAP * k, 3 * k);
  out.textAlign = 'center';
  for (const p of placed) {
    const r = reachOf(p.exhibit);
    out.fillText(p.exhibit.label, p.x * k, (p.y + r.down + 1) * k);
  }
}

interface Request {
  readonly exhibits: Exhibit[];
  readonly title: string;
  readonly zoom: number | null;
}

function request(): Request {
  const q = new URLSearchParams(location.search);
  const zoomValue = Number(q.get('zoom') ?? NaN);
  const zoom = Number.isFinite(zoomValue) && zoomValue > 0 ? zoomValue : null;
  const ids = (q.get('model') ?? '').split(',').filter((id) => id !== '');
  const count = Math.min(32, Math.max(1, Math.round(Number(q.get('angles') ?? 8)) || 8));
  if (ids.length === 0) return { exhibits: overview(), title: 'models (1 pixel = 1/16 m)', zoom };
  const exhibits: Exhibit[] = [];
  const notes: string[] = [];
  for (const id of ids) {
    const car = /^car(\d|1\d)$/.exec(id);
    if (car) exhibits.push(...carTurnaround(Number(car[1]), count));
    if (!isPropId(id)) continue;
    const t = propTurnaround(id, count);
    exhibits.push(...t.exhibits);
    notes.push(`${id}: ${t.note}`);
  }
  return { exhibits, title: notes.length === 1 ? (notes[0] ?? '') : ids.join(', '), zoom };
}

/** Output pixels per game pixel: never below one, the page shrinks the canvas when the zoom is a fraction. */
const outputScale = (zoom: number): number => Math.max(1, Math.round(zoom));

export function runGallery(canvas: HTMLCanvasElement, scale: number): void {
  const req = request();
  const sheetAt = (zoom: number): Sheet =>
    layout(req.exhibits, Math.floor(canvas.clientWidth / zoom), outputScale(zoom));
  const fits = (zoom: number): boolean => sheetAt(zoom).bottom <= canvas.clientHeight / zoom;
  const zoom = req.zoom ?? ZOOMS.find((z) => z <= Math.max(scale, 4) && fits(z)) ?? 0.5;
  const W = Math.ceil(canvas.clientWidth / zoom);
  const H = Math.ceil(canvas.clientHeight / zoom);
  const k = outputScale(zoom);
  const { placed } = sheetAt(zoom);
  const { canvas: low, ctx } = makeSurface(W, H, true);
  draw(ctx, placed, W, H);
  canvas.width = W * k;
  canvas.height = H * k;
  const out = canvas.getContext('2d');
  if (!out) throw new Error('2D canvas is not available');
  out.imageSmoothingEnabled = false;
  out.drawImage(low, 0, 0, W * k, H * k);
  labels(out, placed, k, req.title);
  canvas.title = req.title;
}
