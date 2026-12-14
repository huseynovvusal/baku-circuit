import type { CarMode, SessionStanding } from '@/race/SessionControl';
import { formatSplit, hex } from './format';

/** What the tower shows of a car that never changes. */
export interface SessionTowerEntry {
  readonly id: number;
  readonly code: string;
  readonly team: number;
}

/** What one row shows, worked out without the DOM. */
export interface SessionRowText {
  /** best lap for the leader, the gap for the others, '' without a time */
  readonly time: string;
  /** PİT, ÇIX (out-lap), GİR (in-lap) or '' on a flying lap */
  readonly status: string;
}

const STATUS: Record<CarMode, string> = { garage: 'PİT', out: 'ÇIX', in: 'GİR', push: '' };

/** The text of a qualifying tower row: P1 shows the lap time, the rest the gap to it. */
export function sessionRowText(s: SessionStanding): SessionRowText {
  const time =
    s.best === null
      ? ''
      : s.position === 1 || s.eliminated || s.gap === null
        ? formatSplit(s.best)
        : `+${formatSplit(Math.max(0, s.gap))}`;
  return { time, status: s.eliminated ? '' : STATUS[s.mode] };
}

/** "9:41" from seconds, rounded up (the clock shows 0:00 only when time is up). */
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds - 1e-9));
  return `${String(Math.floor(s / 60))}:${String(s % 60).padStart(2, '0')}`;
}

interface Row {
  readonly el: HTMLDivElement;
  readonly pos: HTMLSpanElement;
  readonly time: HTMLSpanElement;
  readonly status: HTMLSpanElement;
  slot: number;
  text: string;
  statusText: string;
  state: string;
  position: number;
}

/**
 * The timing tower of practice and qualifying, in the same look as the race tower: head with the session and
 * its clock, then one row per car ordered by best lap. The drop zone (cars that would be knocked out now) has
 * red places; cars already knocked out are greyed at the bottom.
 */
export class SessionTower {
  readonly root = document.createElement('div');
  private readonly name = document.createElement('span');
  private readonly clock = document.createElement('b');
  private readonly mode = document.createElement('div');
  private readonly body = document.createElement('div');
  private readonly rows = new Map<number, Row>();
  private shown = { name: '', clock: '', mode: '', rows: -1 };
  private updates = 0;

  constructor(
    parent: HTMLElement,
    entries: readonly SessionTowerEntry[],
    private readonly playerId: number,
    /** the head: 'KVALİFİKASİYA', 'SPRİNT KVAL.', 'MƏŞQ' */
    heading = 'QRAN PRİ',
  ) {
    this.root.className = 'tower ss-tower';
    const brand = document.createElement('div');
    brand.className = 'tw-brand';
    const mark = document.createElement('i');
    mark.className = 'mark';
    const title = document.createElement('span');
    title.textContent = heading;
    brand.append(mark, title);
    const head = document.createElement('div');
    head.className = 'tw-lap';
    head.append(this.name, this.clock);
    this.mode.className = 'tw-mode';
    this.body.className = 'tw-rows';
    for (const e of entries) {
      const el = document.createElement('div');
      el.className = e.id === playerId ? 'row me' : 'row';
      const pos = document.createElement('span');
      pos.className = 'pos';
      const stripe = document.createElement('i');
      stripe.className = 'stripe';
      stripe.style.background = hex(e.team);
      const code = document.createElement('span');
      code.className = 'code';
      code.textContent = e.code;
      const time = document.createElement('span');
      time.className = 'gap';
      const status = document.createElement('span');
      status.className = 'ss-status';
      el.append(pos, stripe, code, time, status);
      this.body.append(el);
      this.rows.set(e.id, {
        el,
        pos,
        time,
        status,
        slot: -1,
        text: '\u0000',
        statusText: '\u0000',
        state: '\u0000',
        position: 0,
      });
    }
    this.root.append(brand, head, this.mode, this.body);
    parent.append(this.root);
  }

  /** `name`: 'Q1'; `clock`: '9:41'; `mode`: the line under the head. */
  update(standings: readonly SessionStanding[], name: string, clock: string, mode: string): void {
    if (++this.updates === 2) this.root.classList.add('live');
    const s = this.shown;
    if (name !== s.name) this.name.textContent = s.name = name;
    if (clock !== s.clock) this.clock.textContent = s.clock = clock;
    if (mode !== s.mode) this.mode.textContent = s.mode = mode;
    if (standings.length !== s.rows)
      this.body.style.setProperty('--rows', String((s.rows = standings.length)));
    let firstDrop = true;
    standings.forEach((st, slot) => {
      const r = this.rows.get(st.carId);
      if (!r) return;
      if (r.position !== st.position) r.pos.textContent = String((r.position = st.position));
      if (r.slot !== slot) r.el.style.setProperty('--slot', String((r.slot = slot)));
      const text = sessionRowText(st);
      if (text.time !== r.text) r.time.textContent = r.text = text.time;
      if (text.status !== r.statusText) r.status.textContent = r.statusText = text.status;
      const state = [
        st.carId === this.playerId ? 'me' : '',
        st.position === 1 && st.best !== null ? 'p1' : '',
        st.dropZone ? 'drop' : '',
        st.dropZone && firstDrop ? 'drop-first' : '',
        st.eliminated ? 'elim' : '',
        st.flying ? 'flying' : '',
      ]
        .filter((c) => c !== '')
        .join(' ');
      if (st.dropZone) firstDrop = false;
      if (state !== r.state) {
        r.state = state;
        r.el.className = `row ${state}`;
      }
    });
  }
}
