import './flags.css';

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
 * The small box in the top right over the map: the place name, then the flag shown to the drivers while it
 * is anything but green, with the player's delta under the VSC or the safety car. The lap count lives in the
 * tower head and the sector times in the lap box, so neither is repeated here.
 */
export class SessionInfo {
  readonly root = document.createElement('div');
  private readonly flag = document.createElement('div');
  private shownFlag: FlagState | null = null;
  private readonly flagText = document.createElement('span');
  /** the player's delta under the VSC or behind the safety car */
  private readonly detail = document.createElement('span');
  private shownDetail = '';

  constructor(parent: HTMLElement, place: string) {
    this.root.className = 'session';
    const top = document.createElement('div');
    top.className = 'sess-top';
    const name = document.createElement('span');
    name.className = 'track';
    name.textContent = place;
    top.append(name);
    this.flag.className = 'flag';
    this.detail.className = 'flag-detail';
    this.flag.append(this.flagText, this.detail);
    this.root.append(top, this.flag);
    parent.append(this.root);
  }

  update(
    flag: FlagState,
    /** the delta under the VSC or the safety car ("+0.4"); empty: none */
    delta = '',
  ): void {
    const detail = delta === '' ? '' : `DELTA ${delta}`;
    if (detail !== this.shownDetail) this.detail.textContent = this.shownDetail = detail;
    if (flag === this.shownFlag) return;
    this.shownFlag = flag;
    this.flag.className = `flag ${flag}`;
    this.flagText.textContent = FLAG_TEXT[flag];
  }
}
