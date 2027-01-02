import { describe, expect, it } from 'vitest';
import {
  crownWaitingLine,
  giftRecipients,
  ketherHeldPlayers,
  newKetherArrival,
  strandedLossCopy,
} from '../kether-hold';
import { initKetherRitual } from '@/engine/kether';
import { makePlayer, makeState } from '@/test/fixtures';

const alex = makePlayer({ id: 'p1', name: 'Alex', position: 'tiferet' });
const bea = makePlayer({ id: 'p2', name: 'Bea', position: 'malkuth' });
const cy = makePlayer({ id: 'p3', name: 'Cy', position: 'yesod' });
const atCrown = (p: typeof alex): typeof alex => ({ ...p, position: 'kether' });

describe('ketherHeldPlayers', () => {
  it('is empty while nobody has arrived', () => {
    expect(ketherHeldPlayers(makeState({}, { players: [alex, bea] }))).toEqual([]);
  });

  it('lists the players who wait at Kether, in seat order', () => {
    const state = makeState(
      {},
      { players: [atCrown(alex), bea, atCrown(cy)], activePlayerId: 'p2' },
    );
    expect(ketherHeldPlayers(state).map((p) => p.name)).toEqual(['Alex', 'Cy']);
  });

  it('is empty once the ritual has begun', () => {
    const gathered = makeState({}, { players: [atCrown(alex), atCrown(bea)] });
    const ritual = initKetherRitual(gathered, { p1: 1, p2: 2 });
    if (!ritual.ok) throw new Error('ritual did not start');
    expect(ketherHeldPlayers(ritual.value)).toEqual([]);
  });
});

describe('crownWaitingLine', () => {
  it('returns null for nobody', () => {
    expect(crownWaitingLine([])).toBeNull();
  });

  it('uses the singular verb for one player', () => {
    expect(crownWaitingLine(['Alex'])).toBe('Alex waits at the Crown');
  });

  it('joins two names with "and"', () => {
    expect(crownWaitingLine(['Alex', 'Bea'])).toBe('Alex and Bea wait at the Crown');
  });

  it('joins three or more names with commas and a final "and"', () => {
    expect(crownWaitingLine(['Alex', 'Bea', 'Cy'])).toBe('Alex, Bea and Cy wait at the Crown');
  });
});

describe('newKetherArrival', () => {
  it('returns the player who stepped into the hold between two snapshots', () => {
    const prev = makeState({}, { players: [alex, bea], activePlayerId: 'p1' });
    const next = makeState({}, { players: [atCrown(alex), bea], activePlayerId: 'p2' });
    expect(newKetherArrival(prev, next)?.id).toBe('p1');
  });

  it('returns undefined when nobody moved into Kether', () => {
    const prev = makeState({}, { players: [atCrown(alex), bea], activePlayerId: 'p2' });
    const next = makeState(
      {},
      { players: [atCrown(alex), { ...bea, position: 'yesod' }], activePlayerId: 'p2' },
    );
    expect(newKetherArrival(prev, next)).toBeUndefined();
  });

  it('returns undefined for the last arrival, which opens the ritual instead of a hold', () => {
    const prev = makeState(
      {},
      { players: [atCrown(alex), { ...bea, position: 'tiferet' }], activePlayerId: 'p2' },
    );
    const gathered = makeState(
      {},
      { players: [atCrown(alex), atCrown(bea)], activePlayerId: 'p2' },
    );
    const ritual = initKetherRitual(gathered, { p1: 1, p2: 2 });
    if (!ritual.ok) throw new Error('ritual did not start');
    expect(newKetherArrival(prev, ritual.value)).toBeUndefined();
  });
});

describe('giftRecipients', () => {
  it('leaves out the giver and every Kether-held player', () => {
    const state = makeState({}, { players: [alex, atCrown(bea), cy], activePlayerId: 'p1' });
    expect(giftRecipients(state, 'p1').map((p) => p.id)).toEqual(['p3']);
  });

  it('is empty when the only ally waits at the Crown', () => {
    const state = makeState({}, { players: [alex, atCrown(bea)], activePlayerId: 'p1' });
    expect(giftRecipients(state, 'p1')).toEqual([]);
  });
});

describe('strandedLossCopy', () => {
  it('names the player whose frozen hand cut the climbers off', () => {
    const state = makeState(
      {},
      { players: [atCrown({ ...alex, hand: [2] }), bea], activePlayerId: 'p2', deck: [21] },
    );
    expect(strandedLossCopy(state)).toBe(
      'The team is stranded. Alex waits at the Crown with a frozen hand, and the cards left in play cannot carry everyone else there.',
    );
  });

  it('says "frozen hands" when more than one held player holds cards', () => {
    const state = makeState(
      {},
      {
        players: [atCrown({ ...alex, hand: [2] }), bea, atCrown({ ...cy, hand: [3] })],
        activePlayerId: 'p2',
      },
    );
    expect(strandedLossCopy(state)).toBe(
      'The team is stranded. Alex and Cy wait at the Crown with frozen hands, and the cards left in play cannot carry everyone else there.',
    );
  });

  it('names only the held players who hold cards', () => {
    const state = makeState(
      {},
      {
        players: [atCrown({ ...alex, hand: [2] }), bea, atCrown({ ...cy, hand: [] })],
        activePlayerId: 'p2',
      },
    );
    expect(strandedLossCopy(state)).toContain('Alex waits at the Crown with a frozen hand');
  });

  it('keeps the plain line when the held hands are empty', () => {
    const state = makeState({}, { players: [atCrown({ ...alex, hand: [] }), bea] });
    expect(strandedLossCopy(state)).toBe('The team is stranded.');
  });

  it('keeps the plain line when nobody waits at the Crown', () => {
    expect(strandedLossCopy(makeState({}, { players: [alex, bea] }))).toBe('The team is stranded.');
  });
});
