/** Drag to pan, wheel or pinch-free +/- keys to zoom. Kept tiny until the driving input lands. */
export function attachPanZoom(
  el: HTMLElement,
  onPan: (dx: number, dy: number) => void,
  onZoom: (factor: number) => void,
): void {
  let last: { x: number; y: number } | null = null;
  el.addEventListener('pointerdown', (e) => {
    last = { x: e.clientX, y: e.clientY };
    el.setPointerCapture(e.pointerId);
  });
  el.addEventListener('pointermove', (e) => {
    if (!last) return;
    onPan(e.clientX - last.x, e.clientY - last.y);
    last = { x: e.clientX, y: e.clientY };
  });
  el.addEventListener('pointerup', () => (last = null));
  el.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      onZoom(e.deltaY < 0 ? 1.15 : 1 / 1.15);
    },
    { passive: false },
  );
  window.addEventListener('keydown', (e) => {
    if (e.key === '+' || e.key === '=') onZoom(1.15);
    if (e.key === '-') onZoom(1 / 1.15);
  });
}
