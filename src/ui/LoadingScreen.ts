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
      gap: '14px',
      background: '#17181c',
      color: '#eeede6',
      font: "600 14px 'Arial Narrow', 'Roboto Condensed', Arial, sans-serif",
      letterSpacing: '0.08em',
      transition: 'opacity 0.25s',
    });
    const title = el('div', { fontSize: '26px', fontWeight: '800', letterSpacing: '0.04em' });
    title.textContent = 'Bakı Şəhər Halqası';
    const track = el('div', {
      width: 'min(60vw, 360px)',
      height: '6px',
      background: '#33353d',
      borderRadius: '3px',
      overflow: 'hidden',
    });
    this.bar = el('div', { width: '0%', height: '100%', background: '#e8b21c' });
    track.append(this.bar);
    this.label = el('div', { opacity: '0.7', textTransform: 'uppercase', fontSize: '12px' });
    this.root.append(title, track, this.label);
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
