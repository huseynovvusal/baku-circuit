import { formatLapTime } from '@/race/LapTimer';
import type { TrackState } from '@/race/Neutralisation';
import { LIMIT_WARNINGS, type PenaltyReason, type RaceEvent } from '@/race/RaceControl';

/** Who speaks: the player's race engineer on the team radio, or race control on the official messages. */
export type RadioSource = 'engineer' | 'control';

export interface RadioLine {
  readonly from: RadioSource;
  readonly text: string;
}

/** What the lines need to know about the race besides the event. */
export interface RadioContext {
  readonly playerId: number;
  /** three-letter code of a car's driver */
  readonly code: (carId: number) => string;
}

/**
 * Short radio and race-control lines for what race control announced. Rule-based, no randomness: the same
 * race gives the same lines, so a replay matches. Pure, no DOM. Engineer lines only for the player's car;
 * race-control messages (capitals, like the official ones) for every car. Penalties and retirements have
 * their own race-control notice (RaceResult, top centre), so they get only the engineer's line here.
 */
export function radioLines(e: RaceEvent, ctx: RadioContext): RadioLine[] {
  const mine = 'carId' in e && e.carId === ctx.playerId;
  const code = 'carId' in e && e.carId !== null ? ctx.code(e.carId) : '';
  const engineer = (text: string): RadioLine => ({ from: 'engineer', text });
  const control = (text: string): RadioLine => ({ from: 'control', text });
  switch (e.type) {
    case 'formation':
      return [
        control('YAŞIL İŞIQLAR · FORMASİYA DÖVRƏSİ'),
        engineer('Formasiya dövrəsi. Təkərləri isit, ötmək olmaz.'),
      ];
    case 'gridReady':
      return [control('BÜTÜN MAŞINLAR YERİNDƏ · START PROSEDURU')];
    case 'trackLimits': {
      const lines = [control(`${code} · ${e.corner} · DÖVRƏ ${String(e.lap)} VAXTI SİLİNDİ`)];
      if (mine && e.count <= LIMIT_WARNINGS)
        lines.push(
          engineer(
            e.count < LIMIT_WARNINGS
              ? `Trek limiti, ${e.corner}. Xəbərdarlıq ${String(e.count)}/${String(LIMIT_WARNINGS)}.`
              : `Trek limiti, ${e.corner}. Son xəbərdarlıq, növbəti cərimədir!`,
          ),
        );
      return lines;
    }
    case 'penalty':
      // the race-control notice itself is RaceResult's (top centre)
      if (!mine) return [];
      return [engineer(engineerPenalty(e.reason, e.seconds))];
    case 'fastestLap':
      // the opening lap includes the standing start: not worth a call
      return mine && e.lap > 1
        ? [engineer(`Ən sürətli dövrə, ${formatLapTime(e.time)}! Belə davam.`)]
        : [];
    case 'finished':
      return mine ? [engineer(`Damalı bayraq! P${String(e.position)}. Yaxşı iş.`)] : [];
    case 'trackState':
      return stateLines(e.state, e.resumption).map(([from, text]) =>
        from === 'control' ? control(text) : engineer(text),
      );
    case 'sectorFlag':
      return e.flag === 'clear'
        ? [control(`YAŞIL BAYRAQ · SEKTOR ${String(e.sector + 1)}`)]
        : [
            control(
              `${e.flag === 'double' ? 'İKİQAT SARI BAYRAQ' : 'SARI BAYRAQ'} · SEKTOR ${String(e.sector + 1)}`,
            ),
          ];
    case 'incident':
      return [
        control(
          e.carId === null
            ? `HADİSƏ · SEKTOR ${String(e.sector + 1)} · TREKDƏ QIRINTI`
            : `HADİSƏ · ${code} · SEKTOR ${String(e.sector + 1)}`,
        ),
        ...(mine ? [engineer('Hər şey qaydasındadır? Maşın gedə bilirsə, davam et.')] : []),
      ];
    case 'unlap':
      return [
        control('DÖVRƏ GERİDƏ QALAN MAŞINLAR ÖTƏ BİLƏR'),
        engineer('Dövrə geridə qalanlar keçir, yerini saxla.'),
      ];
    case 'restart':
      return [
        engineer(
          e.kind === 'standing'
            ? 'İşıqlar söndü, yenidən start! Get, get!'
            : 'Yaşıl, yaşıl! Yenidən start, hücuma keç.',
        ),
      ];
    case 'retired':
    case 'lightsOut':
    case 'lap':
    case 'chequered':
    case 'classified':
      return [];
  }
}

/** The engineer's line on a time penalty for the player's car, for every reason race control gives. */
export function engineerPenalty(reason: PenaltyReason, seconds: number): string {
  const n = `${String(seconds)} saniyə`;
  const lines: Record<PenaltyReason, string> = {
    jumpStart: `Erkən start. ${n} cərimə.`,
    trackLimits: `${n} cərimə aldıq. Limitlərə diqqət!`,
    stewards: `Stüardlar ${n} cərimə verdi.`,
    pitSpeeding: `Pit zolağında sürət: ${n} cərimə.`,
    pitExitLine: `Pit çıxış xəttini keçdik: ${n} cərimə.`,
    yellowFlag: `Sarı bayraq altında ötdük: ${n} cərimə.`,
    safetyCar: `Neytrallaşdırmada ötmək olmaz: ${n} cərimə.`,
    compoundRule: `İki tərkib qaydası: ${n} cərimə.`,
    formationPass: `Formasiya dövrəsində ötdük: ${n} cərimə.`,
  };
  return lines[reason];
}

/**
 * Messages shown one after another, each for `seconds`, in the order they came. A message that would have to
 * wait more than `maxDelay` seconds behind the others is dropped (old news). Timed by simulation seconds, so
 * a frozen screenshot shows what was up at that moment, even when the events came in one batch.
 */
export class MessageQueue<T> {
  private readonly items: { item: T; start: number; end: number }[] = [];
  private lastEnd = -Infinity;

  constructor(
    private readonly seconds: number,
    private readonly maxDelay: number,
  ) {}

  push(item: T, at: number): void {
    const start = Math.max(at, this.lastEnd);
    if (start - at > this.maxDelay) return;
    this.lastEnd = start + this.seconds;
    this.items.push({ item, start, end: this.lastEnd });
  }

  /** The message on show at a time, or null. */
  at(time: number): T | null {
    while (this.items[0] && this.items[0].end <= time) this.items.shift();
    const first = this.items[0];
    return first && first.start <= time ? first.item : null;
  }
}

/** Race control's message and the engineer's call when the track state changes. */
function stateLines(state: TrackState, resumption: boolean): (readonly [RadioSource, string])[] {
  switch (state) {
    case 'vsc':
      return [
        ['control', 'VİRTUAL TƏHLÜKƏSİZLİK MAŞINI (VSC)'],
        ['engineer', 'VSC! Deltanı müsbət saxla, ötmək olmaz.'],
      ];
    case 'vscEnding':
      return [
        ['control', 'VSC BİTİR'],
        ['engineer', 'VSC bitir. Yaşıl işıqda hazır ol.'],
      ];
    case 'sc':
      return resumption
        ? [
            ['control', 'YARIŞ TƏHLÜKƏSİZLİK MAŞINININ ARXASINDA DAVAM EDİR'],
            ['engineer', 'Pit-leyndən çıxırıq, maşının arxasında qal.'],
          ]
        : [
            ['control', 'TƏHLÜKƏSİZLİK MAŞINI TREKDƏ'],
            ['engineer', 'Təhlükəsizlik maşını! Sürəti azalt, ötmək olmaz.'],
          ];
    case 'scIn':
      return resumption
        ? [
            ['control', 'TƏHLÜKƏSİZLİK MAŞINI BU DÖVRƏ PİTƏ GİRİR · YERİNDƏN START'],
            ['engineer', 'SC bu dövrə girir. Start yerinə dur, restart yerindən olacaq.'],
          ]
        : [
            ['control', 'TƏHLÜKƏSİZLİK MAŞINI BU DÖVRƏ PİTƏ GİRİR'],
            ['engineer', 'SC bu dövrə girir. Restartə hazırlaş, xətdən əvvəl ötmə.'],
          ];
    case 'red':
      return [
        ['control', 'QIRMIZI BAYRAQ · YARIŞ DAYANDIRILDI'],
        ['engineer', 'Qırmızı bayraq! Yavaş, pit-leynə gəl.'],
      ];
    case 'suspended':
      return [
        ['control', 'YARIŞ DAYANDIRILIB · TƏKƏR DƏYİŞMƏK OLAR'],
        [
          'engineer',
          'Yeni təkərlər taxılır. SC-nin arxasında bir dövrə, sonra start sırasından yerindən start.',
        ],
      ];
    case 'green':
      return [['control', 'YAŞIL BAYRAQ · YARIŞ DAVAM EDİR']];
  }
}
