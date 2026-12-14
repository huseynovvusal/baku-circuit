export type FlagState = 'start' | 'green' | 'yellow' | 'chequered';

const FLAG_TEXT: Record<FlagState, string> = {
  start: 'START',
  green: 'YAŞIL BAYRAQ',
  yellow: 'SARI BAYRAQ',
  chequered: 'DAMALI BAYRAQ',
};

/** The small session box in the top right: place name, lap and the flag shown to the drivers. */
export class SessionInfo {
  readonly root = document.createElement('div');
  private readonly lap = document.createElement('span');
  private readonly flag = document.createElement('div');
  private shownLap = '';
  private shownFlag: FlagState | null = null;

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
    this.root.append(top, this.flag);
    parent.append(this.root);
  }

  update(lap: number, total: number, flag: FlagState): void {
    const text = `DÖVRƏ ${String(Math.min(lap, total))}/${String(total)}`;
    if (text !== this.shownLap) this.lap.textContent = this.shownLap = text;
    if (flag === this.shownFlag) return;
    this.shownFlag = flag;
    this.flag.className = `flag ${flag}`;
    this.flag.textContent = FLAG_TEXT[flag];
  }
}
