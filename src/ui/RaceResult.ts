import type { Gap, ResultRow } from '@/race/classification';
import { formatLapTime } from '@/race/LapTimer';
import type { RaceEvent } from '@/race/RaceControl';
import { hex } from './format';
import { penaltyLines, penaltyNotice, type PenaltyRecord } from './penalties';

/** Name tag of a car, as the HUD knows it. */
export interface ResultTag {
  readonly code: string;
  readonly name: string;
  readonly first?: string;
  /** surname in capitals */
  readonly last?: string;
  readonly teamName?: string;
  readonly team: number;
}

/** Seconds a race-control notice stays up. */
const NOTICE_HOLD = 5;

/** "+3.456", "+1 DÖVRƏ"; the winner's own time is shown instead. */
export function formatResultGap(gap: Gap): string {
  if (gap.kind === 'laps') return `+${String(gap.laps)} DÖVRƏ`;
  if (gap.kind === 'time') return `+${gap.seconds.toFixed(3)}`;
  return '';
}

/** The time column of one result row. */
export function resultTimeText(row: ResultRow): string {
  if (row.status === 'dnf') return 'DNF';
  if (!row.classified) return 'NC';
  if (row.gap.kind === 'winner') return formatLapTime(row.time);
  return formatResultGap(row.gap);
}

/**
 * Race-control graphics: a notice at the top centre (penalty, chequered flag) and, once the results are
 * final, the classification with points in the middle of the screen. Reads race events and results only.
 */
export class RaceResult {
  private readonly notice = document.createElement('div');
  private readonly panel = document.createElement('div');
  private noticeUntil = 0;
  private shown = false;
  /** every time penalty announced so far, for the lines under the results */
  private penalties: PenaltyRecord[] = [];

  constructor(
    parent: HTMLElement,
    private readonly tags: ReadonlyMap<number, ResultTag>,
    private readonly laps: number,
    /** 'YARIŞIN NƏTİCƏSİ' or 'SPRİNTİN NƏTİCƏSİ' */
    private readonly title = 'YARIŞIN NƏTİCƏSİ',
  ) {
    this.notice.className = 'rc-notice';
    this.panel.className = 'result';
    parent.append(this.notice, this.panel);
  }

  /** Feed what race control announced; `time` is simulation seconds. */
  observe(events: readonly RaceEvent[], time: number): void {
    for (const e of events) {
      if (e.type === 'penalty') {
        this.penalties.push({
          carId: e.carId,
          seconds: e.seconds,
          reason: e.reason,
          tick: e.tick,
        });
        this.show(penaltyNotice(this.code(e.carId), e.seconds, e.reason), 'penalty', time);
      } else if (e.type === 'chequered') {
        this.show(`FİNİŞ · QALİB ${this.code(e.carId)}`, 'chequered', time);
      } else if (e.type === 'retired') {
        this.show(`${this.code(e.carId)} · YARIŞDAN ÇIXDI`, 'penalty', time);
      }
    }
    if (this.noticeUntil !== 0 && time > this.noticeUntil) {
      this.noticeUntil = 0;
      this.notice.classList.remove('on');
    }
  }

  /** Put up the final classification (once). */
  showResults(rows: readonly ResultRow[]): void {
    if (this.shown) return;
    this.shown = true;
    const head = document.createElement('div');
    head.className = 'res-head';
    const title = document.createElement('span');
    title.textContent = this.title;
    const sub = document.createElement('span');
    sub.className = 'res-sub';
    sub.textContent = `BAKI · ${String(this.laps)} DÖVRƏ`;
    head.append(title, sub);
    const table = document.createElement('div');
    table.className = 'res-rows';
    const labels = ['', '', 'SÜRÜCÜ', 'KOMANDA', 'DÖV', 'VAXT', 'CƏRİMƏ', 'XAL'];
    const top = document.createElement('div');
    top.className = 'res-row res-labels';
    for (const l of labels) top.append(cell(l));
    table.append(top);
    for (const r of rows) {
      const tag = this.tags.get(r.carId);
      const row = document.createElement('div');
      row.className = r.classified ? 'res-row' : 'res-row out';
      const bar = cell('', 'bar');
      bar.style.background = hex(tag?.team ?? 0x888888);
      const name = cell('', 'name');
      if (tag?.first !== undefined && tag.last !== undefined) {
        const last = document.createElement('b');
        last.textContent = tag.last;
        name.append(`${tag.first} `, last);
      } else name.textContent = tag?.name ?? `#${String(r.carId)}`;
      row.append(
        cell(String(r.position), 'pos'),
        bar,
        name,
        cell(tag?.teamName ?? '', 'team'),
        cell(String(r.laps), 'laps'),
        cell(resultTimeText(r), 'time'),
        cell(r.penalty > 0 ? `+${String(r.penalty)} S` : '', 'pen'),
        cell(r.points > 0 ? `+${String(r.points)}` : '', 'pts'),
      );
      table.append(row);
    }
    const lines = penaltyLines(
      this.penalties,
      rows.map((r) => r.carId),
      (id) => this.code(id),
    );
    const pens = document.createElement('div');
    pens.className = 'res-pens';
    if (lines.length > 0) {
      const label = document.createElement('b');
      label.textContent = 'CƏRİMƏLƏR';
      pens.append(label, ...lines.map((l) => cell(l)));
    }
    this.panel.replaceChildren(head, table, ...(lines.length > 0 ? [pens] : []));
    this.panel.classList.add('on');
  }

  /**
   * A replay jumped back to `tick`: penalties announced later are forgotten, and the results come down if
   * the race is no longer classified there.
   */
  rewind(tick: number, classified: boolean): void {
    this.penalties = this.penalties.filter((p) => p.tick <= tick);
    this.noticeUntil = 0;
    this.notice.classList.remove('on');
    if (classified) return;
    this.shown = false;
    this.panel.classList.remove('on');
    this.panel.replaceChildren();
  }

  private show(text: string, kind: 'penalty' | 'chequered', time: number): void {
    this.notice.textContent = text;
    this.notice.className = `rc-notice on ${kind}`;
    this.noticeUntil = time + NOTICE_HOLD;
  }

  private code(carId: number): string {
    return this.tags.get(carId)?.code ?? `#${String(carId)}`;
  }
}

function cell(text: string, className = ''): HTMLSpanElement {
  const el = document.createElement('span');
  if (className) el.className = className;
  el.textContent = text;
  return el;
}
