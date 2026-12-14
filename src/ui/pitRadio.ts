import type { PitEvent } from '@/race/PitControl';
import type { RadioContext, RadioLine } from './radio';

/**
 * Radio and race-control lines for what the pit lane announced. Pure and rule-based like `radioLines`: the
 * same race, the same lines. Engineer lines only for the player's car; time penalties have their own notice
 * (RaceResult) and the engineer's penalty line (radioLines), so speeding adds only the speed.
 */
export function pitRadioLines(e: PitEvent, ctx: RadioContext): RadioLine[] {
  const mine = e.carId === ctx.playerId;
  const code = ctx.code(e.carId);
  const engineer = (text: string): RadioLine => ({ from: 'engineer', text });
  const control = (text: string): RadioLine => ({ from: 'control', text });
  switch (e.type) {
    case 'pitRelease':
      return mine ? [engineer('Get, get, get! Çıxış xəttini keçmə.')] : [];
    case 'pitSpeeding':
      return mine
        ? [engineer(`Pit zolağında sürət: ${e.kmh.toFixed(0)} km/saat. Limiterə bax!`)]
        : [];
    case 'pitExitLine':
      // the engineer's penalty line (radioLines) already says it was the exit line
      return [];
    case 'pitPenalty':
      return [
        control(`${code} · ${e.kind === 'stopGo' ? 'STOP-GO' : 'PİTDƏN KEÇİD'} CƏRİMƏSİ`),
        ...(mine ? [engineer('Cərimə: 3 dövrə ərzində pitə gəlməliyik.')] : []),
      ];
    case 'blackFlag':
      return [control(`${code} · QARA BAYRAQ`)];
    case 'pitEntry':
    case 'pitStop':
    case 'pitExit':
    case 'penaltyServed':
      return [];
  }
}

/** The pit wall's state for the player as the box call sees it. */
export interface BoxCallState {
  /** the strategy wants the car in this lap */
  readonly advised: boolean;
  /** the car is booked in (P pressed, or the pit wall called a computer car) */
  readonly boxing: boolean;
  /** on the track (not in the lane) */
  readonly onTrack: boolean;
}

/**
 * The engineer's box call when the pit wall's state changes: the strategy calls the car in, the player books a
 * stop with P, or cancels it.
 */
export function boxCallLines(before: BoxCallState, now: BoxCallState): RadioLine[] {
  const engineer = (text: string): RadioLine => ({ from: 'engineer', text });
  if (!now.onTrack) return [];
  if (now.advised && !before.advised && !now.boxing)
    return [engineer('Box, box! Bu dövrə pitə gəl. (P)')];
  if (now.boxing && !before.boxing) return [engineer('Box, box. Bu dövrə pitə gəlirik.')];
  if (!now.boxing && before.boxing && before.onTrack)
    return [engineer('Pit ləğv edildi. Trekdə qal.')];
  return [];
}
