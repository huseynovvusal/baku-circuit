/**
 * Worker that paints full ground tiles off the main thread. It gets a copy of the plan's shape layers once,
 * then answers tile requests in order with the tile's pixels (transferred, not copied).
 */
import { ShapeLayer, type GroundShape } from '@/world/GroundPlan';
import { TilePainter } from './TilePainter';
import type { TileReply, TileRequest } from './tileProtocol';

interface WorkerScope {
  onmessage: ((e: MessageEvent<TileRequest>) => void) | null;
  postMessage(message: TileReply, transfer: Transferable[]): void;
}

const scope = self as unknown as WorkerScope;
let painter: TilePainter | null = null;

const layer = (shapes: readonly GroundShape[]): ShapeLayer => {
  const l = new ShapeLayer();
  for (const s of shapes) l.add(s);
  return l;
};

scope.onmessage = (e) => {
  const m = e.data;
  if (m.type === 'layers') {
    painter = new TilePainter({
      surfaces: m.surfaces.map(layer),
      paints: m.paints.map(layer),
      rubberLayer: layer(m.rubber),
    });
    return;
  }
  if (!painter) return;
  const pixels = painter.paint(m.cx, m.cy);
  scope.postMessage({ cx: m.cx, cy: m.cy, pixels }, [pixels.buffer]);
};
