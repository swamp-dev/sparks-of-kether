import { describe, expect, it } from 'vitest';
import { moveGiftMark, pruneGiftMarks, recordGift } from '../gifts';
import { makePlayer, makeState } from '@/test/fixtures';

// #356 — the two bounds on gift Illumination (`design/mechanics.md`
// § Gifts). `recordGift` runs after the hands have changed, so each
// fixture shows the hands as they are once the card has moved.

function twoPlayers(
  giver: Parameters<typeof makePlayer>[0],
  recipient: Parameters<typeof makePlayer>[0],
) {
  return makeState(
    {},
    { players: [makePlayer({ id: 'p1', ...giver }), makePlayer({ id: 'p2', ...recipient })] },
  );
}

describe('recordGift (#356)', () => {
  it('rewards the first gift a player makes in a turn', () => {
    const state = twoPlayers({ hand: [2] }, { hand: [1] });
    const next = recordGift(state, { fromPlayerId: 'p1', toPlayerId: 'p2', arcanumNumber: 1 });
    expect(next.illumination).toBe(1);
    expect(next.giftersThisTurn).toEqual(['p1']);
  });

  it('gives nothing for a later gift by the same player in the same turn', () => {
    const state = { ...twoPlayers({ hand: [] }, { hand: [1, 2] }), giftersThisTurn: ['p1'] };
    const next = recordGift(state, { fromPlayerId: 'p1', toPlayerId: 'p2', arcanumNumber: 2 });
    expect(next.illumination).toBe(0);
    expect(next.giftersThisTurn).toEqual(['p1']);
  });

  it('counts the first gift per giver, not per turn', () => {
    const state = { ...twoPlayers({ hand: [1] }, { hand: [] }), giftersThisTurn: ['p1'] };
    const next = recordGift(state, { fromPlayerId: 'p2', toPlayerId: 'p1', arcanumNumber: 1 });
    expect(next.illumination).toBe(1);
    expect(next.giftersThisTurn).toEqual(['p1', 'p2']);
  });

  it('marks the card as a gift in the recipient hand', () => {
    const state = twoPlayers({ hand: [] }, { hand: [1] });
    const next = recordGift(state, { fromPlayerId: 'p1', toPlayerId: 'p2', arcanumNumber: 1 });
    expect(next.players[1]?.giftedCards).toEqual([1]);
    expect(next.players[0]?.giftedCards ?? []).toEqual([]);
  });

  it('gives nothing when the card was itself received as a gift', () => {
    const state = twoPlayers({ hand: [], giftedCards: [1] }, { hand: [1] });
    const next = recordGift(state, { fromPlayerId: 'p1', toPlayerId: 'p2', arcanumNumber: 1 });
    expect(next.illumination).toBe(0);
    // The mark travels with the card.
    expect(next.players[0]?.giftedCards).toEqual([]);
    expect(next.players[1]?.giftedCards).toEqual([1]);
  });

  it('a regift still uses up the turn’s rewarded gift', () => {
    const state = twoPlayers({ hand: [4], giftedCards: [1] }, { hand: [1] });
    const regifted = recordGift(state, { fromPlayerId: 'p1', toPlayerId: 'p2', arcanumNumber: 1 });
    const second = recordGift(
      { ...regifted, players: [makePlayer({ id: 'p1', hand: [] }), regifted.players[1]!] },
      { fromPlayerId: 'p1', toPlayerId: 'p2', arcanumNumber: 4 },
    );
    expect(second.illumination).toBe(0);
  });
});

describe('moveGiftMark (#356)', () => {
  it('removes one mark per gifted copy, so a second copy the giver drew is not a regift', () => {
    const players = [
      makePlayer({ id: 'p1', hand: [1], giftedCards: [1] }),
      makePlayer({ id: 'p2', hand: [1] }),
    ];
    const first = moveGiftMark(players, 'p1', 'p2', 1);
    expect(first.regift).toBe(true);
    const second = moveGiftMark(first.players, 'p1', 'p2', 1);
    expect(second.regift).toBe(false);
    expect(second.players[1]?.giftedCards).toEqual([1, 1]);
  });
});

describe('pruneGiftMarks (#356)', () => {
  it('drops the mark of a gifted card that has left the hand', () => {
    const players = [makePlayer({ id: 'p1', hand: [2, 3], giftedCards: [1, 2] })];
    expect(pruneGiftMarks(players)[0]?.giftedCards).toEqual([2]);
  });

  it('keeps one mark per copy still in hand', () => {
    const players = [makePlayer({ id: 'p1', hand: [1], giftedCards: [1, 1] })];
    expect(pruneGiftMarks(players)[0]?.giftedCards).toEqual([1]);
  });

  it('returns the same array when nothing changes', () => {
    const players = [
      makePlayer({ id: 'p1', hand: [1], giftedCards: [1] }),
      makePlayer({ id: 'p2', hand: [2] }),
    ];
    expect(pruneGiftMarks(players)).toBe(players);
  });
});
