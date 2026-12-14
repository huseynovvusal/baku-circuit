import type { SectorColour } from './format';
import { SECTORS } from './RaceBoard';

export type FlagState = 'formation' | 'start' | 'green' | 'yellow' | 'chequered';

const FLAG_TEXT: Record<FlagState, string> = {
  formation: 'FORMASİYA DÖVRƏSİ',
  start: 'START',
  green: 'YAŞIL BAYRAQ',
  yellow: 'SARI BAYRAQ',
  chequered: 'DAMALI BAYRAQ',
};

/**
 * The small session box in the top right: place name, lap, the flag shown to the drivers and the player's
 * latest sector times as three bars (purple session best, green personal best, yellow otherwise).
 */
export class SessionInfo {
  readonly root = document.createElement('div');
  private readonly lap = document.createElement('span');
  private readonly flag = document.createElement('div');
  private readonly secs: HTMLElement[] = [];
  private shownLap = '';
  private shownFlag: FlagState | null = null;
  private shownSecs = '';

  constructor(parent: HTMLElement, place: string) {
    this.root.className = 'session';
    const top = document.createElement('div');
    top.className = 'sess-top';
    const name = document.createElement('span');
    name.className = 'track';
    name.textContent = place;
    this.lap.className = 'sess-lap';
    top.append(name, this.lap);
    this.flag.className = 'flag';
    const row = document.createElement('div');
    row.className = 'sess-secs';
    for (let i = 0; i < SECTORS; i++) {
      const el = document.createElement('span');
      el.textContent = `S${String(i + 1)}`;
      row.append(el);
      this.secs.push(el);
    }
    this.root.append(top, this.flag, row);
    parent.append(this.root);
  }

  update(
    lap: number,
    total: number,
    flag: FlagState,
    sectors: readonly (SectorColour | null)[] = [],
  ): void {
    const text = `DÖVRƏ ${String(Math.min(lap, total))}/${String(total)}`;
    if (text !== this.shownLap) this.lap.textContent = this.shownLap = text;
    const secs = sectors.join();
    if (secs !== this.shownSecs) {
      this.shownSecs = secs;
      this.secs.forEach((el, i) => (el.className = sectors[i] ?? ''));
    }
    if (flag === this.shownFlag) return;
    this.shownFlag = flag;
    this.flag.className = `flag ${flag}`;
    this.flag.textContent = FLAG_TEXT[flag];
  }
}
