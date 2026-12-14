import { START_LIGHTS } from '@/race/StartLights';

/** Seconds the dark lights stay up after they go out. */
const AFTER_OUT = 1;

/** What the start gantry shows. */
export interface GantryState {
  /** red lights on, 0..5 */
  readonly red: number;
  /** the green lights of the formation lap */
  readonly green: boolean;
}

/**
 * The broadcast start lights at the top centre: five columns of two lamps, red for the start, green for the
 * formation lap, and a banner under them while the formation lap runs.
 */
export class StartGraphic {
  private readonly root = document.createElement('div');
  private readonly lamps = document.createElement('div');
  private readonly banner = document.createElement('div');
  private readonly columns: HTMLDivElement[] = [];
  private shown = '';

  constructor(parent: HTMLElement) {
    this.root.className = 'start-graphic';
    this.lamps.className = 'start-lights';
    for (let i = 0; i < START_LIGHTS; i++) {
      const col = document.createElement('div');
      col.className = 'col';
      col.append(document.createElement('span'), document.createElement('span'));
      this.lamps.append(col);
      this.columns.push(col);
    }
    this.banner.className = 'formation-banner';
    this.banner.textContent = 'FORMASİYA DÖVRƏSİ';
    this.root.append(this.lamps, this.banner);
    parent.append(this.root);
  }

  /**
   * @param lamps the gantry, or null when there is no start sequence
   * @param sinceOut seconds since the lights went out, null before
   * @param forming the formation lap runs: show the banner
   */
  update(lamps: GantryState | null, sinceOut: number | null, forming = false): void {
    const hidden = lamps === null || (sinceOut !== null && sinceOut > AFTER_OUT);
    // lamps up while red or green lights are on, and while the grid waits for the first red light
    const on = !hidden && (lamps.green || !forming);
    const state = `${String(on)}|${String(lamps?.red ?? 0)}|${String(lamps?.green ?? false)}|${String(forming)}`;
    if (state === this.shown) return;
    this.shown = state;
    this.lamps.classList.toggle('on', on);
    this.lamps.classList.toggle('green', on && (lamps?.green ?? false));
    const red = on ? (lamps?.red ?? 0) : 0;
    this.columns.forEach((c, i) => c.classList.toggle('lit', i < red || (lamps?.green ?? false)));
    this.banner.classList.toggle('on', forming && lamps !== null);
  }
}
