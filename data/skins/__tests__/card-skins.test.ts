import { existsSync, mkdtempSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { CARD_SKINS, DEFAULT_CARD_SKIN_ID, cardArtFor, cardSkinById } from '../cards';
import { validateCardSkin } from '../cards/validate';
import type { CardSkin, SkinManifestBase } from '../types';
import { validateSkinEnvelope } from '../validate';

const FIXTURE_ROOT = path.join(__dirname, 'fixtures', 'public');
const PUBLIC_DIR = path.join(process.cwd(), 'public', 'rider-waite-cards');

/** A valid skin whose one file exists under FIXTURE_ROOT. */
const fixtureSkin: CardSkin = {
  id: 'fixture-deck',
  kind: 'cards',
  name: 'Fixture deck',
  provenance: {
    maker: 'Test',
    date: '2027',
    licenceFile: 'assets/skins/cards/fixture-deck/LICENSE.md',
  },
  licence: {
    status: 'public-domain',
    basis: 'A test fixture.',
    evidence: ['https://example.org/fixture-deck'],
  },
  basePath: '/fixture-deck',
  format: 'webp',
  cards: { 0: '00-fool.webp' },
  art: { aspect: 1.62, cropTop: 4, treatment: 'natural', tint: false },
  cardArt: { 0: { cropTop: 7 } },
};

/** A test-only SVG skin: its two files are under `fixtures/svg-skin`. Not registered. */
const SVG_FIXTURE_ROOT = path.join(__dirname, 'fixtures');
const svgFixtureSkin: CardSkin = {
  ...fixtureSkin,
  id: 'svg-skin',
  name: 'SVG fixture deck',
  basePath: '/svg-skin',
  format: 'svg',
  cards: { 0: '00-fool.svg', 1: '01-magician.svg' },
  art: { aspect: 142 / 180, cropTop: 0, treatment: 'natural', tint: true },
  cardArt: {},
};

const defaultSkin = cardSkinById(DEFAULT_CARD_SKIN_ID);

describe('card skin registry', () => {
  it('every registered card skin passes validation', () => {
    expect(CARD_SKINS.length).toBeGreaterThan(0);
    for (const skin of CARD_SKINS) {
      expect(validateCardSkin(skin), `skin ${skin.id}`).toEqual([]);
    }
  });

  it('has no duplicate ids', () => {
    const ids = CARD_SKINS.map((skin) => skin.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('registers the default skin, and an unknown id resolves to it', () => {
    expect(DEFAULT_CARD_SKIN_ID).toBe('waite-smith');
    expect(defaultSkin.id).toBe(DEFAULT_CARD_SKIN_ID);
    expect(CARD_SKINS).toContain(defaultSkin);
    expect(cardSkinById('no-such-skin')).toBe(defaultSkin);
  });

  it('names a licence file that exists in the repo for every skin that has one', () => {
    for (const skin of CARD_SKINS) {
      const file = skin.provenance.licenceFile;
      if (file === undefined) continue;
      expect(existsSync(path.join(process.cwd(), file)), `${skin.id}: ${file}`).toBe(true);
    }
  });
});

describe('the default (Waite-Smith) skin', () => {
  it('covers all 22 arcana, each with its own numbered file', () => {
    for (let n = 0; n <= 21; n++) {
      const file = defaultSkin.cards[n];
      expect(file, `arcanum ${n} has a file`).toBeDefined();
      // Filenames carry the arcanum number, so a swapped pair (e.g. 8 ↔ 11)
      // fails here instead of shipping the wrong card.
      expect(file, `arcanum ${n} maps to its own numbered file`).toMatch(
        new RegExp(`^${String(n).padStart(2, '0')}-.+\\.webp$`),
      );
    }
    expect(Object.keys(defaultSkin.cards)).toHaveLength(22);
  });

  it('keeps the art settings the card was tuned to', () => {
    expect(defaultSkin.basePath).toBe('/rider-waite-cards');
    expect(defaultSkin.art).toEqual({ aspect: 1.74, cropTop: 10, treatment: 'void', tint: true });
  });

  it('restates the provenance recorded in its licence file', () => {
    expect(defaultSkin.provenance.licenceFile).toBe('assets/rider-waite-cards/LICENSE.md');
    expect(defaultSkin.licence.status).toBe('public-domain');
    expect(defaultSkin.provenance.maker).toBe('Pamela Colman Smith');
  });

  it('ships only the derived WebPs — no legacy JPEGs of unknown provenance (#369)', () => {
    const files = readdirSync(PUBLIC_DIR);
    expect(files.filter((f) => f.endsWith('.jpg'))).toEqual([]);
    expect(files.filter((f) => f.endsWith('.webp'))).toHaveLength(22);
  });
});

describe('cardArtFor', () => {
  it('returns the URL and art settings of a card the skin has', () => {
    expect(cardArtFor(defaultSkin, 13)).toEqual({
      url: '/rider-waite-cards/13-death.webp',
      aspect: 1.74,
      cropTop: 10,
      treatment: 'void',
      tint: true,
    });
  });

  it('applies a per-card cropTop override', () => {
    expect(cardArtFor(fixtureSkin, 0)).toEqual({
      url: '/fixture-deck/00-fool.webp',
      aspect: 1.62,
      cropTop: 7,
      treatment: 'natural',
      tint: false,
    });
  });

  it('falls back to the default skin for a card the skin lacks', () => {
    // The default art under another deck's crop would be cut in the wrong
    // place, so the file and every art setting come from the default skin.
    const art = cardArtFor(fixtureSkin, 5);
    expect(art).toEqual(cardArtFor(defaultSkin, 5));
    expect(art).toEqual({
      url: '/rider-waite-cards/05-hierophant.webp',
      aspect: 1.74,
      cropTop: 10,
      treatment: 'void',
      tint: true,
    });
  });

  it('does not apply the skin’s own cropTop override to a fallback card', () => {
    const skin: CardSkin = { ...fixtureSkin, cardArt: { 5: { cropTop: 99 } } };
    expect(cardArtFor(skin, 5).cropTop).toBe(10);
  });

  it('throws for a card no skin has', () => {
    expect(() => cardArtFor(fixtureSkin, 22)).toThrow(/22/);
  });
});

describe('validateSkinEnvelope', () => {
  const envelope: SkinManifestBase = {
    id: 'oak',
    kind: 'tree',
    name: 'Oak',
    provenance: { maker: 'Sparks of Kether', date: '2027' },
    licence: { status: 'project-original', basis: 'Drawn for the game.', evidence: [] },
  };

  it('accepts an envelope of either kind as it is', () => {
    expect(validateSkinEnvelope(envelope, false)).toEqual([]);
    expect(validateSkinEnvelope(fixtureSkin, true)).toEqual([]);
  });

  it.each(['Oak', 'oak_tree', 'oak--tree', '-oak', 'oak-', 'oak tree', ''])(
    'reports the id %j as not kebab-case',
    (id) => {
      const problems = validateSkinEnvelope({ ...envelope, id }, false);
      expect(problems).toHaveLength(1);
      expect(problems[0]).toMatch(/id/);
    },
  );

  it('asks for a licence file only when the skin ships asset files', () => {
    expect(validateSkinEnvelope(envelope, false)).toEqual([]);
    const problems = validateSkinEnvelope(envelope, true);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/licenceFile/);
  });

  it('does not count blank evidence entries', () => {
    const skin: SkinManifestBase = {
      ...envelope,
      licence: { status: 'cc0', basis: 'Waived.', evidence: ['', '  '] },
    };
    expect(validateSkinEnvelope(skin, false)).toHaveLength(1);
  });
});

describe('validateCardSkin', () => {
  it('passes a good skin against a fixture asset root', () => {
    expect(validateCardSkin(fixtureSkin, FIXTURE_ROOT)).toEqual([]);
  });

  it('validation reports each kind of problem', () => {
    const noEvidence = { ...fixtureSkin.licence, evidence: [] };

    // A bad id.
    const badId = validateCardSkin({ ...fixtureSkin, id: 'Fixture_Deck' }, FIXTURE_ROOT);
    expect(badId).toHaveLength(1);
    expect(badId[0]).toMatch(/id/);

    // No licence evidence on a skin that is not project-original.
    const unlicensed = validateCardSkin({ ...fixtureSkin, licence: noEvidence }, FIXTURE_ROOT);
    expect(unlicensed).toHaveLength(1);
    expect(unlicensed[0]).toMatch(/evidence/);

    // A project-original skin with no evidence passes.
    const original: CardSkin = {
      ...fixtureSkin,
      licence: { ...noEvidence, status: 'project-original' },
    };
    expect(validateCardSkin(original, FIXTURE_ROOT)).toEqual([]);

    // A card number outside 0..21.
    for (const n of [-1, 22, 1.5]) {
      const outOfRange = validateCardSkin(
        { ...fixtureSkin, cards: { 0: '00-fool.webp', [n]: '00-fool.webp' } },
        FIXTURE_ROOT,
      );
      expect(outOfRange, `card ${n}`).toHaveLength(1);
      expect(outOfRange[0]).toMatch(/0\.\.21/);
    }

    // A listed file that is missing under the asset root.
    const missing = validateCardSkin(
      { ...fixtureSkin, cards: { 0: '00-fool.webp', 1: '01-magician.webp' } },
      FIXTURE_ROOT,
    );
    expect(missing).toHaveLength(1);
    expect(missing[0]).toMatch(/01-magician\.webp/);

    // Every problem is reported, not just the first: the id, the evidence,
    // the missing file and the card number.
    const all = validateCardSkin(
      { ...fixtureSkin, id: 'Bad Id', licence: noEvidence, cards: { 1: 'x.webp', 40: 'y.webp' } },
      FIXTURE_ROOT,
    );
    expect(all).toHaveLength(4);
  });

  it('reports an empty filename, and a folder where a file should be', () => {
    // An empty name would resolve to the skin's own folder, which exists.
    for (const file of ['', '.', '..']) {
      const problems = validateCardSkin({ ...fixtureSkin, cards: { 0: file } }, FIXTURE_ROOT);
      expect(problems, `file ${JSON.stringify(file)}`).toHaveLength(1);
      expect(problems[0]).toMatch(/does not exist/);
    }
  });

  it.each(['fixture-deck', '/fixture-deck/', ''])(
    'reports the basePath %j: it is a URL path from the site root',
    (basePath) => {
      const problems = validateCardSkin({ ...fixtureSkin, basePath, cards: {} }, FIXTURE_ROOT);
      expect(problems).toHaveLength(1);
      expect(problems[0]).toMatch(/basePath/);
    },
  );

  it('asks for a licence file when the skin lists at least one card', () => {
    const { licenceFile: _dropped, ...provenance } = fixtureSkin.provenance;
    const withCards = validateCardSkin({ ...fixtureSkin, provenance }, FIXTURE_ROOT);
    expect(withCards).toHaveLength(1);
    expect(withCards[0]).toMatch(/licenceFile/);
    expect(validateCardSkin({ ...fixtureSkin, provenance, cards: {} }, FIXTURE_ROOT)).toEqual([]);
  });

  it('reports a cardArt override for a card number outside 0..21', () => {
    const problems = validateCardSkin(
      { ...fixtureSkin, cardArt: { 30: { cropTop: 2 } } },
      FIXTURE_ROOT,
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/cardArt/);
  });

  it('defaults the asset root to the repo’s public folder', () => {
    expect(validateCardSkin(defaultSkin)).toEqual([]);
    expect(validateCardSkin(defaultSkin, FIXTURE_ROOT)).toHaveLength(22);
  });
});

describe('validateCardSkin — SVG files (#425)', () => {
  const UNSAFE =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 142"><script>1</script></svg>';

  /** A copy of the SVG fixture skin in a temp folder, with card 0 replaced by `source`. */
  const withCardZero = (file: string, source: string, check: (root: string) => void): void => {
    const root = mkdtempSync(path.join(os.tmpdir(), 'svg-skin-'));
    try {
      mkdirSync(path.join(root, 'svg-skin'));
      writeFileSync(path.join(root, 'svg-skin', file), source);
      check(root);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  };

  it('passes a skin whose SVG files follow the rules', () => {
    expect(validateCardSkin(svgFixtureSkin, SVG_FIXTURE_ROOT)).toEqual([]);
  });

  it('rejects a skin with an unsafe SVG file', () => {
    withCardZero('00-fool.svg', UNSAFE, (root) => {
      const problems = validateCardSkin({ ...svgFixtureSkin, cards: { 0: '00-fool.svg' } }, root);
      expect(problems).toHaveLength(1);
      expect(problems[0]).toMatch(
        /\/svg-skin\/00-fool\.svg for card 0: forbidden element <script>/,
      );
    });
  });

  it('checks an SVG file whatever the case of its extension, and in a skin of another format', () => {
    withCardZero('FOOL.SVG', UNSAFE, (root) => {
      const skin: CardSkin = { ...svgFixtureSkin, format: 'webp', cards: { 0: 'FOOL.SVG' } };
      expect(validateCardSkin(skin, root)).toEqual([expect.stringMatching(/<script>/)]);
    });
  });

  it('checks every file of a skin whose format is svg, whatever its extension', () => {
    withCardZero('fool.xml', UNSAFE, (root) => {
      const skin: CardSkin = { ...svgFixtureSkin, cards: { 0: 'fool.xml' } };
      expect(validateCardSkin(skin, root)).toEqual([expect.stringMatching(/<script>/)]);
    });
  });

  it('does not read a raster file as SVG', () => {
    expect(validateCardSkin(fixtureSkin, FIXTURE_ROOT)).toEqual([]);
  });
});
