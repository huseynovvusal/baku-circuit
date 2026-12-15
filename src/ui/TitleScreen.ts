import type { Pt } from '@/world/types';
import { button, hintLine, layer, type ShellScreen } from './MenuList';

export interface TitleInfo {
  /** centre line, metres (x east, y south) */
  readonly points: readonly Pt[];
  /** lap length, metres */
  readonly length: number;
  readonly corners: number;
}

const SVG = 'http://www.w3.org/2000/svg';

/**
 * The opening screen: the game's name, the venue, the lap drawn as a line, the map credit and the way on.
 * The race loads behind it; once it runs the backdrop clears to show the race.
 */
export class TitleScreen implements ShellScreen {
  readonly root: HTMLElement;
  private readonly bar = document.createElement('i');
  private readonly loadText = document.createElement('span');
  private readonly timer: number;

  constructor(
    info: TitleInfo,
    private readonly onContinue: () => void,
  ) {
    const hero = document.createElement('div');
    hero.className = 'pg-hero';
    const series = document.createElement('div');
    series.className = 'pg-series';
    const mark = document.createElement('i');
    mark.className = 'pg-mark';
    const seriesName = document.createElement('span');
    seriesName.textContent = 'QRAN PRİ · 2026 MÖVSÜMÜ';
    series.append(mark, seriesName);
    const h1 = document.createElement('h1');
    // an English name: no Azerbaijani dotted capital I
    h1.lang = 'en';
    const accent = document.createElement('span');
    accent.textContent = 'Grand Prix';
    h1.append('Pixel', accent);
    const venue = document.createElement('div');
    venue.className = 'pg-venue';
    venue.textContent = 'BAKI ŞƏHƏR HALQASI';
    const facts = document.createElement('div');
    facts.className = 'pg-facts';
    facts.textContent = `${(info.length / 1000).toFixed(3)} KM · ${String(info.corners)} DÖNGƏ · SAAT ƏQRƏBİNİN ƏKSİNƏ`;
    hero.append(series, h1, venue, facts);
    const press = document.createElement('div');
    press.className = 'pg-press';
    const hint = hintLine([[['ENTER', 'padA'], 'VƏ YA İSTƏNİLƏN DÜYMƏ']]);
    press.append(
      button(
        'BAŞLA',
        () => {
          this.onContinue();
        },
        'go',
        'chevronRight',
      ),
      hint,
    );
    const load = document.createElement('div');
    load.className = 'pg-load';
    this.loadText.textContent = 'yüklənir';
    load.append(this.bar, this.loadText);
    const credit = document.createElement('div');
    credit.className = 'pg-credit';
    credit.textContent = '© OpenStreetMap contributors · NASA SRTM';
    this.root = layer('pg-title', hero, trackOutline(info.points), press, load, credit);
    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) this.onContinue();
    });
    this.timer = window.setInterval(() => {
      this.poll();
    }, 150);
    this.poll();
  }

  key(code: string): boolean {
    // modifier keys alone, and the mute key, do not leave the title
    if (/^(Shift|Control|Alt|Meta)/.test(code) || code === 'KeyM' || code === 'Tab') return false;
    this.onContinue();
    return true;
  }

  /** Stop watching the load (the shell removes the element). */
  dispose(): void {
    window.clearInterval(this.timer);
  }

  private poll(): void {
    const data = document.documentElement.dataset;
    const loaded = data.ready === '1';
    const p = loaded ? 1 : Number(data.loadProgress ?? 0);
    this.bar.style.setProperty('--p', `${String(Math.round(p * 100))}%`);
    this.loadText.textContent = loaded ? '' : `yüklənir · ${String(Math.round(p * 100))}%`;
    this.root.classList.toggle('loaded', loaded);
    if (loaded) window.clearInterval(this.timer);
  }
}

/** The lap as a white line with the start/finish line in the event accent, scaled into a square. */
function trackOutline(points: readonly Pt[]): SVGSVGElement {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of points) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  const size = Math.max(x1 - x0, y1 - y0, 1);
  const pad = size * 0.06;
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('class', 'pg-map');
  svg.setAttribute(
    'viewBox',
    `${(x0 - pad).toFixed(0)} ${(y0 - pad).toFixed(0)} ${(x1 - x0 + 2 * pad).toFixed(0)} ${(y1 - y0 + 2 * pad).toFixed(0)}`,
  );
  const step = Math.max(1, Math.floor(points.length / 600));
  const d: string[] = [];
  for (let i = 0; i < points.length; i += step) {
    const p = points[i];
    if (p) d.push(`${i === 0 ? 'M' : 'L'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`);
  }
  d.push('Z');
  const stroke = (colour: string, width: number): SVGPathElement => {
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', d.join(''));
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', colour);
    path.setAttribute('stroke-width', (size * width).toFixed(1));
    path.setAttribute('stroke-linejoin', 'round');
    return path;
  };
  svg.append(stroke('rgba(255,255,255,0.12)', 0.03), stroke('#ffffff', 0.009));
  const start = points[0];
  if (start) {
    const dot = document.createElementNS(SVG, 'circle');
    dot.setAttribute('cx', start[0].toFixed(1));
    dot.setAttribute('cy', start[1].toFixed(1));
    dot.setAttribute('r', (size * 0.016).toFixed(1));
    dot.style.fill = 'var(--event-2, #c2187a)';
    svg.append(dot);
  }
  return svg;
}
