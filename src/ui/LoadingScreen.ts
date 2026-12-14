/**
 * Full-screen cover shown while the map is prepared: a title, what is being done and a progress bar.
 * It also publishes the progress on the page (`data-load-progress` on <html>, 0..1) for tools that wait.
 * Styles are inline so the screen shows before anything else is ready.
 */
export class LoadingScreen {
  private readonly root: HTMLDivElement;
  private readonly bar: HTMLDivElement;
  private readonly label: HTMLDivElement;
  private shown = -1;

  constructor(parent: HTMLElement = document.body) {
    this.root = el('div', {
      position: 'fixed',
      inset: '0',
      zIndex: '50',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '16px',
      background: 'radial-gradient(ellipse at 50% 40%, #1a1a22, #050507 70%)',
      color: '#ffffff',
      font: "600 14px 'Saira', 'Arial Narrow', Arial, sans-serif",
      letterSpacing: '0.08em',
      transition: 'opacity 0.25s',
    });
    // the same head as the timing tower: the flag mark and the series name
    const brand = el('div', {
      display: 'flex',
      alignItems: 'center',
      gap: '10px',
      fontSize: '13px',
      fontWeight: '800',
      fontStretch: '118%',
      letterSpacing: '0.2em',
      color: '#d8d8de',
    });
    const mark = el('div', {
      width: '26px',
      height: '16px',
      borderRadius: '2px',
      transform: 'skewX(-20deg)',
      background: 'linear-gradient(180deg, #00b5e2 0 33.3%, #ef3340 33.3% 66.6%, #509e2f 66.6%)',
    });
    const series = el('div', {});
    series.textContent = 'QRAN PRİ';
    brand.append(mark, series);
    const title = el('div', {
      fontSize: '30px',
      fontWeight: '800',
      fontStretch: '112%',
      letterSpacing: '0.06em',
    });
    title.textContent = 'BAKI ŞƏHƏR HALQASI';
    const track = el('div', {
      width: 'min(60vw, 380px)',
      height: '4px',
      background: 'rgba(255, 255, 255, 0.12)',
      overflow: 'hidden',
    });
    this.bar = el('div', { width: '0%', height: '100%', background: '#ffffff' });
    track.append(this.bar);
    this.label = el('div', {
      color: '#9c9ca8',
      textTransform: 'uppercase',
      fontSize: '11px',
      fontWeight: '700',
      letterSpacing: '0.16em',
    });
    this.root.append(brand, title, track, this.label);
    parent.append(this.root);
    this.set(0, 'yüklənir');
  }

  /** Show progress 0..1 and what is being prepared. */
  set(progress: number, what: string): void {
    const p = Math.max(0, Math.min(1, progress));
    const pct = Math.round(p * 100);
    if (pct !== this.shown) {
      this.shown = pct;
      this.bar.style.width = `${String(pct)}%`;
      document.documentElement.dataset.loadProgress = p.toFixed(2);
    }
    this.label.textContent = what;
  }

  /** Fade out and remove the screen. */
  close(): void {
    document.documentElement.dataset.loadProgress = '1';
    this.root.style.opacity = '0';
    setTimeout(() => {
      this.root.remove();
    }, 300);
  }
}

function el(tag: 'div', style: Partial<CSSStyleDeclaration>): HTMLDivElement {
  const node = document.createElement(tag);
  Object.assign(node.style, style);
  return node;
}
