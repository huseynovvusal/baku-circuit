import type { SectorColour } from './format';
import './flags.css';
import { SECTORS } from './RaceBoard';

export type FlagState =
  | 'formation'
  | 'start'
  | 'green'
  | 'yellow'
  | 'double'
  | 'vsc'
  | 'vscEnding'
  | 'sc'
  | 'scIn'
  | 'red'
  | 'suspended'
  | 'chequered';

const FLAG_TEXT: Record<FlagState, string> = {
  formation: 'FORMASİYA DÖVRƏSİ',
  start: 'START',
  green: 'YAŞIL BAYRAQ',
  yellow: 'SARI BAYRAQ',
  double: 'İKİQAT SARI',
  vsc: 'VSC',
  vscEnding: 'VSC BİTİR',
  sc: 'SC TREKDƏ',
  scIn: 'SC PİTƏ GİRİR',
  red: 'QIRMIZI BAYRAQ',
  suspended: 'DAYANDIRILIB',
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
  private readonly flagText = document.createElement('span');
  /** the player's delta under the VSC or behind the safety car */
  private readonly detail = document.createElement('span');
  private shownDetail = '';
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
    this.detail.className = 'flag-detail';
    this.flag.append(this.flagText, this.detail);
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
    /** short text after the flag (the delta: "+0.4"); empty: none */
    detail = '',
  ): void {
    const text = `DÖVRƏ ${String(Math.min(lap, total))}/${String(total)}`;
    if (text !== this.shownLap) this.lap.textContent = this.shownLap = text;
    const secs = sectors.join();
    if (secs !== this.shownSecs) {
      this.shownSecs = secs;
      this.secs.forEach((el, i) => (el.className = sectors[i] ?? ''));
    }
    if (detail !== this.shownDetail) this.detail.textContent = this.shownDetail = detail;
    if (flag === this.shownFlag) return;
    this.shownFlag = flag;
    this.flag.className = `flag ${flag}`;
    this.flagText.textContent = FLAG_TEXT[flag];
  }
}
