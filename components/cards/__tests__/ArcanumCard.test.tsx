import { afterEach, describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { ArcanumCard } from '../ArcanumCard';
import { arcana, letterByKey } from '@/data';
import { DEFAULT_CARD_SKIN_ID, cardSkinById } from '@/data/skins/cards';
import type { CardSkin } from '@/data/skins/cards';
import { CARD_SKIN_STORAGE_KEY, CardSkinSettingsProvider } from '@/lib/settings/card-skin';

// The URL each card rendered before skins existed (#422): the contents of
// the deleted rw-image-map.ts, frozen here so the default art cannot move.
const URL_BEFORE_SKINS: readonly string[] = [
  '/rider-waite-cards/00-fool.webp',
  '/rider-waite-cards/01-magician.webp',
  '/rider-waite-cards/02-high-priestess.webp',
  '/rider-waite-cards/03-empress.webp',
  '/rider-waite-cards/04-emperor.webp',
  '/rider-waite-cards/05-hierophant.webp',
  '/rider-waite-cards/06-lovers.webp',
  '/rider-waite-cards/07-chariot.webp',
  '/rider-waite-cards/08-strength.webp',
  '/rider-waite-cards/09-hermit.webp',
  '/rider-waite-cards/10-wheel-of-fortune.webp',
  '/rider-waite-cards/11-justice.webp',
  '/rider-waite-cards/12-hanged-man.webp',
  '/rider-waite-cards/13-death.webp',
  '/rider-waite-cards/14-temperance.webp',
  '/rider-waite-cards/15-devil.webp',
  '/rider-waite-cards/16-tower.webp',
  '/rider-waite-cards/17-star.webp',
  '/rider-waite-cards/18-moon.webp',
  '/rider-waite-cards/19-sun.webp',
  '/rider-waite-cards/20-judgement.webp',
  '/rider-waite-cards/21-world.webp',
];

/** A skin with one card of its own, drawn unfiltered and untinted. */
const testSkin: CardSkin = {
  id: 'test-deck',
  kind: 'cards',
  name: 'Test deck',
  provenance: { maker: 'Test', date: '2027' },
  licence: { status: 'project-original', basis: 'A test fixture.', evidence: [] },
  basePath: '/skins/cards/test-deck',
  format: 'svg',
  cards: { 0: 'fool.svg' },
  art: { aspect: 142 / 180, cropTop: 0, treatment: 'natural', tint: false },
};

describe('ArcanumCard — renders all 22 cards', () => {
  it.each(arcana.map((a) => [a.number, a.name] as const))('arcanum %i (%s)', (number, name) => {
    const { container } = render(<ArcanumCard number={number} />);
    const svg = container.querySelector('svg');
    expect(svg, `card ${number}`).not.toBeNull();
    expect(svg?.getAttribute('data-arcanum')).toBe(String(number));
    // aria-label includes name + Hebrew letter name + number per
    // ticket acceptance criteria.
    const arcanum = arcana.find((a) => a.number === number);
    expect(arcanum, `arcanum data for ${number}`).toBeDefined();
    if (!arcanum) return;
    const letter = letterByKey(arcanum.letterKey);
    const aria = svg?.getAttribute('aria-label') ?? '';
    expect(aria).toContain(name);
    expect(aria).toContain(`Arcanum ${number}`);
    expect(aria).toContain(letter.name);
  });
});

describe('ArcanumCard — structural invariants', () => {
  it('uses role=figure with a child <title>', () => {
    const { container } = render(<ArcanumCard number={0} />);
    const svg = container.querySelector('svg');
    expect(svg).toHaveAttribute('role', 'figure');
    expect(svg?.querySelector('title')?.textContent).toMatch(/the fool/i);
  });

  it('renders the Hebrew letter glyph', () => {
    // High Priestess = Gimel (ג). The letter glyph appears in zone=letter.
    const { container } = render(<ArcanumCard number={2} />);
    const letterZone = container.querySelector('[data-zone="letter"]');
    expect(letterZone?.textContent).toContain('ג');
    const text = letterZone?.querySelector('text');
    expect(text?.getAttribute('lang')).toBe('he');
  });

  it('renders the default skin art at the same URL as before', () => {
    expect(arcana).toHaveLength(URL_BEFORE_SKINS.length);
    for (const arc of arcana) {
      const { container } = render(<ArcanumCard number={arc.number} />);
      const img = container.querySelector('image[href]');
      expect(img, `card ${arc.number}`).not.toBeNull();
      expect(img?.getAttribute('href'), `card ${arc.number} href`).toBe(
        URL_BEFORE_SKINS[arc.number],
      );
    }
  });

  it('renders the card name and attribution in the footer, without a number', () => {
    // The Chariot = #7, attribution Cancer. Name and attribution are lexically
    // distinct, so each assertion independently verifies its own text node.
    // Number is intentionally absent — the Hebrew letter uniquely identifies each card.
    const { container } = render(<ArcanumCard number={7} />);
    const footer = container.querySelector('[data-zone="footer"]');
    expect(footer?.textContent).toMatch(/the chariot/i);
    expect(footer?.textContent).toMatch(/cancer/i);
    expect(footer?.textContent).not.toContain('7');
  });

  it('accepts a full Arcanum record via the `arcanum` prop', () => {
    const arcanum = arcana[5];
    expect(arcanum).toBeDefined();
    if (!arcanum) return;
    const { container } = render(<ArcanumCard arcanum={arcanum} />);
    const svg = container.querySelector('svg');
    expect(svg?.getAttribute('data-arcanum')).toBe(String(arcanum.number));
  });

  it('throws when neither `number` nor `arcanum` is provided', () => {
    // React 18 logs the throw as an error; silence the noise so the
    // test output stays readable.
    const original = console.error;
    const noop = (..._args: unknown[]): void => undefined;
    console.error = noop;
    try {
      expect(() => render(<ArcanumCard />)).toThrow();
    } finally {
      console.error = original;
    }
  });
});

describe('ArcanumCard — snapshot per card', () => {
  it.each(arcana.map((a) => [a.number, a.name] as const))(
    'snapshot of arcanum %i (%s)',
    (number) => {
      const { container } = render(<ArcanumCard number={number} />);
      expect(container.firstChild).toMatchSnapshot();
    },
  );
});

// Kept after the snapshots: each render advances React's useId counter, and
// the snapshots record those ids.
describe('ArcanumCard — card skins', () => {
  it('draws the default skin with its crop, filter and tint', () => {
    const { container } = render(<ArcanumCard number={0} />);
    const img = container.querySelector('image[href]');
    expect(img?.getAttribute('y')).toBe('78');
    expect(img?.getAttribute('height')).toBe('313');
    expect(img?.getAttribute('filter')).toMatch(/^url\(#/);
    expect(container.querySelector('filter')).not.toBeNull();
    expect(container.querySelector('rect[fill-opacity="0.12"]')).not.toBeNull();
  });

  it('draws the art from the `skin` prop, with that skin’s settings', () => {
    const { container } = render(<ArcanumCard number={0} skin={testSkin} />);
    const img = container.querySelector('image[href]');
    expect(img?.getAttribute('href')).toBe('/skins/cards/test-deck/fool.svg');
    // aspect 142/180 and cropTop 0: the image is the art zone, 180×142 at y 88.
    expect(img?.getAttribute('y')).toBe('88');
    expect(img?.getAttribute('height')).toBe('142');
    // 'natural' treatment: no duotone filter. tint false: no overlay.
    expect(img?.hasAttribute('filter')).toBe(false);
    expect(container.querySelector('filter')).toBeNull();
    expect(container.querySelector('rect[fill-opacity="0.12"]')).toBeNull();
  });

  it("honours the skin's treatment and tint", () => {
    const art = testSkin.art;
    const draw = (treatment: 'void' | 'natural', tint: boolean) => {
      const skin: CardSkin = { ...testSkin, art: { ...art, treatment, tint } };
      const { container } = render(<ArcanumCard number={0} skin={skin} />);
      const image = container.querySelector('image[href]');
      expect(image).not.toBeNull();
      return {
        imageFilter: image?.getAttribute('filter') ?? null,
        filters: container.querySelectorAll('filter').length,
        overlays: container.querySelectorAll('rect[fill-opacity="0.12"]').length,
      };
    };

    // 'natural' draws the art without the duotone filter; 'void' applies it.
    expect(draw('natural', true)).toMatchObject({ imageFilter: null, filters: 0 });
    expect(draw('void', true)).toMatchObject({ filters: 1 });
    expect(draw('void', true).imageFilter).toMatch(/^url\(#/);

    // `tint: false` draws no accent overlay; `tint: true` draws one.
    expect(draw('natural', false).overlays).toBe(0);
    expect(draw('void', false).overlays).toBe(0);
    expect(draw('natural', true).overlays).toBe(1);
    expect(draw('void', true).overlays).toBe(1);

    // The two options are independent.
    expect(draw('void', false)).toMatchObject({ filters: 1, overlays: 0 });
  });

  it('draws a card the skin lacks the default skin’s way', () => {
    const { container } = render(<ArcanumCard number={1} skin={testSkin} />);
    const img = container.querySelector('image[href]');
    expect(img?.getAttribute('href')).toBe(URL_BEFORE_SKINS[1]);
    expect(img?.getAttribute('y')).toBe('78');
    expect(img?.getAttribute('height')).toBe('313');
    expect(img?.getAttribute('filter')).toMatch(/^url\(#/);
    expect(container.querySelector('rect[fill-opacity="0.12"]')).not.toBeNull();
  });
});

describe('ArcanumCard — the active skin from settings (#423)', () => {
  const skins = [cardSkinById(DEFAULT_CARD_SKIN_ID), testSkin];

  afterEach(() => {
    localStorage.clear();
  });

  it('renders the art of the active skin from settings', () => {
    localStorage.setItem(CARD_SKIN_STORAGE_KEY, testSkin.id);
    const { container } = render(
      <CardSkinSettingsProvider skins={skins}>
        <ArcanumCard number={0} />
      </CardSkinSettingsProvider>,
    );
    const img = container.querySelector('image[href]');
    expect(img?.getAttribute('href')).toBe('/skins/cards/test-deck/fool.svg');
    expect(img?.hasAttribute('filter')).toBe(false);
  });

  it('prefers the `skin` prop to the active skin', () => {
    localStorage.setItem(CARD_SKIN_STORAGE_KEY, testSkin.id);
    const { container } = render(
      <CardSkinSettingsProvider skins={skins}>
        <ArcanumCard number={0} skin={cardSkinById(DEFAULT_CARD_SKIN_ID)} />
      </CardSkinSettingsProvider>,
    );
    expect(container.querySelector('image[href]')?.getAttribute('href')).toBe(URL_BEFORE_SKINS[0]);
  });
});
