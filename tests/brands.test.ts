import { describe, expect, it } from 'vitest';
import { CATEGORIES, SPONSORS } from '@/brands/brands';
import { EMBLEM_SIZE, EMBLEMS } from '@/brands/emblems';
import { canWrite, lineWidth } from '@/brands/glyphs';
import { LOGO_LAYOUTS, lineRoom, logoPixels, nameRoom } from '@/brands/logo';
import { TEAMS } from '@/models/car/liveries';
import { BRANDS } from '@/models/brands';

/**
 * Real marks a sponsor name must not match, contain or sit one letter away from: race-weekend sponsors and
 * category leaders worldwide, and Azerbaijani companies, organisations and clubs (including the ones a web
 * search turned up while the names were chosen: Azer-Ilme carpets, Karvan transport, Bulud Telecom, the Doydum
 * kebab shop, the Dayi motorcycle brand, Buta Airways, Jala and Grante juices).
 */
const REAL_MARKS = [
  // global
  'RED BULL',
  'MONSTER',
  'ROCKSTAR',
  'SHELL',
  'BP',
  'ESSO',
  'EXXON',
  'MOBIL',
  'TOTAL',
  'PETRONAS',
  'ARAMCO',
  'GULF',
  'CASTROL',
  'MOTUL',
  'VALVOLINE',
  'LIQUI MOLY',
  'PIRELLI',
  'MICHELIN',
  'BRIDGESTONE',
  'GOODYEAR',
  'CONTINENTAL',
  'HANKOOK',
  'LASSA',
  'VODAFONE',
  'TELEFONICA',
  'TURKCELL',
  'BEELINE',
  'MEGAFON',
  'SANTANDER',
  'UBS',
  'HSBC',
  'EMIRATES',
  'ETIHAD',
  'QATAR',
  'LUFTHANSA',
  'PEGASUS',
  'ROLEX',
  'TAG HEUER',
  'OMEGA',
  'HUBLOT',
  'CASIO',
  'DHL',
  'FEDEX',
  'UPS',
  'MAERSK',
  'MCDONALDS',
  'KFC',
  'BURGER KING',
  'SUBWAY',
  'LIPTON',
  'TWININGS',
  'EVIAN',
  'PERRIER',
  'BORJOMI',
  'TROPICANA',
  'BITCOIN',
  'BINANCE',
  'COINBASE',
  'CRYPTO',
  'FERRARI',
  'MERCEDES',
  'RENAULT',
  'LADA',
  'TOGG',
  'SAHIN',
  'AMAZON',
  'ORACLE',
  'GOOGLE',
  'NIKE',
  'ADIDAS',
  'PUMA',
  'REEBOK',
  'BOLT',
  'WOLT',
  'UBER',
  'ALLIANZ',
  'AXA',
  'GENERALI',
  'HERMES',
  'CARTIER',
  'GUCCI',
  'PRADA',
  'COCA-COLA',
  'COLA',
  'PEPSI',
  'SPRITE',
  'FANTA',
  'HEINEKEN',
  'ARAMEX',
  'CARAVAN',
  'KARAVAN',
  // Azerbaijan
  'SOCAR',
  'AZERCELL',
  'BAKCELL',
  'NAR',
  'AZERFON',
  'KAPITAL',
  'BIRBANK',
  'PASHA',
  'ABB',
  'AZAL',
  'BUTA',
  'SILK WAY',
  'SIRAB',
  'BADAMLI',
  'SHOLLAR',
  'DAMLA',
  'DUBRAR',
  'XIRDALAN',
  'BRAVO',
  'NEFTCI',
  'QARABAG',
  'AZERSU',
  'AZERISIQ',
  'AZERCAY',
  'AZERXALCA',
  'AZERKHALCHA',
  'ILME',
  'AZER-ILME',
  'KARVAN',
  'BULUD',
  'DOYDUM',
  'DAYI',
  'JALA',
  'GRANTE',
  'AZNAR',
  'AZERSUN',
  'MILAF',
  'EPOINT',
  'AZINTELECOM',
  'AZERTELECOM',
  'AZTELEKOM',
  'VEYSELOGLU',
  'GAZELLI',
  'AZERSHIQ',
  'SUMQAYIT',
  'SABAH',
  'KHAZAR',
  'XAZAR',
] as const;

const FOLD: Readonly<Record<string, string>> = {
  Ə: 'E',
  Ç: 'C',
  Ş: 'S',
  Ğ: 'G',
  Ö: 'O',
  Ü: 'U',
  İ: 'I',
};
const fold = (s: string): string =>
  [...s.toUpperCase()]
    .map((c) => FOLD[c] ?? c)
    .join('')
    .replace(/[^A-Z0-9]/g, '');

function distance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const sub = (prev[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1);
      row.push(Math.min((prev[j] ?? 0) + 1, (row[j - 1] ?? 0) + 1, sub));
    }
    prev = row;
  }
  return prev[b.length] ?? 0;
}

function luminance(c: number): number {
  const lin = (v: number): number => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin((c >> 16) & 255) + 0.7152 * lin((c >> 8) & 255) + 0.0722 * lin(c & 255);
}
const contrast = (a: number, b: number): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
};

describe('sponsors', () => {
  it('has 24 sponsors, one per category, with unique ids and names', () => {
    expect(SPONSORS).toHaveLength(24);
    expect(new Set(SPONSORS.map((s) => s.id)).size).toBe(24);
    expect(new Set(SPONSORS.map((s) => fold(s.name))).size).toBe(24);
    expect(new Set(SPONSORS.map((s) => s.category))).toEqual(new Set(CATEGORIES));
  });

  it('uses lower-case ASCII ids and capital names the logo fonts can write', () => {
    for (const s of SPONSORS) {
      expect(s.id).toMatch(/^[a-z]+$/);
      expect(s.name).toBe(s.name.toUpperCase());
      expect(canWrite(s.name, 'small'), s.name).toBe(true);
      expect(canWrite(s.name, 'large'), s.name).toBe(true);
      expect(canWrite(s.line, 'small'), s.line).toBe(true);
      expect(s.tagline.length).toBeGreaterThan(0);
      expect(s.gloss.length).toBeGreaterThan(0);
    }
  });

  it('fits every wordmark and line in its logo', () => {
    for (const s of SPONSORS) {
      expect(lineWidth(s.name, 'small'), s.name).toBeLessThanOrEqual(nameRoom('small'));
      expect(lineWidth(s.name, 'large'), s.name).toBeLessThanOrEqual(nameRoom('large'));
      expect(lineWidth(s.line, 'small'), s.line).toBeLessThanOrEqual(lineRoom());
    }
  });

  it('has valid colours with readable contrast', () => {
    for (const s of SPONSORS) {
      for (const c of [s.field, s.ink, s.mark]) {
        expect(Number.isInteger(c)).toBe(true);
        expect(c).toBeGreaterThanOrEqual(0);
        expect(c).toBeLessThanOrEqual(0xffffff);
      }
      expect(contrast(s.ink, s.field), `${s.name} ink`).toBeGreaterThanOrEqual(3); // WCAG large text: logo letters are big blocks
      expect(contrast(s.mark, s.field), `${s.name} mark`).toBeGreaterThanOrEqual(1.8);
    }
  });

  it('is not a real mark, one letter off one, or a name already used in the game', () => {
    const real = REAL_MARKS.map(fold);
    const taken = [...Object.values(BRANDS).map((b) => b.text), ...TEAMS.map((t) => t.name)].map(
      fold,
    );
    for (const s of SPONSORS) {
      const n = fold(s.name);
      for (const r of real) {
        expect(n, `${s.name} vs ${r}`).not.toBe(r);
        if (r.length >= 4) expect(n.includes(r), `${s.name} contains ${r}`).toBe(false);
        expect(distance(n, r), `${s.name} vs ${r}`).toBeGreaterThanOrEqual(2);
      }
      expect(taken).not.toContain(n);
    }
  });
});

describe('logos', () => {
  it('has a 9 x 9 emblem of field, ink and mark for every sponsor', () => {
    for (const s of SPONSORS) {
      const e = EMBLEMS[s.id];
      expect(e, s.id).toBeDefined();
      expect(e).toHaveLength(EMBLEM_SIZE);
      for (const row of e ?? []) expect(row).toMatch(/^[.#o]{9}$/);
      expect((e ?? []).join('')).toContain('#');
    }
    expect(Object.keys(EMBLEMS).sort()).toEqual(SPONSORS.map((s) => s.id).sort());
  });

  it('draws each size at its size in the three colours only', () => {
    for (const s of SPONSORS)
      for (const size of ['small', 'large'] as const) {
        const img = logoPixels(s, size);
        expect(img.width).toBe(LOGO_LAYOUTS[size].width);
        expect(img.height).toBe(LOGO_LAYOUTS[size].height);
        expect(img.pixels).toHaveLength(img.width * img.height);
        const used = new Set(img.pixels);
        expect([...used].every((c) => c === s.field || c === s.ink || c === s.mark)).toBe(true);
        expect(used.has(s.ink)).toBe(true);
        expect(used.has(s.mark)).toBe(true);
      }
  });

  it('is deterministic', () => {
    const s = SPONSORS[0];
    if (!s) throw new Error('no sponsors');
    expect(logoPixels(s, 'large').pixels).toEqual(logoPixels(s, 'large').pixels);
  });
});
