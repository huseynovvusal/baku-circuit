import { formatLapTime, type LapTimes } from '@/race/LapTimer';
import { formatSplit, hex, sectorColour, type SectorColour } from './format';
import { MessageQueue, type RadioLine } from './radio';
import { SECTORS, type RaceBoard } from './RaceBoard';

/** Seconds a finished lap and the fastest-lap banner stay up. */
const HOLD = 6;
/** Seconds each radio and race-control message stays up, and the longest one may wait for its turn. */
const MESSAGE_SECONDS = 4.5;
const MESSAGE_DELAY = 8;

/** Name tag of a car for the banner. */
export interface Tag {
  readonly code: string;
  /** short form for tight places: "T. QASIMLI" */
  readonly name: string;
  readonly first: string;
  /** surname in capitals */
  readonly last: string;
  readonly teamName: string;
  readonly team: number;
}

/**
 * The player's lap box in the bottom left (running time, sector chips in purple, green or yellow, last and
 * best lap) and the fastest-lap banner above it. Timed by simulation seconds, so a frozen screenshot shows
 * what was up at that moment.
 */
export class Popups {
  private readonly box = document.createElement('div');
  private readonly lapNo = document.createElement('span');
  private readonly running = document.createElement('span');
  private readonly chips: { el: HTMLDivElement; time: HTMLSpanElement }[] = [];
  private readonly foot = document.createElement('div');
  private readonly banner = document.createElement('div');
  private readonly bannerTag = document.createElement('span');
  private readonly bannerBar = document.createElement('span');
  private readonly bannerTime = document.createElement('span');
  /** splits of the lap on show and their colours */
  private splits: number[] = [];
  private colours: SectorColour[] = [];
  /** laps of the car shown when last drawn; -1: take the car's count as it is (a new car, a rewind) */
  private laps = 0;
  /** sim time until which the finished lap stays on show */
  private finishedUntil = 0;
  private finishedText = '';
  private bannerSerial = 0;
  private bannerUntil = 0;
  private shown = '';
  private shownFoot = '';
  /** team radio (engineer) and race-control messages, each in its own strip above the banner */
  private readonly radio = new MessageStrip('radio', 'RADİO');
  private readonly control = new MessageStrip('control', 'YARIŞ NƏZARƏTİ');

  constructor(
    parent: HTMLElement,
    /** the car the lap box follows: the player, or a replay's followed car (follow) */
    private playerId: number,
    private readonly tags: ReadonlyMap<number, Tag>,
  ) {
    this.box.className = 'lapbox';
    const head = document.createElement('div');
    head.className = 'lb-head';
    this.lapNo.className = 'lb-lap';
    this.running.className = 'lb-time';
    head.append(this.lapNo, this.running);
    const row = document.createElement('div');
    row.className = 'lb-sectors';
    for (let i = 0; i < SECTORS; i++) {
      const el = document.createElement('div');
      el.className = 'chip';
      const label = document.createElement('span');
      label.className = 'sn';
      label.textContent = `S${String(i + 1)}`;
      const time = document.createElement('span');
      time.className = 'st';
      el.append(label, time);
      row.append(el);
      this.chips.push({ el, time });
    }
    this.foot.className = 'lb-foot';
    this.box.append(head, row, this.foot);
    this.banner.className = 'banner';
    const title = document.createElement('span');
    title.className = 'bn-title';
    title.textContent = 'ƏN SÜRƏTLİ DÖVRƏ';
    this.bannerBar.className = 'bar';
    this.bannerTag.className = 'bn-code';
    this.bannerTime.className = 'bn-time';
    const watch = document.createElement('i');
    watch.className = 'watch';
    this.banner.append(watch, title, this.bannerBar, this.bannerTag, this.bannerTime);
    const column = document.createElement('div');
    column.className = 'left-col';
    column.append(this.control.el, this.radio.el, this.banner, this.box);
    parent.append(column);
  }

  /** The lap box follows another car from the next frame on (its running lap, no finished-lap hold). */
  follow(id: number): void {
    this.playerId = id;
    this.clearLap();
  }

  /** After a replay's rewind: the lap box starts over and the fastest-lap banner is not shown again. */
  rewound(board: RaceBoard): void {
    this.clearLap();
    this.bannerSerial = board.fastestSerial;
    this.bannerUntil = 0;
    this.banner.classList.remove('on');
  }

  private clearLap(): void {
    this.laps = -1;
    this.splits = [];
    this.colours = [];
    this.finishedUntil = 0;
    this.shown = '';
  }

  /** Queue lines to show, said at simulation time `time`. */
  say(lines: readonly RadioLine[], time: number): void {
    for (const line of lines)
      (line.from === 'engineer' ? this.radio : this.control).push(line, time);
  }

  update(t: LapTimes, board: RaceBoard, time: number): void {
    this.radio.update(time);
    this.control.update(time);
    this.followSectors(t, board, time);
    this.showBanner(board, time);
    const finished = time < this.finishedUntil;
    const lapNo = `DÖVRƏ ${String(finished ? t.laps : t.laps + 1)}`;
    const running = finished
      ? this.finishedText
      : t.current === null
        ? 'START' // before the first crossing of the line: short, so the lap number keeps its room
        : formatLapTime(t.current).slice(0, -2);
    const deleted = finished && t.lastDeleted;
    const key = `${lapNo}|${running}|${String(finished)}|${String(deleted)}|${this.colours.join()}`;
    if (key !== this.shown) {
      this.shown = key;
      this.lapNo.textContent = lapNo;
      this.running.textContent = running;
      this.running.className = deleted
        ? 'lb-time deleted'
        : finished
          ? `lb-time ${this.colours[SECTORS] ?? ''}`
          : t.current === null
            ? 'lb-time out'
            : 'lb-time';
      this.chips.forEach((c, i) => {
        const split = this.splits[i];
        c.time.textContent = split === undefined ? '' : formatSplit(split);
        c.el.className = `chip ${this.colours[i] ?? ''}`;
      });
    }
    const foot = `SON ${formatLapTime(t.last)}   ƏN YAXŞI ${formatLapTime(t.best)}`;
    if (foot !== this.shownFoot) this.foot.textContent = this.shownFoot = foot;
  }

  /** Colour each sector as it is completed; on a finished lap keep all three and the lap time up a while. */
  private followSectors(t: LapTimes, board: RaceBoard, time: number): void {
    if (this.laps < 0) this.laps = t.laps;
    if (t.laps > this.laps) {
      this.laps = t.laps;
      const last = t.last ?? 0;
      // every sector of the finished lap from the timer, also those no frame was drawn for (a frozen picture
      // runs the whole race before its one frame)
      if (t.lastSectors.length === SECTORS)
        t.lastSectors.forEach((split, i) => {
          this.colour(i, split, t, board);
        });
      else {
        const done = this.splits.reduce((a, b) => a + b, 0);
        if (this.splits.length === SECTORS - 1) this.colour(SECTORS - 1, last - done, t, board);
      }
      const fieldLap = board.fieldBestLap(this.playerId);
      const lapColour = sectorColour(
        last,
        t.best,
        fieldLap === null ? last : Math.min(fieldLap, t.best ?? last),
      );
      this.colours[SECTORS] = lapColour;
      this.finishedText = formatLapTime(last);
      this.finishedUntil = time + HOLD;
      return;
    }
    if (time < this.finishedUntil) return;
    if (this.colours.length > t.sectors.length) {
      // a new lap: clear the chips
      this.splits = [];
      this.colours = [];
    }
    for (let i = this.splits.length; i < t.sectors.length; i++) {
      const split = t.sectors[i];
      if (split !== undefined) this.colour(i, split, t, board);
    }
  }

  private colour(i: number, split: number, t: LapTimes, board: RaceBoard): void {
    const own = t.bestSectors[i] ?? null;
    const others = board.fieldBestSector(i, this.playerId);
    const field = others === null ? own : own === null ? others : Math.min(others, own);
    this.splits[i] = split;
    this.colours[i] = sectorColour(split, own, field);
  }

  private showBanner(board: RaceBoard, time: number): void {
    if (board.fastestSerial !== this.bannerSerial && board.fastestId !== null) {
      this.bannerSerial = board.fastestSerial;
      const tag = this.tags.get(board.fastestId);
      const last = document.createElement('b');
      last.textContent = tag?.last ?? '';
      this.bannerTag.replaceChildren(tag ? `${tag.first.charAt(0)}. ` : '', last);
      this.bannerBar.style.background = hex(tag?.team ?? 0x888888);
      this.bannerTime.textContent = formatLapTime(board.fastestLap);
      this.bannerUntil = time + HOLD;
      this.banner.classList.add('on');
    } else if (this.bannerUntil !== 0 && time > this.bannerUntil) {
      this.bannerUntil = 0;
      this.banner.classList.remove('on');
    }
  }
}

/** One message strip: a coloured label and the text, shown while its queue has something on. */
export class MessageStrip {
  readonly el = document.createElement('div');
  private readonly text = document.createElement('span');
  private readonly queue = new MessageQueue<RadioLine>(MESSAGE_SECONDS, MESSAGE_DELAY);
  private shown: RadioLine | null = null;

  constructor(kind: string, label: string) {
    this.el.className = `msg ${kind}`;
    const tag = document.createElement('b');
    tag.textContent = label;
    this.text.className = 'msg-text';
    this.el.append(tag, this.text);
  }

  push(line: RadioLine, time: number): void {
    this.queue.push(line, time);
  }

  update(time: number): void {
    const line = this.queue.at(time);
    if (line === this.shown) return;
    this.shown = line;
    if (line) this.text.textContent = line.text;
    this.el.classList.toggle('on', line !== null);
  }
}
