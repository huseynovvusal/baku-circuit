import type { PropCatalog, PropId } from '@/models/PropCatalog';
import type { FollowCamera } from './FollowCamera';
import { PropLayer } from './PropLayer';
import type { SceneItem, SceneLayer } from './Scene';

/** What a marshal post shows (race/Neutralisation.ts SectorFlag; 'none' in normal racing). */
export type PostShow = 'none' | 'yellow' | 'double' | 'green' | 'red';

/** A marshal post or a marshal beside one, with its lap distance. */
export interface MarshalPlacement {
  readonly kind: 'marshalPost' | 'marshal' | 'flagMarshal';
  readonly x: number;
  readonly y: number;
  readonly angle: number;
  readonly lapDistance: number;
}

/** Flags are waved this many times a second (two poses: the flag swung a little either way). */
const WAVE_HZ = 2.5;
/** How far the waved flag swings, radians. */
const WAVE_SWING = 0.2;

/** The model a placement shows for a flag; and whether it waves. */
function lookOf(kind: MarshalPlacement['kind'], show: PostShow): { id: PropId; wave: boolean } {
  if (kind === 'marshalPost') {
    const id: PropId =
      show === 'yellow' || show === 'double'
        ? 'marshalPostYellow'
        : show === 'green'
          ? 'marshalPostGreen'
          : show === 'red'
            ? 'marshalPostRed'
            : 'marshalPost';
    return { id, wave: false };
  }
  if (kind === 'flagMarshal') {
    if (show === 'yellow' || show === 'double') return { id: 'marshal1', wave: true };
    if (show === 'green') return { id: 'marshal2', wave: true };
    return { id: show === 'red' ? 'marshal0' : 'marshal2', wave: false };
  }
  // the second marshal joins in for a double yellow
  return show === 'double' ? { id: 'marshal1', wave: true } : { id: 'marshal0', wave: false };
}

/**
 * The marshal posts and their marshals, showing the flag of their marshal sector: the post's light panel and
 * a waved yellow (both marshals for a double yellow) or green flag. Reads the flags every frame, draws only;
 * one small prop layer per post group and look, made when first needed.
 */
export class MarshalLayer implements SceneLayer {
  /** the flag shown at a lap distance; left alone: normal racing everywhere */
  flagAt: (lapDistance: number) => PostShow = () => 'none';
  /** null: the group has nothing of that kind */
  private readonly layers = new Map<string, PropLayer<MarshalPlacement> | null>();
  /** placements grouped by post (the marshals stand within a few metres of their post) */
  private readonly groups: MarshalPlacement[][] = [];

  constructor(
    private readonly catalog: PropCatalog,
    placements: readonly MarshalPlacement[],
  ) {
    const posts = placements.filter((p) => p.kind === 'marshalPost');
    const byPost = posts.map((p) => [p]);
    for (const p of placements) {
      if (p.kind === 'marshalPost') continue;
      let best = -1;
      let bestD = Infinity;
      posts.forEach((q, i) => {
        const d = Math.hypot(q.x - p.x, q.y - p.y);
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      });
      const group = byPost[best];
      if (group && bestD < 8) group.push(p);
      else byPost.push([p]);
    }
    this.groups = byPost;
  }

  collect(cam: FollowCamera, width: number, height: number, out: SceneItem[]): void {
    const phase = Math.floor((performance.now() / 1000) * WAVE_HZ) % 2;
    this.groups.forEach((group, g) => {
      const head = group[0];
      if (!head) return;
      const show = this.flagAt(head.lapDistance);
      for (const kind of ['marshalPost', 'marshal', 'flagMarshal'] as const) {
        const look = lookOf(kind, show);
        const key = `${String(g)}:${kind}:${look.id}:${look.wave ? String(phase) : '-'}`;
        let layer = this.layers.get(key);
        if (layer === undefined) {
          const swing = look.wave ? (phase === 0 ? -WAVE_SWING : WAVE_SWING) / 2 : 0;
          const items = group
            .filter((p) => p.kind === kind)
            .map((p) => ({ ...p, angle: p.angle + swing }));
          layer = items.length === 0 ? null : new PropLayer(items, () => this.catalog.get(look.id));
          this.layers.set(key, layer);
        }
        layer?.collect(cam, width, height, out);
      }
    });
  }
}
