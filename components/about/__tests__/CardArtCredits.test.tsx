import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { CardArtCredits } from '../CardArtCredits';
import { CARD_SKINS, type CardSkin } from '@/data/skins/cards';

const ART = { aspect: 1.74, cropTop: 10, treatment: 'void', tint: true } as const;

/** Every optional credit field set: a scan held by a library that asks for a credit. */
const libraryScan: CardSkin = {
  id: 'library-scan',
  kind: 'cards',
  name: 'Library Scan',
  culturalNote: 'A woodcut pattern; its later occult readings are left out.',
  provenance: {
    maker: 'Jean Example',
    date: '1701-1715',
    holder: 'Example National Library',
    holderTerms: 'The library asks for a source mention on reuse.',
    sourceUrl: 'https://library.example/ark:/12148/btv1b0000',
    creditLine: 'Source: library.example / Example National Library',
  },
  licence: {
    status: 'public-domain',
    basis: 'Published before 1800.',
    evidence: ['https://library.example/terms'],
  },
  basePath: '/skins/cards/library-scan',
  format: 'webp',
  cards: {},
  art: ART,
};

/** Only the required fields: art made for the project, with no outside source. */
const houseDeck: CardSkin = {
  id: 'house-deck',
  kind: 'cards',
  name: 'House Deck',
  provenance: { maker: 'Sparks of Kether', date: '2027' },
  licence: { status: 'project-original', basis: 'Drawn for this project.', evidence: [] },
  basePath: '/skins/cards/house-deck',
  format: 'svg',
  cards: {},
  art: ART,
};

const entryFor = (name: string): HTMLElement => {
  const entry = screen.getByRole('heading', { name }).closest('li');
  if (!entry) throw new Error(`no credits entry for ${name}`);
  return entry;
};

describe('CardArtCredits', () => {
  it('lists every registered skin with its source and licence', () => {
    render(<CardArtCredits skins={[libraryScan, houseDeck]} />);

    expect(screen.getByRole('heading', { name: 'Card art' })).toBeTruthy();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);

    const scan = within(entryFor('Library Scan'));
    expect(scan.getByText('Jean Example, 1701-1715')).toBeTruthy();
    expect(scan.getByText('Public domain')).toBeTruthy();
    const link = scan.getByRole('link', { name: 'Example National Library' });
    expect(link.getAttribute('href')).toBe('https://library.example/ark:/12148/btv1b0000');

    const house = within(entryFor('House Deck'));
    expect(house.getByText('Sparks of Kether, 2027')).toBeTruthy();
    expect(house.getByText('Original to this project')).toBeTruthy();
    expect(house.queryByRole('link')).toBeNull();
  });

  it("shows a skin's required credit line verbatim", () => {
    render(<CardArtCredits skins={[libraryScan, houseDeck]} />);

    const scan = within(entryFor('Library Scan'));
    expect(scan.getByText('Source: library.example / Example National Library')).toBeTruthy();
  });

  it("shows the holder's terms and the cultural note when a skin sets them", () => {
    render(<CardArtCredits skins={[libraryScan, houseDeck]} />);

    const scan = within(entryFor('Library Scan'));
    expect(scan.getByText('The library asks for a source mention on reuse.')).toBeTruthy();
    expect(
      scan.getByText('A woodcut pattern; its later occult readings are left out.'),
    ).toBeTruthy();
  });

  it('links a source with no holding institution by its host name', () => {
    const { holder: _holder, ...provenance } = libraryScan.provenance;
    render(<CardArtCredits skins={[{ ...libraryScan, provenance }]} />);

    const link = screen.getByRole('link', { name: 'library.example' });
    expect(link.getAttribute('href')).toBe(libraryScan.provenance.sourceUrl);
  });

  it('names a holding institution without a link when the skin has no source URL', () => {
    const { sourceUrl: _sourceUrl, ...provenance } = libraryScan.provenance;
    render(<CardArtCredits skins={[{ ...libraryScan, provenance }]} />);

    expect(screen.getByText('Example National Library')).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('defaults to the card skin registry', () => {
    render(<CardArtCredits />);

    expect(screen.getAllByRole('listitem')).toHaveLength(CARD_SKINS.length);
    for (const skin of CARD_SKINS) {
      expect(screen.getByRole('heading', { name: skin.name })).toBeTruthy();
    }
  });

  it('never calls the default deck "Rider-Waite"', () => {
    const { container } = render(<CardArtCredits />);

    expect(container.textContent).not.toMatch(/Rider[- ]Waite/i);
  });
});
