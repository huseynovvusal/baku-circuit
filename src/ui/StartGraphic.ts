import { START_LIGHTS } from '@/race/StartLights';

/** Seconds the dark lights stay up after they go out. */
const AFTER_OUT = 1;

/** The broadcast start lights at the top centre: five columns of two red lamps. */
export class StartGraphic {
  private readonly root = document.createElement('div');
  private readonly columns: HTMLDivElement[] = [];
  private shown = -2;

  constructor(parent: HTMLElement) {
    this.root.className = 'start-lights';
    for (let i = 0; i < START_LIGHTS; i++) {
      const col = document.createElement('div');
      col.className = 'col';
      col.append(document.createElement('span'), document.createElement('span'));
      this.root.append(col);
      this.columns.push(col);
    }
    parent.append(this.root);
  }

  /**
   * @param lit red lights on, or null when there is no start sequence
   * @param sinceOut seconds since the lights went out, null before
   */
  update(lit: number | null, sinceOut: number | null): void {
    // -1: hidden
    const state = lit === null || (sinceOut !== null && sinceOut > AFTER_OUT) ? -1 : lit;
    if (state === this.shown) return;
    this.shown = state;
    this.root.classList.toggle('on', state >= 0);
    this.columns.forEach((c, i) => c.classList.toggle('lit', i < state));
  }
}
