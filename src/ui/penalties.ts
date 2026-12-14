import type { PenaltyReason } from '@/race/RaceControl';

/**
 * Penalty reasons as the graphics say them, in Azerbaijani. Pure, no DOM. A Record over every reason, so a
 * reason race control adds later does not compile until it has its words here.
 */
export const PENALTY_TEXT: Readonly<Record<PenaltyReason, string>> = {
  jumpStart: 'ERKƏN START',
  trackLimits: 'TREK LİMİTİ',
  stewards: 'STÜARDLARIN QƏRARI',
  pitSpeeding: 'PİT ZOLAĞINDA SÜRƏT',
  pitExitLine: 'PİT ÇIXIŞ XƏTTİ',
  yellowFlag: 'SARI BAYRAQDA ÖTMƏ',
  safetyCar: 'SC / VSC ALTINDA ÖTMƏ',
  compoundRule: 'İKİ TƏRKİB QAYDASI POZULUB',
  formationPass: 'FORMASİYA DÖVRƏSİNDƏ ÖTMƏ',
};

/** The race-control notice at the top centre: "LƏK · 5 SAN. CƏRİMƏ · TREK LİMİTİ". */
export function penaltyNotice(code: string, seconds: number, reason: PenaltyReason): string {
  return `${code} · ${String(seconds)} SAN. CƏRİMƏ · ${PENALTY_TEXT[reason]}`;
}

/** One time penalty as race control announced it. */
export interface PenaltyRecord {
  readonly carId: number;
  readonly seconds: number;
  readonly reason: PenaltyReason;
  /** simulation tick of the announcement */
  readonly tick: number;
}

/**
 * The penalties under the results, one line per car in the order of `carOrder`: "LƏK · +10 S · TREK LİMİTİ,
 * SARI BAYRAQDA ÖTMƏ". The same reason twice is said once with its count ("TREK LİMİTİ ×2").
 */
export function penaltyLines(
  records: readonly PenaltyRecord[],
  carOrder: readonly number[],
  code: (carId: number) => string,
): string[] {
  const lines: string[] = [];
  for (const id of carOrder) {
    const mine = records.filter((r) => r.carId === id);
    if (mine.length === 0) continue;
    const total = mine.reduce((sum, r) => sum + r.seconds, 0);
    const counts = new Map<PenaltyReason, number>();
    for (const r of mine) counts.set(r.reason, (counts.get(r.reason) ?? 0) + 1);
    const why = [...counts]
      .map(([reason, n]) => `${PENALTY_TEXT[reason]}${n > 1 ? ` ×${String(n)}` : ''}`)
      .join(', ');
    lines.push(`${code(id)} · +${String(total)} S · ${why}`);
  }
  return lines;
}
