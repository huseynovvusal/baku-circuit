import { describe, expect, it } from 'vitest';
import { CATEGORIES, SPONSORS } from '@/brands/brands';
import { EMBLEMS, PICTOGRAMS, rasterize } from '@/brands/emblems';
import { canWrite } from '@/brands/glyphs';
import { LOGO_SIZES, logoPixels } from '@/brands/logo';
import { TEAMS } from '@/models/car/liveries';

/**
 * Real marks a sponsor name must not match, contain or respell (fewer than 3 edits away): paddock sponsors and
 * category leaders worldwide, Azerbaijani companies, organisations and clubs, and the near misses the web
 * searches turned up while the names were chosen (Zamin Bank, the VMF "Ulduz" watches, Mirari and Zarig
 * jewellery, Seera and Seyaha travel, SikkaPay, Karvan transport, Bulud Telecom...).
 */
const REAL_MARKS = [
  // global paddock and category leaders
  'RED BULL',
  'MONSTER',
  'ROCKSTAR',
  'BURN',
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
  'ELF',
  'PIRELLI',
  'MICHELIN',
  'BRIDGESTONE',
  'GOODYEAR',
  'CONTINENTAL',
  'HANKOOK',
  'YOKOHAMA',
  'LASSA',
  'VODAFONE',
  'TELEFONICA',
  'TURKCELL',
  'BEELINE',
  'ORANGE',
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
  'RICHARD MILLE',
  'CASIO',
  'TISSOT',
  'DHL',
  'FEDEX',
  'UPS',
  'MAERSK',
  'AMAZON',
  'ORACLE',
  'GOOGLE',
  'MICROSOFT',
  'SALESFORCE',
  'CISCO',
  'NIKE',
  'ADIDAS',
  'PUMA',
  'REEBOK',
  'ASICS',
  'KAPPA',
  'UMBRO',
  'ALLIANZ',
  'AXA',
  'GENERALI',
  'ZURICH',
  'HERMES',
  'CARTIER',
  'GUCCI',
  'PRADA',
  'TIFFANY',
  'BOOKING',
  'EXPEDIA',
  'COCA-COLA',
  'PEPSI',
  'SPRITE',
  'FANTA',
  'LIPTON',
  'TWININGS',
  'EVIAN',
  'PERRIER',
  'BORJOMI',
  'SAN PELLEGRINO',
  'CRYPTO',
  'BINANCE',
  'COINBASE',
  'REVOLUT',
  'PAYPAL',
  'VISA',
  'MASTERCARD',
  'STRIPE',
  'FERRARI',
  'MERCEDES',
  'RENAULT',
  'ALPINE',
  'ASTON MARTIN',
  'MCLAREN',
  'WILLIAMS',
  'HAAS',
  'SAUBER',
  'AUDI',
  'HONDA',
  'TOYOTA',
  'SAMSUNG',
  'LADA',
  'TOGG',
  'SAHIN',
  'SIEMENS',
  'VESTAS',
  'ORSTED',
  'SONY',
  'BOSE',
  'BEATS',
  'JBL',
  'MSC',
  'CMA CGM',
  'HAPAG',
  'KASPERSKY',
  'CROWDSTRIKE',
  'NORTON',
  'VINCI',
  'BECHTEL',
  'CATERPILLAR',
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
  'ZAMIN',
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
  'ARAZ',
  'NEFTCI',
  'QARABAG',
  'AZERSU',
  'AZERISIQ',
  'AZERCAY',
  'AZERXALCA',
  'AZER-ILME',
  'KARVAN',
  'BULUD',
  'JALA',
  'GRANTE',
  'AZNAR',
  'AZERSUN',
  'EPOINT',
  'AZINTELECOM',
  'AZERTELECOM',
  'AZTELEKOM',
  'VEYSELOGLU',
  'ULDUZ',
  'VMF',
  'KHAZAR',
  'XAZAR',
  'ODLAR',
  'SHAHDAG',
  'TUFANDAG',
  'GABALA',
  // near misses found by the name searches
  'MIRARI',
  'ZARIG',
  'ZUMURUD',
  'SEERA',
  'SEYAHA',
  'SIKKAPAY',
  'LAHZA',
  'SADA',
  'DOYDUM',
  'DAYI',
  // parodied by an earlier round of names, and their near misses
  'HEINEKEN',
  'GATORADE',
  'LAVAZZA',
  'CRYPTO.COM',
  'MOBIL 1',
  'GAZELLI',
  'GOYGOL',
  'KOC',
  'CAYKUR',
  'FENER',
  'ZIRA',
  // more paddock and Azerbaijani marks checked for the original names
  'RED BULL',
  'ROLEX',
  'XALQ',
  'UNIBANK',
  'RABITA',
  'YELO',
  'AZERPOST',
  'AZERSHEKER',
  'ULDUZ',
  'TOTALENERGIES',
  'LUKOIL',
  'GAZPROM',
  'ROSNEFT',
  'SINOPEC',
  'OMV',
  'TURKISH AIRLINES',
  'BUTA AIRWAYS',
  'NIKE',
  'NEW BALANCE',
  'BMW',
  'PORSCHE',
  'LAMBORGHINI',
  'BENTLEY',
  'JAGUAR',
  'ALFA ROMEO',
  'BUGATTI',
  'KOENIGSEGG',
  'PAGANI',
  'LIPTON',
  'AHMAD',
  'AZERCAY',
  'NESCAFE',
  'STARBUCKS',
  'JACOBS',
  'POWERADE',
  'PEPSI',
  'FANTA',
  'BAIDU',
  'YANDEX',
  'BING',
  'YAHOO',
  'APPLE',
  'IBM',
  'SAP',
  'ATLASSIAN',
  'CLOUDFLARE',
  'DROPBOX',
  'TETHER',
  'BITCOIN',
  'RIPPLE',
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
const rgbDistance = (a: number, b: number): number =>
  Math.hypot(
    ((a >> 16) & 255) - ((b >> 16) & 255),
    ((a >> 8) & 255) - ((b >> 8) & 255),
    (a & 255) - (b & 255),
  );

describe('sponsors', () => {
  it('has 24 sponsors, one per category, with unique ids and names', () => {
    expect(SPONSORS).toHaveLength(24);
    expect(new Set(SPONSORS.map((s) => s.id)).size).toBe(24);
    expect(new Set(SPONSORS.map((s) => fold(s.name))).size).toBe(24);
    expect(new Set(SPONSORS.map((s) => s.category))).toEqual(new Set(CATEGORIES));
  });

  it('uses short capital names and descriptors the logo fonts can write', () => {
    for (const s of SPONSORS) {
      expect(s.id).toMatch(/^[a-z]+$/);
      expect(s.name).toMatch(/^[A-ZƏÇŞĞÖÜİ-]{3,9}$/);
      expect(s.descriptor).toMatch(/^[A-Z0-9. ]{3,12}$/);
      expect(s.nod.length).toBeGreaterThan(0);
      expect(canWrite(s.name, 'large')).toBe(true);
      expect(canWrite(s.name, 'small')).toBe(true);
      expect(canWrite(s.descriptor, 'small')).toBe(true);
      expect(s.tagline.length).toBeGreaterThan(0);
      expect(s.tagline.length).toBeLessThanOrEqual(32);
    }
  });

  it('has valid, readable and distinct colours', () => {
    for (const s of SPONSORS) {
      for (const c of [s.field, s.ink, s.mark]) {
        expect(Number.isInteger(c)).toBe(true);
        expect(c).toBeGreaterThanOrEqual(0);
        expect(c).toBeLessThanOrEqual(0xffffff);
      }
      // WCAG large text: logo letters are big blocks
      expect(contrast(s.ink, s.field), `${s.name} ink`).toBeGreaterThanOrEqual(3);
      expect(contrast(s.mark, s.field), `${s.name} mark`).toBeGreaterThanOrEqual(1.8);
    }
    // no two sponsors share a palette: field and mark together differ
    for (let i = 0; i < SPONSORS.length; i++)
      for (let j = i + 1; j < SPONSORS.length; j++) {
        const a = SPONSORS[i];
        const b = SPONSORS[j];
        if (!a || !b) continue;
        const d = rgbDistance(a.field, b.field) + rgbDistance(a.mark, b.mark);
        expect(d, `${a.name} vs ${b.name}`).toBeGreaterThan(60);
      }
  });

  it('is not a real mark, a respelling of one, or a name already used in the game', () => {
    const real = REAL_MARKS.map(fold);
    const taken = TEAMS.map((t) => fold(t.name));
    for (const s of SPONSORS) {
      const n = fold(s.name);
      for (const r of real) {
        expect(n, `${s.name} vs ${r}`).not.toBe(r);
        if (r.length >= 4) expect(n.includes(r), `${s.name} contains ${r}`).toBe(false);
        // a parody may evoke a mark but never respell it: 3 or more edits away (2 for short marks)
        const min = Math.min(n.length, r.length) >= 4 ? 3 : 2;
        expect(distance(n, r), `${s.name} vs ${r}`).toBeGreaterThanOrEqual(min);
      }
      expect(taken).not.toContain(n);
    }
  });
});

describe('logos', () => {
  it('has an emblem or pictogram for every layout that needs one', () => {
    for (const s of SPONSORS) {
      if (s.layout === 'mark') expect(EMBLEMS[s.id], s.id).toBeDefined();
      if (s.layout === 'block') expect(PICTOGRAMS[s.id], s.id).toBeDefined();
    }
  });

  it('keeps every emblem visible at banner size', () => {
    for (const [id, spec] of Object.entries(EMBLEMS)) {
      const px = rasterize(spec, 9, 9);
      const painted = px.filter((p) => p === 'mark' || p === 'ink').length;
      expect(painted, id).toBeGreaterThanOrEqual(15);
      expect(rasterize(spec, 9, 9)).toEqual(px);
    }
  });

  it('draws each size in the three colours, with the wordmark inside a margin', () => {
    for (const s of SPONSORS)
      for (const size of ['small', 'large'] as const) {
        const img = logoPixels(s, size);
        const { width, height } = LOGO_SIZES[size];
        expect(img.width).toBe(width);
        expect(img.height).toBe(height);
        expect(img.pixels).toHaveLength(width * height);
        const used = new Set(img.pixels);
        expect([...used].every((c) => c === s.field || c === s.ink || c === s.mark)).toBe(true);
        expect(used.has(s.ink), `${s.name} ${size} ink`).toBe(true);
        expect(used.has(s.mark), `${s.name} ${size} mark`).toBe(true);
        for (let y = 0; y < height; y++) {
          expect(img.pixels[y * width], `${s.name} ${size} left edge`).not.toBe(s.ink);
          expect(img.pixels[y * width + width - 1], `${s.name} ${size} right edge`).not.toBe(s.ink);
        }
      }
  });

  it('is deterministic', () => {
    for (const s of SPONSORS)
      expect(logoPixels(s, 'large').pixels).toEqual(logoPixels(s, 'large').pixels);
  });
});
