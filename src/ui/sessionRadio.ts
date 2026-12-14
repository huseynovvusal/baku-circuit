import { formatLapTime } from '@/race/LapTimer';
import type { CarMode, SessionEvent } from '@/race/SessionControl';
import type { RadioLine } from './radio';

/**
 * Radio and race-control lines for practice and qualifying. Pure and rule-based like `radioLines`: the same
 * session, the same lines. Engineer lines only for the player's car; race-control messages for every car.
 */
export interface SessionRadioContext {
  readonly playerId: number;
  /** three-letter code of a car's driver */
  readonly code: (carId: number) => string;
  /** 'Q1', 'SQ2', 'P' */
  readonly segmentName: (segment: number) => string;
  /** the player's place in the order shown now */
  readonly position: () => number;
  /** qualifying (knock-outs, pole) rather than practice */
  readonly qualifying: boolean;
}

const engineer = (text: string): RadioLine => ({ from: 'engineer', text });
const control = (text: string): RadioLine => ({ from: 'control', text });

/** What the session announced, as radio and race-control lines. */
export function sessionRadioLines(e: SessionEvent, ctx: SessionRadioContext): RadioLine[] {
  switch (e.type) {
    case 'segmentStart': {
      const name = ctx.segmentName(e.segment);
      return [
        control(`${name} · YAŞIL İŞIQ · PİT ÇIXIŞI AÇIQDIR`),
        engineer(
          ctx.qualifying
            ? `${name} başladı. Trek boşalanda çıxırıq.`
            : 'Məşq başladı. Pit çıxışı açıqdır.',
        ),
      ];
    }
    case 'chequered':
      return [
        control(`${ctx.segmentName(e.segment)} · DAMALI BAYRAQ`),
        engineer('Damalı bayraq. Başladığın dövrəni bitir, sonra pitə gəl.'),
      ];
    case 'segmentEnd': {
      if (e.eliminated.length === 0) return [];
      const next = ctx.segmentName(e.segment + 1);
      if (e.eliminated.includes(ctx.playerId))
        return [engineer(`P${String(ctx.position())}. Bu dəfə keçmədik, ${next} olmayacaq.`)];
      return [engineer(`Keçdik! Növbəti: ${next}. Təkərlər hazırdır.`)];
    }
    case 'over': {
      const pos = ctx.position();
      if (!ctx.qualifying) return [engineer(`Məşq bitdi. P${String(pos)}. Məlumatlar bizdədir.`)];
      return [
        engineer(
          pos === 1 ? 'Poul! Birinci sıradayıq. Əla iş!' : `Kvalifikasiya bitdi. P${String(pos)}.`,
        ),
      ];
    }
    case 'lapDeleted':
      return [
        control(`${ctx.code(e.carId)} · TREK LİMİTİ · DÖVRƏ VAXTI SİLİNDİ`),
        ...(e.carId === ctx.playerId ? [engineer('Trek limiti, dövrə silindi.')] : []),
      ];
    case 'lap':
      if (e.carId !== ctx.playerId || !e.valid) return [];
      return [
        engineer(
          e.sessionBest
            ? `${formatLapTime(e.time)}, ən yaxşı vaxt! P1.`
            : e.personalBest
              ? `${formatLapTime(e.time)}, şəxsi ən yaxşı. P${String(ctx.position())}.`
              : `${formatLapTime(e.time)}, yaxşılaşmadı. P${String(ctx.position())}.`,
        ),
      ];
    case 'release':
    case 'park':
      return [];
  }
}

/**
 * The engineer's call when the player's car changes what it is doing: out of the garage (out-lap), over the
 * line into a timed lap (push), called in (box), back in the garage.
 */
export function sessionModeLines(before: CarMode | null, now: CarMode): RadioLine[] {
  if (before === now || before === null) return [];
  switch (now) {
    case 'out':
      return [engineer('Out-lap. Təkərləri və əyləcləri isit.')];
    case 'push':
      return before === 'out' ? [engineer('Sürətli dövrə. Get, hər şeyi ver!')] : [];
    case 'in':
      return [engineer('Box, box. Bu dövrə pitə gəl.')];
    case 'garage':
      return [];
  }
}
