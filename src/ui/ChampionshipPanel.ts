import { LIVERIES } from '@/models/car/liveries';
import {
  driverStandings,
  nextEvent,
  roundsDone,
  teamStandings,
  type Season,
  type SeasonEvent,
} from '@/race/Championship';
import { driverFor } from '@/race/drivers';
import { lapsForShare, SPRINT_LAPS } from '@/race/raceDistance';
import { hex, teamColour } from './format';
import { icon } from './icons';
import { button, card, hintLine, layer, type ShellScreen } from './MenuList';
import './season.css';

export interface ChampionshipActions {
  /** run the next race of the season (its weekend) */
  readonly next: (event: SeasonEvent) => void;
  /** start a season afresh (the old one is dropped) */
  readonly restart: () => void;
  readonly back: () => void;
}

type Table = 'drivers' | 'teams';

/** Team of a seat (car id = livery index), as the standings name it. */
export function seatTeam(seat: number): string {
  return LIVERIES[seat % LIVERIES.length]?.team ?? '?';
}

/** Team colour of a team name on dark graphics. */
function teamHex(team: string): string {
  const l = LIVERIES.find((x) => x.team === team);
  return hex(l ? teamColour(l.body, l.trim) : 0x888888);
}

/**
 * The championship standings, broadcast style: the calendar with the rounds run, then the drivers' or the
 * teams' table (left and right switch), points in white boxes. Enter runs the next race of the season.
 */
export class ChampionshipPanel implements ShellScreen {
  readonly root: HTMLElement;
  private readonly body = document.createElement('div');
  private table: Table = 'drivers';
  private confirmRestart = false;
  private readonly restartButton: HTMLButtonElement;

  constructor(
    private readonly season: Season | null,
    private readonly actions: ChampionshipActions,
    /** the calendar line under the head: a demo season is marked as one */
    note = '',
  ) {
    const s = season;
    const next = s ? nextEvent(s) : null;
    const sub = s
      ? `${String(s.cars)} MAŞIN · GP ${String(lapsForShare(s.dist))} · SPRİNT ${String(SPRINT_LAPS)} DÖVRƏ`
      : 'MÖVSÜM YOXDUR';
    const hint = s
      ? hintLine([
          [['LEFT', 'RIGHT'], 'CƏDVƏL'],
          [['ENTER'], 'NÖVBƏTİ'],
          [['ESC'], 'BAĞLA'],
        ])
      : hintLine([
          [['ENTER'], 'BAŞLA'],
          [['ESC'], 'BAĞLA'],
        ]);
    this.restartButton = button(
      s ? 'YENİ MÖVSÜM' : 'BAĞLA',
      () => {
        if (!s) actions.back();
        else this.restart();
      },
      '',
      s ? 'restart' : 'close',
      true,
    );
    const foot: (string | HTMLElement)[] = [hint, this.restartButton];
    if (!s || next) {
      const label = !s
        ? 'MÖVSÜMÜ BAŞLA'
        : `R${String((next?.round ?? 0) + 1)} · ${next?.kind === 'sprint' ? 'SPRİNT' : 'QRAN PRİ'}`;
      foot.push(
        button(
          label,
          () => {
            this.go();
          },
          'go',
          'chevronRight',
        ),
      );
    }
    this.body.className = 'sn-body';
    const el = card('ÇEMPİONAT', note || sub, this.body, foot, true);
    el.classList.add('sn-card');
    this.root = layer('pg-shade', el);
    this.render();
  }

  key(code: string): boolean {
    if (code === 'ArrowLeft' || code === 'ArrowRight' || code === 'KeyA' || code === 'KeyD') {
      if (!this.season) return false;
      this.table = this.table === 'drivers' ? 'teams' : 'drivers';
      this.render();
      return true;
    }
    if (code === 'Enter' || code === 'NumpadEnter') {
      this.go();
      return true;
    }
    return false;
  }

  private go(): void {
    const s = this.season;
    if (!s) {
      this.actions.restart();
      return;
    }
    const next = nextEvent(s);
    if (next) this.actions.next(next);
  }

  /** "Yeni mövsüm" asks once more before the standings are dropped. */
  private restart(): void {
    if (!this.confirmRestart) {
      this.confirmRestart = true;
      this.restartButton.replaceChildren(icon('warning'), 'SİLİNSİN? TƏSDİQ');
      this.restartButton.classList.add('warn');
      return;
    }
    this.actions.restart();
  }

  private render(): void {
    const s = this.season;
    if (!s) {
      const empty = document.createElement('div');
      empty.className = 'sn-empty';
      empty.textContent =
        'Altı raund, ikisi sprint həftəsonu. Hər yarışın xalları sürücülər və komandalar cədvəlinə yazılır.';
      this.body.replaceChildren(empty);
      return;
    }
    this.body.replaceChildren(this.calendar(s), this.tabs(), this.rows(s));
  }

  /** R1 to R6: run (white, ticked), next (accent edge), to come; S marks a sprint weekend. */
  private calendar(s: Season): HTMLElement {
    const strip = document.createElement('div');
    strip.className = 'sn-rounds';
    const next = nextEvent(s);
    const done = roundsDone(s);
    s.rounds.forEach((r, i) => {
      const chip = document.createElement('div');
      const gp = s.results.some((x) => x.round === i && x.kind === 'gp');
      chip.className = `sn-round${gp ? ' done' : ''}${next?.round === i ? ' next' : ''}`;
      const n = document.createElement('b');
      n.textContent = `R${String(i + 1)}`;
      const name = document.createElement('span');
      name.textContent = r.name;
      chip.append(n, name);
      if (gp) chip.append(icon('check', { className: 'sn-done' }));
      if (r.sprint) {
        const tag = document.createElement('i');
        tag.textContent = 'S';
        chip.append(tag);
      }
      strip.append(chip);
    });
    const count = document.createElement('div');
    count.className = 'sn-count';
    count.textContent = next ? `${String(done)} / ${String(s.rounds.length)}` : 'MÖVSÜM BİTDİ';
    strip.append(count);
    return strip;
  }

  private tabs(): HTMLElement {
    const row = document.createElement('div');
    row.className = 'sn-tabs';
    const tab = (label: string, t: Table): HTMLElement => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.className = this.table === t ? 'on' : '';
      b.addEventListener('click', () => {
        this.table = t;
        this.render();
      });
      return b;
    };
    row.append(tab('SÜRÜCÜLƏR', 'drivers'), tab('KOMANDALAR', 'teams'));
    return row;
  }

  private rows(s: Season): HTMLElement {
    const list = document.createElement('div');
    list.className = `sn-rows ${this.table}`;
    const head = document.createElement('div');
    head.className = 'sn-row sn-labels';
    const labels =
      this.table === 'drivers'
        ? ['', '', 'SÜRÜCÜ', 'KOMANDA', 'QƏLƏBƏ', 'PODİUM', 'XAL']
        : ['', '', 'KOMANDA', 'SÜRÜCÜLƏR', 'QƏLƏBƏ', '', 'XAL'];
    for (const l of labels) head.append(cell(l));
    list.append(head);
    if (this.table === 'drivers') {
      for (const d of driverStandings(s, seatTeam)) {
        const driver = driverFor(d.seat);
        const row = document.createElement('div');
        row.className = `sn-row${d.seat === 0 ? ' me' : ''}`;
        const name = cell('', 'name');
        const last = document.createElement('b');
        last.textContent = driver.last.toLocaleUpperCase('az');
        name.append(`${driver.first} `, last);
        const bar = cell('', 'bar');
        bar.style.background = teamHex(d.team);
        row.append(
          cell(String(d.position), 'pos'),
          bar,
          name,
          cell(d.team.toLocaleUpperCase('az'), 'team'),
          cell(d.wins > 0 ? String(d.wins) : '', 'num'),
          cell(d.podiums > 0 ? String(d.podiums) : '', 'num'),
          cell(String(d.points), 'pts'),
        );
        list.append(row);
      }
    } else
      for (const t of teamStandings(s, seatTeam)) {
        const row = document.createElement('div');
        row.className = `sn-row${t.seats.includes(0) ? ' me' : ''}`;
        const bar = cell('', 'bar');
        bar.style.background = teamHex(t.team);
        const name = cell('', 'name');
        const b = document.createElement('b');
        b.textContent = t.team.toLocaleUpperCase('az');
        name.append(b);
        row.append(
          cell(String(t.position), 'pos'),
          bar,
          name,
          cell(t.seats.map((seat) => driverFor(seat).code).join(' · '), 'team'),
          cell(t.wins > 0 ? String(t.wins) : '', 'num'),
          cell('', 'num'),
          cell(String(t.points), 'pts'),
        );
        list.append(row);
      }
    return list;
  }
}

function cell(text: string, className = ''): HTMLSpanElement {
  const el = document.createElement('span');
  if (className) el.className = className;
  el.textContent = text;
  return el;
}
