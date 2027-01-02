import { isPathShortcut, pathByNumber, paths, sefirot } from '@/data';
import type { SefirahKey } from '@/data';
import { REQUIRED_ILLUMINATION_MARGIN } from '@/engine/endgame';
import { currentTrialPlayerId } from '@/engine/kether';
import { adjacentPaths, canTravelPath } from '@/engine/movement';
import { playableHand } from '@/engine/turn';
import type { GameState, PlayerState } from '@/engine/types';
import { MAX_ASSIST_REQUESTS, partitionPendingBurns } from '@/lib/turn-machine';
import type { TurnEvent } from '@/lib/turn-machine';

/**
 * Bot for the headless simulation (#374). Pure: `chooseAction` reads a
 * `GameState` and returns the one action the bot takes next. It never
 * applies the action — the runner does, through the public engine API.
 *
 * The bot only picks actions it believes are legal, so any rejection
 * the runner sees is a finding (a bot bug or an engine bug), not noise.
 *
 * Two policies:
 *   - `explorer` — clears every Sefirah before it steps into Kether.
 *   - `greedy`   — takes the shortest way to Kether and fights only the
 *                  encounters that stand on it.
 *
 * Both play the same simple encounter: stage the burns the rules
 * demand, give a card at Chesed, ask co-located allies to assist, and
 * after a failed roll pay for one retry before accepting the setback.
 */

export const BOT_POLICIES = ['explorer', 'greedy'] as const;
export type BotPolicy = (typeof BOT_POLICIES)[number];

export type BotAction =
  | { readonly kind: 'turn'; readonly event: TurnEvent }
  | { readonly kind: 'kether-trial-resolve'; readonly playerId: string }
  | {
      readonly kind: 'kether-close-stage-spark';
      readonly playerId: string;
      readonly sefirah: SefirahKey;
    }
  | { readonly kind: 'kether-confirm'; readonly playerId: string };

/** Retries the bot pays for after a failed roll, per encounter. */
const MAX_RETRIES = 1;

/** Sefirot whose `prep-confirm` demands a staged card-burn. */
const BURN_GATED: ReadonlySet<SefirahKey> = new Set(['gevurah', 'tiferet', 'binah']);

const CHECK_SEFIROT: readonly SefirahKey[] = sefirot
  .filter((s) => s.challenge.kind === 'check')
  .map((s) => s.key);

const SEFIRAH_NUMBER = new Map<SefirahKey, number>(sefirot.map((s) => [s.key, s.number]));

function turn(event: TurnEvent): BotAction {
  return { kind: 'turn', event };
}

function otherEnd(pathNumber: number, from: SefirahKey): SefirahKey {
  const path = pathByNumber(pathNumber);
  return path.from === from ? path.to : path.from;
}

/**
 * Cards still in play: the deck, the discard pile and every hand that
 * is not frozen. A player waiting at Kether is held — their hand can
 * neither be played nor given — so a card only they hold opens no path
 * for anyone (the deadlock in #376).
 */
function cardsInPlay(state: GameState): ReadonlySet<number> {
  const cards = new Set<number>([...state.deck, ...state.discardPile]);
  for (const player of state.players) {
    if (player.position === 'kether') continue;
    for (const card of player.hand) cards.add(card);
  }
  return cards;
}

/**
 * Steps from every Sefirah to `target`, over the paths whose card is
 * still in play. A Sefirah missing from the result cannot reach the
 * target. With `avoidKether`, Kether is not walked through — stepping
 * in holds the player there.
 */
function distancesTo(
  target: SefirahKey,
  avoidKether: boolean,
  inPlay: ReadonlySet<number>,
): ReadonlyMap<SefirahKey, number> {
  const dist = new Map<SefirahKey, number>([[target, 0]]);
  const queue: SefirahKey[] = [target];
  while (queue.length > 0) {
    const node = queue.shift();
    if (node === undefined) break;
    const here = dist.get(node) ?? 0;
    for (const path of paths) {
      if (!inPlay.has(path.arcanumNumber)) continue;
      const next = path.from === node ? path.to : path.to === node ? path.from : undefined;
      if (next === undefined || dist.has(next)) continue;
      if (avoidKether && next === 'kether') continue;
      dist.set(next, here + 1);
      queue.push(next);
    }
  }
  return dist;
}

/** Paths the active player can travel right now (card held, no Shell block). */
function travelablePaths(state: GameState, player: PlayerState): readonly number[] {
  return adjacentPaths(state, player.id).filter((n) => canTravelPath(state, player.id, n).ok);
}

/**
 * The Sefirot the player walks toward, nearest first. Greedy: Kether.
 * Explorer: every Sefirah it has not cleared and can still reach (the
 * lower one on a tie), then Kether once none is left. The Sefirah the
 * player stands on is left out: a failed encounter is re-entered only
 * by leaving and coming back.
 */
function pickTargets(
  player: PlayerState,
  policy: BotPolicy,
  inPlay: ReadonlySet<number>,
): readonly SefirahKey[] {
  if (policy === 'greedy') return ['kether'];
  const fromHere = distancesTo(player.position, true, inPlay);
  const reachable = CHECK_SEFIROT.filter(
    (key) => !player.clearedSefirot.has(key) && fromHere.has(key),
  );
  if (reachable.length === 0) return ['kether'];
  return reachable
    .filter((key) => key !== player.position)
    .sort((a, b) => {
      const da = fromHere.get(a) ?? Infinity;
      const db = fromHere.get(b) ?? Infinity;
      if (da !== db) return da - db;
      return (SEFIRAH_NUMBER.get(b) ?? 0) - (SEFIRAH_NUMBER.get(a) ?? 0);
    });
}

/**
 * Paths from the player's position that bring it closer to a target,
 * best first: all the steps toward the nearest target, then those
 * toward the next. Distance counts only paths whose card is still in
 * play; whether the player holds the card is `pickMove`'s business. An
 * explorer never steps into Kether early — it would be held there.
 */
function usefulPaths(state: GameState, player: PlayerState, policy: BotPolicy): readonly number[] {
  const inPlay = cardsInPlay(state);
  const fromHere = paths.filter(
    (p) => inPlay.has(p.arcanumNumber) && (p.from === player.position || p.to === player.position),
  );
  let targets = pickTargets(player, policy, inPlay);
  if (targets.length === 0) {
    // Only the Sefirah underfoot is left: any step out, to come back in.
    const stepsOut = fromHere
      .filter((p) => otherEnd(p.number, player.position) !== 'kether')
      .map((p) => p.number);
    if (stepsOut.length > 0) return stepsOut;
    // No way out but up: give the encounter up and go to Kether.
    targets = ['kether'];
  }
  const useful: number[] = [];
  for (const target of targets) {
    const intoKether = target === 'kether';
    const dist = distancesTo(target, !intoKether, inPlay);
    const here = dist.get(player.position) ?? Infinity;
    const closer = fromHere
      .map((p) => ({ n: p.number, d: dist.get(otherEnd(p.number, player.position)) ?? Infinity }))
      .filter(({ n, d }) => d < here && (intoKether || otherEnd(n, player.position) !== 'kether'))
      .sort((a, b) => a.d - b.d || a.n - b.n);
    for (const { n } of closer) {
      if (!useful.includes(n)) useful.push(n);
    }
  }
  return useful;
}

/** The path to play now, or `undefined` when no held card helps. */
function pickMove(state: GameState, player: PlayerState, policy: BotPolicy): number | undefined {
  const playable = new Set(travelablePaths(state, player));
  return usefulPaths(state, player, policy).find((n) => playable.has(n));
}

/**
 * The card the bot can best spare: the oldest one that opens no useful
 * path from here, else the oldest. Oldest-first keeps cards moving
 * through the deck instead of sitting in a hand that cannot use them.
 */
function spareCard(
  state: GameState,
  player: PlayerState,
  policy: BotPolicy,
  hand: readonly number[],
): number | undefined {
  const wanted = new Set(
    usefulPaths(state, player, policy).map((n) => pathByNumber(n).arcanumNumber),
  );
  return hand.find((card) => !wanted.has(card)) ?? hand[0];
}

/** `hand` minus one copy of each card in `taken`. */
function without(hand: readonly number[], taken: readonly number[]): readonly number[] {
  const rest = [...hand];
  for (const card of taken) {
    const idx = rest.indexOf(card);
    if (idx >= 0) rest.splice(idx, 1);
  }
  return rest;
}

function chooseMovePhase(state: GameState, player: PlayerState, policy: BotPolicy): BotAction {
  if ((state.pendingDiscard?.count ?? 0) > 0) {
    const card = spareCard(state, player, policy, player.hand);
    if (card !== undefined) return turn({ kind: 'discard', arcanum: card });
  }
  // `end` outside the closed ritual is a legacy phase: only End Turn leaves it.
  if (state.phase === 'end') return turn({ kind: 'end-turn' });
  const pathNumber = pickMove(state, player, policy);
  if (pathNumber !== undefined) return turn({ kind: 'move', pathNumber });
  if (state.meditatedThisTurn !== true) return turn({ kind: 'meditate' });
  return turn({ kind: 'end-turn' });
}

function choosePrep(state: GameState, player: PlayerState, policy: BotPolicy): BotAction {
  const sefirah = state.encounter?.sefirah ?? player.position;
  const pending = state.pendingModifiers;
  const { cardsToConsume, sparksToConsume } = partitionPendingBurns(state, player);
  // Burns and gifts come from the playable hand: a card a setback
  // returned this turn is locked until the next one (#347).
  const playable = playableHand(state, player);
  const free = without(
    without(playable, cardsToConsume),
    pending.giftCards.map((g) => g.arcanum),
  );

  // 1. Burns the rules demand: the gate at Gevurah / Tiferet / Binah,
  //    and a new burn for every retry (#345).
  const isRetry = (state.encounter?.retryCount ?? 0) > 0;
  const gateUnmet =
    BURN_GATED.has(sefirah) && playable.length > 0 && pending.cardBurns.length === 0;
  const retryUnpaid = isRetry && cardsToConsume.length === 0 && sparksToConsume.length === 0;
  if (gateUnmet || retryUnpaid) {
    const card = spareCard(state, player, policy, free);
    if (card !== undefined) {
      return turn({ kind: 'prep-add-modifier', modifier: { kind: 'card-burn', arcanum: card } });
    }
    const spark = [...player.sparksHeld].find(
      (s) => !pending.sparkBurns.some((b) => b.sourcePlayerId === player.id && b.sefirah === s),
    );
    if (spark !== undefined) {
      return turn({
        kind: 'prep-add-modifier',
        modifier: { kind: 'spark-burn', sefirah: spark, sourcePlayerId: player.id },
      });
    }
  }

  // 2. Chesed: give one card away, or the failure counts as hoarding.
  //    A player held at Kether cannot receive: their hand is frozen.
  const ally = state.players.find((p) => p.id !== player.id && p.position !== 'kether');
  if (
    sefirah === 'chesed' &&
    ally !== undefined &&
    state.shells.chesed !== 'active' &&
    pending.giftCards.length === 0
  ) {
    const gift = spareCard(state, player, policy, free);
    if (gift !== undefined) {
      return turn({
        kind: 'prep-add-modifier',
        modifier: { kind: 'gift-card', arcanum: gift, recipientId: ally.id },
      });
    }
  }

  // 3. Allies standing here assist (not at Binah, which is faced alone).
  if (sefirah !== 'binah' && pending.assistRequests.length < MAX_ASSIST_REQUESTS) {
    const helper = state.players.find(
      (p) =>
        p.id !== player.id &&
        p.position === player.position &&
        !pending.assistRequests.includes(p.id),
    );
    if (helper !== undefined) {
      return turn({
        kind: 'prep-add-modifier',
        modifier: { kind: 'assist-request', allyId: helper.id },
      });
    }
  }

  return turn({ kind: 'prep-confirm', sefirah });
}

function chooseReact(state: GameState, player: PlayerState): BotAction {
  if (state.lastOutcome?.pass === true) return turn({ kind: 'react-continue' });
  const encounter = state.encounter;
  const canPayRetry = playableHand(state, player).length > 0 || player.sparksHeld.size > 0;
  if (
    encounter !== undefined &&
    encounter.hoardingFail !== true &&
    encounter.retryCount < MAX_RETRIES &&
    canPayRetry
  ) {
    return turn({ kind: 'react-retry' });
  }
  return turn({
    kind: 'accept-setback',
    sefirah: encounter?.sefirah ?? player.position,
    shortcut:
      player.lastArrivalPathNumber !== undefined && isPathShortcut(player.lastArrivalPathNumber),
  });
}

/**
 * Final Threshold. Trial: each player rolls in turn, Sparks kept back.
 * Close: Sparks are spent one by one until Illumination clears
 * Separation by the required margin (each spent Spark is +1), then the
 * ritual is confirmed whether or not the margin was reached.
 */
function chooseKether(state: GameState): BotAction {
  const trialPlayerId = currentTrialPlayerId(state);
  if (trialPlayerId !== null) return { kind: 'kether-trial-resolve', playerId: trialPlayerId };
  const staged = state.ketherRitual?.stagedClosureSparks ?? [];
  const shortBy =
    state.separation + REQUIRED_ILLUMINATION_MARGIN - (state.illumination + staged.length);
  if (shortBy > 0) {
    for (const player of state.players) {
      for (const sefirah of player.sparksHeld) {
        const alreadyStaged = staged.some((s) => s.playerId === player.id && s.sefirah === sefirah);
        if (!alreadyStaged)
          return { kind: 'kether-close-stage-spark', playerId: player.id, sefirah };
      }
    }
  }
  return { kind: 'kether-confirm', playerId: state.activePlayerId };
}

export function chooseAction(state: GameState, policy: BotPolicy): BotAction {
  if (state.phase === 'kether') return chooseKether(state);
  const player = state.players.find((p) => p.id === state.activePlayerId);
  if (player === undefined) {
    throw new Error(`simulation bot: active player "${state.activePlayerId}" is not seated`);
  }
  if (state.phase === 'challenge') {
    return state.challengeSubPhase === 'react'
      ? chooseReact(state, player)
      : choosePrep(state, player, policy);
  }
  return chooseMovePhase(state, player, policy);
}
