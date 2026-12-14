/**
 * The names the graphics give a session: the tower's head, the session box and the results panel. Pure, no
 * DOM. A sprint is told by its points table (the sprint's own, 8 for the winner), Sprint Qualifying by its
 * segment names (SQ1, SQ2, SQ3).
 */
import { SPRINT_POINTS } from '@/race/classification';

/** A race run with this points table is a sprint. Left out: the Grand Prix table. */
export function isSprint(points: readonly number[] | undefined): boolean {
  return points !== undefined && points[0] === SPRINT_POINTS[0];
}

/** The race graphics' names: tower head and results title. */
export interface RaceTitles {
  readonly tower: string;
  readonly result: string;
}

export function raceTitles(points: readonly number[] | undefined): RaceTitles {
  return isSprint(points)
    ? { tower: 'SPRİNT', result: 'SPRİNTİN NƏTİCƏSİ' }
    : { tower: 'QRAN PRİ', result: 'YARIŞIN NƏTİCƏSİ' };
}

/** The session graphics' names: tower head, session box, final results title and its line under it. */
export interface SessionTitles {
  readonly tower: string;
  readonly box: string;
  readonly result: string;
  readonly sub: string;
  /** the next session on the way on from qualifying */
  readonly next: string;
}

export function sessionTitles(
  kind: 'practice' | 'qualifying',
  segmentNames: readonly string[],
): SessionTitles {
  if (kind === 'practice')
    return {
      tower: 'MƏŞQ',
      box: 'MƏŞQ',
      result: 'MƏŞQİN NƏTİCƏSİ',
      sub: 'BAKI · ƏN YAXŞI DÖVRƏLƏR',
      next: 'KVALİFİKASİYA',
    };
  const sprint = segmentNames.some((n) => n.startsWith('SQ'));
  return sprint
    ? {
        tower: 'SPRİNT KVAL.',
        box: 'SPRİNT KVAL.',
        result: 'SPRİNT KVALİFİKASİYASININ NƏTİCƏSİ',
        sub: 'BAKI · SPRİNTİN START SIRASI',
        next: 'SPRİNT',
      }
    : {
        tower: 'KVALİFİKASİYA',
        box: 'KVALİFİKASİYA',
        result: 'KVALİFİKASİYANIN NƏTİCƏSİ',
        sub: 'BAKI · START SIRASI',
        next: 'YARIŞ',
      };
}
