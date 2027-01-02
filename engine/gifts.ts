import { applyEvent } from './counters';
import type { GameState, PlayerState } from './types';

/**
 * #356 — the bounds on gift Illumination (`design/mechanics.md`
 * § Gifts). A gift always moves the card; it raises Illumination only
 * when both hold:
 *
 *   1. it is the first gift the giver makes this turn
 *      (`GameState.giftersThisTurn`), and
 *   2. the card was not itself received as a gift
 *      (`PlayerState.giftedCards`).
 *
 * Without (1) a player gains one Illumination per card in hand each
 * turn; without (2) two players pass one card back and forth for +1 a
 * turn, for ever.
 *
 * The functions here do the bookkeeping only. The caller moves the
 * card between the two hands.
 */

function withoutOne(cards: readonly number[], arcanum: number): readonly number[] {
  const idx = cards.indexOf(arcanum);
  return idx < 0 ? cards : [...cards.slice(0, idx), ...cards.slice(idx + 1)];
}

/**
 * Move the gift mark with a card that goes from one hand to another.
 * `regift` is true when the giver held a mark for that arcanum: the
 * card had come to them as a gift. When the giver holds a marked copy
 * and a copy of their own, the marked copy is the one that goes first.
 */
export function moveGiftMark(
  players: readonly PlayerState[],
  fromPlayerId: string,
  toPlayerId: string,
  arcanumNumber: number,
): { readonly players: readonly PlayerState[]; readonly regift: boolean } {
  const giver = players.find((p) => p.id === fromPlayerId);
  const regift = (giver?.giftedCards ?? []).includes(arcanumNumber);
  const next = players.map((p) => {
    if (p.id === fromPlayerId && regift) {
      return { ...p, giftedCards: withoutOne(p.giftedCards ?? [], arcanumNumber) };
    }
    if (p.id === toPlayerId) {
      return { ...p, giftedCards: [...(p.giftedCards ?? []), arcanumNumber] };
    }
    return p;
  });
  return { players: next, regift };
}

/**
 * Record a gift whose card has already changed hands: move the gift
 * mark, note the giver in `giftersThisTurn`, and emit `card-gifted`,
 * rewarded or not by the two bounds above. A regift still counts as
 * the giver's first gift of the turn.
 */
export function recordGift(
  state: GameState,
  gift: {
    readonly fromPlayerId: string;
    readonly toPlayerId: string;
    readonly arcanumNumber: number;
  },
): GameState {
  const gifters = state.giftersThisTurn ?? [];
  const firstThisTurn = !gifters.includes(gift.fromPlayerId);
  const { players, regift } = moveGiftMark(
    state.players,
    gift.fromPlayerId,
    gift.toPlayerId,
    gift.arcanumNumber,
  );
  return applyEvent(
    {
      ...state,
      players,
      giftersThisTurn: firstThisTurn ? [...gifters, gift.fromPlayerId] : gifters,
    },
    { kind: 'card-gifted', ...gift, rewarded: firstThisTurn && !regift },
  );
}

/**
 * Drop the gift marks of cards that are no longer in the hand (burned,
 * played or discarded), keeping at most one mark per copy held. Runs
 * at seat rotation, not at each burn or discard site. One case slips
 * through: a marked card leaves the hand and a copy of the same
 * Arcanum comes back before the turn ends (a Meditate draw, a Yesod
 * recovery). The mark then stays on that copy. That only ever
 * withholds a reward; it cannot grant one. Returns the same array when
 * nothing changes.
 */
export function pruneGiftMarks(players: readonly PlayerState[]): readonly PlayerState[] {
  let changed = false;
  const next = players.map((p) => {
    const marks = p.giftedCards;
    if (marks === undefined || marks.length === 0) return p;
    let unmatched: readonly number[] = p.hand;
    const kept = marks.filter((arcanum) => {
      if (!unmatched.includes(arcanum)) return false;
      unmatched = withoutOne(unmatched, arcanum);
      return true;
    });
    if (kept.length === marks.length) return p;
    changed = true;
    return { ...p, giftedCards: kept };
  });
  return changed ? next : players;
}
