import type { CardSkin } from '../types';

/**
 * The default card skin: the 1910 "Pam-A" printing of the Waite-Smith
 * deck. The runtime WebPs in `public/rider-waite-cards/` are derived from
 * the public-domain scans kept under `assets/rider-waite-cards/`; see
 * `assets/rider-waite-cards/LICENSE.md` for the provenance, the licence
 * basis, the per-file SHA-1 table and the rebuild recipe. The `provenance`
 * and `licence` fields below restate that file.
 */
export const waiteSmith: CardSkin = {
  id: 'waite-smith',
  kind: 'cards',
  name: 'Waite-Smith',
  provenance: {
    maker: 'Pamela Colman Smith',
    date: '1909',
    edition: '1910 "Pam-A" printing',
    sourceUrl: 'https://commons.wikimedia.org/wiki/Category:Rider-Waite-Smith_tarot_deck_(TaionWC)',
    licenceFile: 'assets/rider-waite-cards/LICENSE.md',
  },
  licence: {
    status: 'public-domain',
    basis:
      'First published by William Rider & Son, London, in December 1909: public domain in the US (published before 1931) and, since 2022-01-01, where the term is the life of the artist (d. 1951) plus 70 years; a faithful scan of it adds no new copyright (less settled in the UK).',
    evidence: ['https://commons.wikimedia.org/wiki/File:RWS_Tarot_00_Fool.jpg'],
  },
  basePath: '/rider-waite-cards',
  format: 'webp',
  cards: {
    0: '00-fool.webp',
    1: '01-magician.webp',
    2: '02-high-priestess.webp',
    3: '03-empress.webp',
    4: '04-emperor.webp',
    5: '05-hierophant.webp',
    6: '06-lovers.webp',
    7: '07-chariot.webp',
    8: '08-strength.webp',
    9: '09-hermit.webp',
    10: '10-wheel-of-fortune.webp',
    11: '11-justice.webp',
    12: '12-hanged-man.webp',
    13: '13-death.webp',
    14: '14-temperance.webp',
    15: '15-devil.webp',
    16: '16-tower.webp',
    17: '17-star.webp',
    18: '18-moon.webp',
    19: '19-sun.webp',
    20: '20-judgement.webp',
    21: '21-world.webp',
  },
  art: {
    // The scans are about 1:1.68 (w:h); 1.74 leaves a little vertical
    // headroom and the card's slice crop absorbs it.
    aspect: 1.74,
    // Hides the scan's top border and roman numeral.
    cropTop: 10,
    treatment: 'void',
    tint: true,
  },
};
