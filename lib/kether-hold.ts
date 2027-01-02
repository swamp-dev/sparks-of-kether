import { isKetherHeld } from '@/engine/kether';
import type { GameState, PlayerState } from '@/engine/types';

/**
 * Read-only views of the pre-ritual hold (`design/final-threshold.md`
 * § 2.1) for the play surface (#349). A player who reaches Kether before
 * the rest of the team is held: skipped in rotation, hand frozen. The
 * engine owns the rule (`isKetherHeld`); these helpers only describe it.
 */

/** The players who wait at Kether for the rest of the team, in seat order. */
export function ketherHeldPlayers(state: GameState): readonly PlayerState[] {
  return state.players.filter((p) => isKetherHeld(state, p.id));
}

/** "Alex waits at the Crown" / "Alex, Bea and Cy wait at the Crown"; null for nobody. */
export function crownWaitingLine(names: readonly string[]): string | null {
  if (names.length === 0) return null;
  if (names.length === 1) return `${names[0]} waits at the Crown`;
  const head = names.slice(0, -1).join(', ');
  return `${head} and ${names[names.length - 1]} wait at the Crown`;
}

/**
 * The player who entered the hold between two snapshots, if any. The
 * last arrival opens the ritual instead, so it is not a hold arrival.
 */
export function newKetherArrival(prev: GameState, next: GameState): PlayerState | undefined {
  return next.players.find((p) => isKetherHeld(next, p.id) && !isKetherHeld(prev, p.id));
}

/** Allies who can receive a gift: not the giver, and not Kether-held (#376). */
export function giftRecipients(state: GameState, giverId: string): readonly PlayerState[] {
  return state.players.filter((p) => p.id !== giverId && !isKetherHeld(state, p.id));
}

/**
 * Loss-screen line for a `stranded` loss. While a player waits at
 * Kether with cards in hand, those cards are out of play
 * (`checkEndgame`, #376): name that as the cause.
 */
export function strandedLossCopy(state: GameState): string {
  // Only a held player who holds cards keeps any out of play.
  const frozen = ketherHeldPlayers(state).filter((p) => p.hand.length > 0);
  const line = crownWaitingLine(frozen.map((p) => p.name));
  if (line === null) return 'The team is stranded.';
  const hands = frozen.length === 1 ? 'a frozen hand' : 'frozen hands';
  return `The team is stranded. ${line} with ${hands}, and the cards left in play cannot carry everyone else there.`;
}
