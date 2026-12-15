import type { SessionRules } from '@/game/SessionRules';
import { formatLapTime } from '@/race/LapTimer';
import type { SessionControl, SessionEvent, SessionStanding } from '@/race/SessionControl';
import { formatSplit, hex } from './format';
import { formatClock, SessionTower, type SessionTowerEntry } from './SessionTower';
import { sessionTitles, type SessionTitles } from './titles';
import { MessageStrip } from './Popups';
import type { RadioLine } from './radio';
import { sessionModeLines, sessionRadioLines, type SessionRadioContext } from './sessionRadio';
import type { CarMode } from '@/race/SessionControl';
import { icon, type IconName } from './icons';
import './session.css';

/** Name tag of a car on the session graphics. */
export interface SessionTag {
  readonly code: string;
  readonly first: string;
  /** surname in capitals */
  readonly last: string;
  readonly teamName: string;
  readonly team: number;
}

/** What the end-of-session panel offers. */
export interface SessionActions {
  /** start the race from this grid (seats, pole first) */
  readonly race: (grid: readonly number[]) => void;
  readonly qualifying: () => void;
  readonly menu: () => void;
  /** part of a weekend: the panel leads on to the next session only */
  readonly weekend?: boolean;
}

/** Seconds a notice stays up. */
const NOTICE_HOLD = 4;
/** The tower is refreshed this often, seconds of wall time. */
const TOWER_EVERY = 0.1;
/** Lines of one strip kept from one frame's batch (a time skip says a lot at once): the latest ones. */
const RADIO_BATCH = 1;

/**
 * The graphics of practice and qualifying, over the race HUD (whose race tower and lap box it hides): the
 * session tower, the session box with the flag, lap notices, the time-skip control and the results panel
 * with the way on to the race. Reads the session and its events; its only effect on the session is the time
 * skip, which goes through SessionRules.
 */
export class SessionHud {
  private readonly tower: SessionTower;
  private readonly box = document.createElement('div');
  private readonly boxName = document.createElement('span');
  private readonly flag = document.createElement('div');
  private readonly notice = document.createElement('div');
  private readonly skip = document.createElement('div');
  private readonly skipButton = document.createElement('button');
  private readonly skipBar = document.createElement('i');
  private readonly skipText = document.createElement('span');
  private readonly panel = document.createElement('div');
  private noticeUntil = 0;
  private towerAt = -Infinity;
  private flagShown = '';
  private skipShown = '';
  private panelFor = '';
  private wall = 0;
  private readonly titles: SessionTitles;
  /** team radio and race control, bottom left as in the race (whose strips the session hides) */
  private readonly radio = new MessageStrip('radio', 'RADİO');
  private readonly control = new MessageStrip('control', 'YARIŞ NƏZARƏTİ');
  private readonly radioContext: SessionRadioContext;
  private playerMode: CarMode | null = null;

  constructor(
    root: HTMLElement,
    private readonly rules: SessionRules,
    private readonly tags: ReadonlyMap<number, SessionTag>,
    private readonly playerId: number,
    private readonly actions: SessionActions,
  ) {
    root.classList.add('ss-timed');
    const entries: SessionTowerEntry[] = [...tags].map(([id, t]) => ({
      id,
      code: t.code,
      team: t.team,
    }));
    this.titles = sessionTitles(rules.kind, rules.session?.segments.map((g) => g.name) ?? []);
    this.tower = new SessionTower(root, entries, playerId, this.titles.tower);
    // session box at the top of the right column, where the race's lap box was
    this.box.className = 'session ss-session';
    const top = document.createElement('div');
    top.className = 'sess-top';
    const place = document.createElement('span');
    place.className = 'track';
    place.textContent = 'BAKI';
    this.boxName.className = 'sess-lap';
    this.boxName.textContent = this.titles.box;
    top.append(place, this.boxName);
    this.flag.className = 'flag green';
    this.box.append(top, this.flag);
    const right = root.querySelector('.right-col');
    if (right) right.prepend(this.box);
    else root.append(this.box);
    this.notice.className = 'ss-notice';
    this.skip.className = 'ss-skip';
    this.skipButton.type = 'button';
    this.skipButton.addEventListener('click', () => {
      if (this.rules.skipping) this.rules.stopSkip();
      else this.rules.startSkip('segment');
      this.skipButton.blur();
    });
    const bar = document.createElement('span');
    bar.className = 'ss-bar';
    bar.append(this.skipBar);
    this.skip.append(this.skipButton, bar, this.skipText);
    this.panel.className = 'result ss-result';
    const left = document.createElement('div');
    left.className = 'left-col ss-left';
    left.append(this.control.el, this.radio.el);
    root.append(this.notice, this.skip, this.panel, left);
    this.radioContext = {
      playerId,
      code: (id) => tags.get(id)?.code ?? '???',
      segmentName: (i) => rules.session?.segments[i]?.name ?? '',
      position: () => rules.session?.standings().find((r) => r.carId === playerId)?.position ?? 0,
      qualifying: rules.kind === 'qualifying',
    };
  }

  /** Once a frame, after the game has drawn. */
  update(): void {
    const s = this.rules.session;
    if (!s) return;
    const now = performance.now() / 1000;
    this.wall = now;
    const lines: RadioLine[] = [];
    for (const e of this.rules.drain()) {
      this.onEvent(e, s);
      lines.push(...sessionRadioLines(e, this.radioContext));
    }
    const mode = s.modeOf(this.playerId);
    lines.push(...sessionModeLines(this.playerMode, mode));
    this.playerMode = mode;
    this.sayLines(lines, now);
    this.radio.update(now);
    this.control.update(now);
    if (this.noticeUntil !== 0 && now > this.noticeUntil) {
      this.noticeUntil = 0;
      this.notice.classList.remove('on');
    }
    if (now - this.towerAt >= TOWER_EVERY || this.rules.skipping) {
      this.towerAt = now;
      this.tower.update(
        s.standings(),
        s.segmentSpec?.name ?? '',
        formatClock(s.remaining),
        modeLine(s),
      );
    }
    const flag = s.phase === 'running' ? 'green' : s.phase === 'break' ? 'break' : 'chequered';
    if (flag !== this.flagShown) {
      this.flagShown = flag;
      this.flag.className = `flag ${flag === 'break' ? 'start' : flag}`;
      this.flag.textContent =
        flag === 'green' ? 'YAŞIL BAYRAQ' : flag === 'break' ? 'FASİLƏ' : 'DAMALI BAYRAQ';
    }
    this.updateSkip(s);
  }

  private updateSkip(s: SessionControl): void {
    const over = s.phase === 'over';
    const skipping = this.rules.skipping;
    const key = over ? 'over' : skipping ? 'run' : s.phase === 'break' ? 'break' : 'idle';
    if (key !== this.skipShown) {
      this.skipShown = key;
      this.skip.className = `ss-skip ${key}`;
      const label = skipping
        ? 'DAYAN'
        : s.phase === 'break'
          ? (s.segments[s.segment + 1]?.name ?? '')
          : 'SONA ÇƏK';
      setLabel(this.skipButton, label, skipping ? 'pause' : 'fastForward');
    }
    if (skipping) {
      const p = this.rules.skipProgress;
      this.skipBar.style.width = `${(p * 100).toFixed(1)}%`;
      this.skipText.textContent = `VAXT SÜRÜŞDÜRÜLÜR · ${formatClock(s.remaining)}`;
    } else this.skipText.textContent = '';
  }

  private onEvent(e: SessionEvent, s: SessionControl): void {
    const spec = s.segmentSpec;
    switch (e.type) {
      case 'segmentStart':
        this.notify(`${spec?.name ?? ''} · YAŞIL İŞIQ`, 'green');
        this.hidePanel();
        break;
      case 'chequered':
        this.notify(`${spec?.name ?? ''} · DAMALI BAYRAQ`, 'chequered');
        break;
      case 'segmentEnd':
        if (e.eliminated.length > 0) this.showCut(spec?.name ?? '', e.eliminated, s);
        break;
      case 'over':
        this.showFinal(s);
        break;
      case 'lapDeleted':
        if (e.carId === this.playerId) this.notify('TREK LİMİTİ · DÖVRƏ SİLİNDİ', 'deleted');
        break;
      case 'lap':
        this.onLap(e, s);
        break;
      default:
        break;
    }
  }

  private onLap(e: Extract<SessionEvent, { type: 'lap' }>, s: SessionControl): void {
    const code = this.tags.get(e.carId)?.code ?? '';
    if (e.carId === this.playerId) {
      if (!e.valid) {
        this.notify(`${formatLapTime(e.time)} · SİLİNDİ`, 'deleted');
        return;
      }
      const pos = s.standings().find((r) => r.carId === e.carId)?.position ?? 0;
      const kind = e.sessionBest ? 'purple' : e.personalBest ? 'pb' : 'plain';
      this.notify(`${formatLapTime(e.time)} · P${String(pos)}`, kind);
    } else if (e.sessionBest && e.valid) {
      this.notify(`${code} · ƏN YAXŞI VAXT · ${formatLapTime(e.time)}`, 'purple');
    }
  }

  /** Radio lines said this frame; of a long batch only the latest of each strip. */
  private sayLines(lines: readonly RadioLine[], now: number): void {
    for (const from of ['control', 'engineer'] as const) {
      const strip = from === 'engineer' ? this.radio : this.control;
      for (const line of lines.filter((l) => l.from === from).slice(-RADIO_BATCH))
        strip.push(line, now);
    }
  }

  private notify(text: string, kind: string): void {
    this.notice.textContent = text;
    this.notice.className = `ss-notice on ${kind}`;
    this.noticeUntil = this.wall + NOTICE_HOLD;
  }

  /** The cars knocked out, during the break. */
  private showCut(name: string, out: readonly number[], s: SessionControl): void {
    const rows = s.standings().filter((r) => out.includes(r.carId));
    this.panelFor = `cut${name}`;
    this.fillPanel(`${name} · ÇIXANLAR`, 'NÖVBƏTİ HİSSƏYƏ KEÇMƏDİLƏR', rows, []);
  }

  private showFinal(s: SessionControl): void {
    if (this.panelFor === 'final') return;
    this.panelFor = 'final';
    const rows = s.standings();
    const grid = s.results ?? rows.map((r) => r.carId);
    const quali = this.rules.kind === 'qualifying';
    const buttons: [string, () => void][] = this.actions.weekend
      ? [
          [
            `NÖVBƏTİ SESSİYA · ${this.titles.next}`,
            quali ? () => this.actions.race(grid) : () => this.actions.qualifying(),
          ],
          ['MENYU', () => this.actions.menu()],
        ]
      : quali
        ? [
            [
              this.titles.next === 'SPRİNT' ? 'SPRİNTƏ BAŞLA' : 'YARIŞA BAŞLA',
              () => this.actions.race(grid),
            ],
            ['MENYU', () => this.actions.menu()],
          ]
        : [
            ['KVALİFİKASİYA', () => this.actions.qualifying()],
            ['YARIŞ', () => this.actions.race(grid)],
            ['MENYU', () => this.actions.menu()],
          ];
    this.fillPanel(this.titles.result, this.titles.sub, rows, buttons);
  }

  private fillPanel(
    title: string,
    sub: string,
    rows: readonly SessionStanding[],
    buttons: readonly (readonly [string, () => void])[],
  ): void {
    const head = document.createElement('div');
    head.className = 'res-head';
    head.append(span(title), span(sub, 'res-sub'));
    const table = document.createElement('div');
    table.className = 'res-rows';
    const labels = document.createElement('div');
    labels.className = 'res-row res-labels ss-row';
    for (const l of ['', '', 'SÜRÜCÜ', 'KOMANDA', 'DÖV', 'ƏN YAXŞI', 'FƏRQ'])
      labels.append(span(l));
    table.append(labels);
    const leader = rows[0]?.best ?? null;
    for (const r of rows) {
      const tag = this.tags.get(r.carId);
      const row = document.createElement('div');
      row.className = `res-row ss-row${r.eliminated ? ' out' : ''}${r.carId === this.playerId ? ' me' : ''}`;
      const bar = span('', 'bar');
      bar.style.background = hex(tag?.team ?? 0x888888);
      const name = span('', 'name');
      if (tag) {
        const last = document.createElement('b');
        last.textContent = tag.last;
        name.append(`${tag.first} `, last);
      }
      const gap =
        r.best !== null && leader !== null && r.position > 1 && !r.eliminated
          ? `+${formatSplit(r.best - leader)}`
          : '';
      row.append(
        span(String(r.position), 'pos'),
        bar,
        name,
        span(tag?.teamName ?? '', 'team'),
        span(String(r.laps), 'laps'),
        span(r.best === null ? '—' : formatLapTime(r.best), 'time'),
        span(gap, 'pen'),
      );
      table.append(row);
    }
    const children: HTMLElement[] = [head, table];
    if (buttons.length > 0) {
      const foot = document.createElement('div');
      foot.className = 'ss-actions';
      for (const [text, act] of buttons) {
        const b = document.createElement('button');
        b.type = 'button';
        // the way on gets a chevron, MENYU none
        setLabel(b, text, text === 'MENYU' ? null : 'chevronRight');
        b.addEventListener('click', act);
        foot.append(b);
      }
      children.push(foot);
    }
    this.panel.replaceChildren(...children);
    this.panel.classList.toggle('ss-cut', this.panelFor.startsWith('cut'));
    this.panel.classList.add('on');
  }

  private hidePanel(): void {
    this.panelFor = '';
    this.panel.classList.remove('on');
  }
}

/** The line under the tower head. */
function modeLine(s: SessionControl): string {
  if (s.phase === 'break') return 'FASİLƏ';
  if (s.phase === 'over') return 'NƏTİCƏ';
  if (s.phase === 'chequered') return 'DAMALI BAYRAQ';
  return 'ƏN YAXŞI DÖVRƏ';
}

function span(text: string, className = ''): HTMLSpanElement {
  const el = document.createElement('span');
  if (className) el.className = className;
  el.textContent = text;
  return el;
}

/** A button's words with an icon after them (icons.ts); null: words only. */
function setLabel(b: HTMLButtonElement, text: string, name: IconName | null): void {
  const words = document.createElement('span');
  words.textContent = text;
  b.replaceChildren(words, ...(name ? [icon(name)] : []));
}
