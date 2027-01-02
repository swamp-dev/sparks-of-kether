import type { CardSkin } from '@/data/skins/cards';

/**
 * A second card skin for tests: the registry ships one skin until a deck
 * lands, so tests that need a choice inject this one beside the default.
 * It has one card of its own, drawn unfiltered and untinted.
 */
export const TEST_CARD_SKIN: CardSkin = {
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
