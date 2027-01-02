'use client';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { arcanumByNumber, isPathShortcut, sefirahByKey, tryPathByNumber } from '@/data';
import { NODE_RADIUS, TREE_ROOT_SVG_SELECTOR, TREE_VIEW_W } from '@/data/tree-layout';
import type { SefirahKey } from '@/data';
import { TreeBoard } from '@/components/tree/TreeBoard';
import { Hand } from '@/components/hand/Hand';
import { DiscardGlyph } from '@/components/hand/DiscardGlyph';
import { StatSheet } from '@/components/player/StatSheet';
import { TeamMeters } from '@/components/meters/TeamMeters';
import { ShellStrip } from '@/components/shells/ShellStrip';
import { DiscardPile } from '@/components/game/DiscardPile';
import { DrawDeck } from '@/components/game/DrawDeck';
import { EncounterScreen } from '@/components/game/EncounterScreen';
import { ENCOUNTER_BACKDROP_CLASS, ENCOUNTER_DIALOG_CLASS } from './encounter-modal';
import { SefirahInfoPopover } from '@/components/game/SefirahInfoPopover';
import { SettingsButton } from '@/components/play/SettingsButton';
import { HestiaCompanionLine } from '@/components/game/HestiaCompanionLine';
import type { ChallengeContext, ChallengeResolution } from '@/lib/challenge-types';
import { FinalThresholdScreen } from '@/components/game/FinalThresholdScreen';
import { KetherCelebration } from '@/components/game/KetherCelebration';
import { JourneySummary } from '@/components/game/JourneySummary';
import { MEDITATE_DRAW } from '@/engine/draws';
import { isKetherHeld } from '@/engine/kether';
import { HAND_CAP } from '@/engine/setup';
import {
  crownWaitingLine,
  giftRecipients,
  ketherHeldPlayers,
  newKetherArrival,
  strandedLossCopy,
} from '@/lib/kether-hold';
import { isHoardingActive } from '@/engine/shells';
import { playableHand } from '@/engine/turn';
import { isHandVisible } from '@/components/hand/visibility';
import { useTurn, type DispatchClientAction, type TurnPhase } from '@/lib/use-turn';
import { getSupabaseBrowserClient } from '@/lib/supabase';
import { useSound } from '@/lib/sound/useSound';
import { useMusic } from '@/lib/music/useMusic';
import { usePantheon } from '@/lib/settings/pantheon';
import { usePeerEvents } from '@/lib/use-peer-events';
import { TurnBanner } from '@/components/game/TurnBanner';
import { KetherArrivalBanner } from '@/components/game/KetherArrivalBanner';
import { GameEventToast } from '@/components/game/GameEventToast';
import type { Rng } from '@/engine/rng';
import type { GameState, PlayerState } from '@/engine/types';
import { checkEndgame } from '@/engine/endgame';
import type { EndgameStatus } from '@/engine/endgame';
import { soulDoorDcDelta } from '@/engine/soul-door-bonus';
import { MobilePlaySurface } from './MobilePlaySurface';

/**
 * The loss screen's sentence for each loss reason the engine returns
 * (#405). Keyed by the engine's own union, so a new reason fails the
 * typecheck until it has a sentence: no catch-all can mislabel a loss.
 */
const LOSS_COPY: Record<NonNullable<EndgameStatus['reason']>, (state: GameState) => string> = {
  'separation-overflow': () => 'Separation overflowed the Tree.',
  stranded: strandedLossCopy,
  'illumination-gap': () => 'Illumination did not rise far enough above Separation.',
};

/**
 * Top-level play surface. Composes every Phase 3 component around the
 * `useTurn` state machine. This is the integration that turns the
 * engine + UI library into something a human can actually play.
 *
 * Hot-seat by default; multiplayer when the optional `roomCode` prop
 * is supplied (#278). The roomCode flips the rendered EncounterScreen
 * into multiplayer mode so each staged modifier dispatches a per-step
 * `prep-add-modifier` event over the wire (design § 7).
 *
 * Single-screen orchestrator:
 *   - Tree (current player's valid moves highlighted)
 *   - Hand (visibility-aware, owner sees own; others by upper-Tree rule)
 *   - StatSheet for the active player (active stat highlighted during a check)
 *   - TeamMeters (Illumination / Separation / pillar streak)
 *   - ShellStrip (active Shells full-size; dormant/banished compact strip)
 *   - EncounterScreen opens automatically when the active player arrives at
 *     an uncleared `'check'`-kind Sefirah (replaces the prior ChallengeModal
 *     in #228; ChallengeModal stays alive for `/demo/challenge` only).
 *   - FinalThresholdScreen (K3 of #285) takes over when phase ===
 *     'kether' (the engine's all-at-Kether trigger from #344). Held
 *     seats — players already at Kether but waiting for the team —
 *     also route through FinalThresholdScreen for the pre-ritual hold
 *     view (per `design/final-threshold.md` § 2.1).
 *
 * The orchestrator does not own GameState authoritatively — `useTurn`
 * exposes a `setState` hook for server pushes (Phase 5). For now the
 * hook owns local state.
 */

interface PlayScreenProps {
  readonly initialState: GameState;
  readonly rng: Rng;
  readonly className?: string;
  /**
   * Multiplayer room code. When set, this PlayScreen instance is
   * embedded in a Supabase-backed room and the rendered
   * `EncounterScreen` flips its `mode` to `'multiplayer'` — each
   * staged modifier dispatches a `prep-add-modifier` /
   * `prep-remove-modifier` event through `useTurn` so allies see
   * staging in real time (design/encounter-prep-phase.md § 7).
   *
   * When absent, mode defaults to `'hot-seat'` and the hot-seat
   * `submitChallenge` wrapper synthesizes burns at Roll time. The
   * code itself is currently only used as a presence signal — no
   * data-fetching is wired here yet; the upstream caller (e.g. a
   * future `/rooms/[code]/play` route) is responsible for plumbing
   * room state into `initialState`. The full real-Realtime e2e is
   * blocked on #325 (joinRoom RLS fix) and a `/rooms/[code]/play`
   * route landing.
   */
  readonly roomCode?: string;
  /**
   * The authenticated viewer's player ID. Undefined in hot-seat
   * mode (all seats share one screen). In multiplayer, each client
   * passes its own ID so the screen shows only that player's hand
   * and disables actions when it is not their turn.
   */
  readonly currentPlayerId?: string;
  /**
   * Latest game snapshot pushed from the server via Supabase Realtime.
   * When this prop changes, the local `useTurn` snapshot is replaced with
   * the server's canonical state so non-active players see turn advances
   * in real time. Undefined in hot-seat mode (no server sync needed).
   *
   * Uses the `replace-state` event in the turn machine, which was built
   * exactly for this out-of-band server-push scenario.
   */
  readonly remoteState?: GameState;
  /**
   * Called when the player confirms leaving the game. When provided,
   * a "Leave Game" affordance with inline confirmation appears in the
   * Settings popover. Should be provided on all active play surfaces —
   * hot-seat passes `() => router.push('/')`, multiplayer passes the
   * handleLeave handler.
   */
  readonly onQuit?: () => void;
}

type GiftStep =
  | { readonly kind: 'pick-card' }
  | { readonly kind: 'pick-recipient'; readonly arcanum: number }
  | { readonly kind: 'over-cap'; readonly arcanum: number; readonly recipientId: string }
  | { readonly kind: 'refuse-warning'; readonly arcanum: number; readonly recipientId: string };

/**
 * Delay before the orchestrator auto-advances from `'end'` phase to
 * the next player's turn (#131). 1500ms is long enough for a player
 * to glance at the result and short enough that it doesn't feel
 * like a stall. Manual End Turn clicks override / cancel the timer.
 *
 * Exported so tests can reference the canonical value rather than
 * hardcoding `1500` in two places.
 */
export const AUTO_ADVANCE_DELAY_MS = 1500;

/**
 * #357: how long End turn stays unavailable after the seat changes.
 * End turn is open from the first moment of a turn, in the spot the
 * last player just pressed, so a double-click or a click that lands
 * as the auto-advance fires would pass the next player's turn too.
 * Long enough to swallow those, short enough not to be felt.
 */
export const END_TURN_GUARD_MS = 600;

export function PlayScreen({
  initialState,
  rng,
  className,
  roomCode,
  currentPlayerId,
  remoteState,
  onQuit,
}: PlayScreenProps): JSX.Element {
  // Fire-and-forget API dispatch. Only active in multiplayer (roomCode set).
  // Each ClientAction is POSTed to the events route so the server writes the
  // new snapshot and Supabase Realtime broadcasts to all other clients.
  const dispatchClientAction = useCallback<DispatchClientAction>(
    (action) => {
      if (roomCode === undefined) return;
      void (async () => {
        try {
          const client = getSupabaseBrowserClient();
          const { data: session } = await client.auth.getSession();
          const token = session.session?.access_token;
          if (!token) return;
          const res = await fetch(`/api/rooms/${roomCode}/events`, {
            method: 'POST',
            headers: {
              authorization: `Bearer ${token}`,
              'content-type': 'application/json',
            },
            body: JSON.stringify(action),
          });
          if (!res.ok) {
            console.error('[dispatch] action rejected:', res.status, action.kind);
          }
        } catch (err) {
          console.error('[dispatch] action network error:', err);
        }
      })();
    },
    [roomCode],
  );

  const turn = useTurn({
    initialState,
    rng,
    ...(roomCode !== undefined && currentPlayerId !== undefined
      ? { dispatchClientAction, selfPlayerId: currentPlayerId }
      : {}),
  });
  const [selectedCard, setSelectedCard] = useState<number | undefined>(undefined);
  // #405: separate hover state, so path-light fires on card hover/focus
  // BEFORE the player commits to a click. Hovered takes precedence over
  // selected when both are set; clearing hover (mouseleave/blur) falls
  // back to the selected card so a clicked-then-mouse-moved-away card
  // still keeps the Tree lit. Across all phases except `'challenge'` —
  // the Tree should not compete with movement-resolution animation.
  const [hoveredCard, setHoveredCard] = useState<number | undefined>(undefined);
  // #412: arcanum currently being dragged from the hand. Drives the
  // Tree's `highlightedCard` while the gesture is live (so the
  // matching path lights up under the finger before the drop
  // commits). Cleared on drop or cancel.
  const [draggingCard, setDraggingCard] = useState<number | undefined>(undefined);
  // #412: aria-live announcement for invalid drag-to-play attempts.
  // Sighted players see the card snap back; AT users hear it. Empty
  // string between announcements so re-attempts re-announce.
  const [dragAnnouncement, setDragAnnouncement] = useState('');
  // #405: clear both card-state values when the turn rotates. Without
  // this, the new player's Tree would open with a stale highlight from
  // the previous player's hovered/selected card and self-heal only on
  // their first interaction.
  useEffect(() => {
    setSelectedCard(undefined);
    setHoveredCard(undefined);
    setDraggingCard(undefined);
  }, [turn.activePlayerIndex]);
  // #384: in-game Sefirah info popover. The Tree's `onSefirahClick`
  // sets this; the popover renders an overlay with name / Hebrew /
  // meaning / stat / soul-door indicator and a "Read more in Codex"
  // link that opens in a new tab so reading the full Codex page
  // doesn't lose game state. Closed via the X button, the backdrop,
  // or Escape.
  const [openSefirah, setOpenSefirah] = useState<SefirahKey | undefined>(undefined);
  const [showMeditateConfirm, setShowMeditateConfirm] = useState(false);
  const [giftStep, setGiftStep] = useState<GiftStep | null>(null);
  // Tracks whether the KetherCelebration "Continue" has been clicked.
  // When true, the win path advances to JourneySummary.
  const [celebrationDone, setCelebrationDone] = useState(false);
  // #299: show full-screen TurnBanner when the turn rotates to the
  // local player. Reset on each activePlayerId transition.
  const [showTurnBanner, setShowTurnBanner] = useState(false);
  const prevActivePlayerIdRef = useRef<string | undefined>(undefined);
  // Stable ref so TurnBanner's useEffect deps don't reset the timer
  // on every PlayScreen re-render (e.g. Realtime pushes in multiplayer).
  const handleDismissTurnBanner = useCallback(() => setShowTurnBanner(false), []);
  // #349: hot-seat arrival moment. Set when a player steps into the
  // pre-ritual hold; cleared when they pass the device on.
  const [ketherArrival, setKetherArrival] = useState<{
    readonly playerName: string;
    readonly nextPlayerName: string;
  } | null>(null);
  const prevStateRef = useRef<GameState | null>(null);

  // #15: mobile tab pattern. SSR-safe — starts false (desktop) so server
  // render and first client paint match; flips to real viewport after mount.
  const [isMobile, setIsMobile] = useState(false);
  const [mobileView, setMobileView] = useState<'tree' | 'hand'>('tree');
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia('(max-width: 767px)');
    setIsMobile(mql.matches);
    const handler = (e: MediaQueryListEvent): void => setIsMobile(e.matches);
    mql.addEventListener('change', handler);
    return () => mql.removeEventListener('change', handler);
  }, []);

  // #321: sound wiring. The Meters and ShellPanel below already
  // expose state-change callbacks (`onIlluminationIncrease`,
  // `onShellAwakened`, etc.) — we route those into `playSound`
  // directly. For events that don't yet have callbacks (Spark
  // collected on challenge pass, card drawn) we watch derived state
  // here. Keeping the calls at the orchestrator level avoids
  // sprinkling sound logic through pure-display components.
  const { playSound } = useSound();
  // Watch the active player's sparksHeld and hand sizes. A net
  // increase fires the appropriate cue. Edge case: rotating to a
  // different active player (size difference is incidental, not a
  // gameplay event) — we key the watcher on activePlayerIndex so
  // a turn-change resets the baseline. Without that gate, every
  // hot-seat rotation would fire spurious cues.
  const turnIndex = turn.activePlayerIndex;
  const activeForSound = turn.state.players[turnIndex];
  const sparksCount = activeForSound?.sparksHeld.size ?? 0;
  const handCount = activeForSound?.hand.length ?? 0;
  // Refs seed to the current count on first render so the initial
  // mount NEVER fires a spurious cue — fresh-game start at 0 sparks /
  // 0 cards is the common case, but if a future fixture seeds players
  // with non-zero state, this still does the right thing (no chime
  // for the seed values; only growth from this point onward fires).
  const prevSparksRef = useRef(sparksCount);
  const prevHandRef = useRef(handCount);
  const prevTurnIndexRef = useRef(turnIndex);
  useEffect(() => {
    if (prevTurnIndexRef.current !== turnIndex) {
      // Turn rotated — reset baselines without firing cues.
      prevTurnIndexRef.current = turnIndex;
      prevSparksRef.current = sparksCount;
      prevHandRef.current = handCount;
      return;
    }
    if (sparksCount > prevSparksRef.current) {
      playSound('spark-collected');
    }
    if (handCount > prevHandRef.current) {
      // Card drawn — only the active-turn Meditate is a player-initiated
      // draw that warrants the chime. The start-of-turn refill (#502)
      // happens at seat rotation, which the early-return above resets
      // baselines for without firing any cue — that's intentional: the
      // new active player didn't *do* anything to draw, the cards just
      // appear at turn start, and chiming on every seat rotation would
      // be noisy. Future hand-growing effects (e.g. a Spark ability
      // that returns a played card) are *not* draws and should not fire
      // this chime; the `meditatedThisTurn` gate excludes them.
      // Throttle inside `useSound` keeps a multi-card Meditate to one
      // chime.
      if (turn.state.meditatedThisTurn === true) {
        playSound('card-drawn');
      }
    }
    prevSparksRef.current = sparksCount;
    prevHandRef.current = handCount;
  }, [turnIndex, sparksCount, handCount, turn.state.meditatedThisTurn, playSound]);

  // #131: hot-seat cadence — once the active player lands in `'end'`
  // phase, schedule an auto-advance to the next turn after a short
  // delay. Without this the player has to click End Turn explicitly,
  // which is friction in a single-device session. Manual click still
  // works (the timer is cleared when the phase changes off `'end'`,
  // including via the explicit endTurn). No auto-advance during
  // `'challenge'` — that path requires player input by design.
  //
  // #291: also no auto-advance while pendingDiscard.count > 0 — the
  // engine's endTurn would refuse anyway, but the explicit gate
  // here keeps the timer from re-arming on every discard click as
  // the count decrements. The DiscardPrompt is interactive and
  // already gates the cadence; let the player drive.
  //
  // #503: Meditate from `'move'` stays in `'move'`, so the timer
  // only fires when the player reaches `'end'` via an actual Move or
  // Challenge. #287: Meditate from `'end'` (after playing a path) is
  // now allowed; when it fires, `meditatedThisTurn` flips true and the
  // timer must NOT auto-advance — the player should click End Turn
  // explicitly to confirm they're done reviewing their new cards.
  //
  // Stable callback ref: `turn.endTurn` is `useCallback` but its dep
  // list includes the engine snapshot, so the function reference
  // changes on every state update. If we depended on it directly the
  // timer would re-arm on every unrelated render — fine in test but
  // not under Phase-5 Supabase realtime pushes. Mirror the latest
  // `endTurn` into a ref via `useLayoutEffect` and only depend on
  // `turn.phase` so the timer arms once per `'end'` transition.
  const endTurnRef = useRef(turn.endTurn);
  useLayoutEffect(() => {
    endTurnRef.current = turn.endTurn;
  });

  // Sync Realtime-pushed server state into the local turn machine.
  // `remoteState` changes whenever `useRoomState` receives a Postgres
  // UPDATE from Supabase — i.e. after any player's action is committed.
  // Non-active-player clients have no local mutations so this is always
  // safe to apply. The active player's local optimistic snapshot and the
  // server's canonical result are produced by the same deterministic RNG
  // seed, so overwriting is also safe for them.
  //
  // Stable-ref pattern mirrors endTurnRef above: `turn.setState` changes
  // reference on every snapshot update; depending on it in the effect
  // deps would cause spurious re-fires on every unrelated state change.
  const setRemoteStateRef = useRef(turn.setState);
  useLayoutEffect(() => {
    setRemoteStateRef.current = turn.setState;
  });
  useEffect(() => {
    if (remoteState === undefined) return;
    setRemoteStateRef.current(remoteState);
  }, [remoteState]);
  const pendingDiscardCount = turn.state.pendingDiscard?.count ?? 0;
  // Derived as a string primitive so the auto-advance effect dep is stable
  // across Realtime pushes that produce new players array references.
  const activePlayerId = turn.state.players[turn.activePlayerIndex]?.id;
  useEffect(() => {
    if (turn.phase !== 'end') return undefined;
    if (pendingDiscardCount > 0) return undefined;
    // #287: suppress auto-advance when the player just meditated from 'end' phase
    // (lastAction is undefined after end-phase meditate). If meditatedThisTurn is
    // true but lastAction is set (move-phase meditate then path to cleared sefirah),
    // auto-advance fires normally — the player already saw their cards.
    if (turn.state.meditatedThisTurn === true && turn.state.lastAction === undefined)
      return undefined;
    // In multiplayer, only the active player auto-advances. Non-active clients
    // receive the 'end' phase via Realtime but must not fire endTurn — the
    // server rejects non-active players with 403, producing spurious errors.
    if (currentPlayerId !== undefined && currentPlayerId !== activePlayerId) return undefined;
    const handle = setTimeout(() => {
      endTurnRef.current();
    }, AUTO_ADVANCE_DELAY_MS);
    return (): void => clearTimeout(handle);
  }, [
    turn.phase,
    pendingDiscardCount,
    currentPlayerId,
    activePlayerId,
    turn.state.meditatedThisTurn,
    turn.state.lastAction,
  ]);

  // #355: the shed is only ever owed because the player pressed End
  // turn over the cap (`requiredBy: 'end-of-turn'` is the one kind), so
  // paying the last owed card completes that End turn; no second click.
  // The ref holds who owed the shed: a seat change that clears
  // `pendingDiscard` (a Realtime push of the next turn) must not fire,
  // and neither must a waiting player's client.
  const shedOwedByRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (pendingDiscardCount > 0) {
      shedOwedByRef.current = activePlayerId;
      return;
    }
    const owedBy = shedOwedByRef.current;
    shedOwedByRef.current = undefined;
    if (owedBy === undefined || owedBy !== activePlayerId) return;
    if (currentPlayerId !== undefined && currentPlayerId !== activePlayerId) return;
    endTurnRef.current();
  }, [pendingDiscardCount, activePlayerId, currentPlayerId]);

  const activePlayer = turn.state.players[turn.activePlayerIndex];
  // In multiplayer each client passes its own player ID. The viewer's
  // seat shows their own hand; actions are gated on being the active player.
  // In hot-seat (currentPlayerId undefined) the viewer IS the active player.
  const viewerPlayer =
    currentPlayerId !== undefined
      ? turn.state.players.find((p) => p.id === currentPlayerId)
      : activePlayer;
  const isMyTurn = currentPlayerId === undefined || currentPlayerId === activePlayer?.id;

  // #357: End turn guard, see END_TURN_GUARD_MS. Not armed on mount:
  // only a seat change during play starts the window.
  const [endTurnGuarded, setEndTurnGuarded] = useState(false);
  const guardedSeatRef = useRef(activePlayerId);
  useEffect(() => {
    if (guardedSeatRef.current === activePlayerId) return;
    guardedSeatRef.current = activePlayerId;
    setEndTurnGuarded(true);
    const timer = setTimeout(() => setEndTurnGuarded(false), END_TURN_GUARD_MS);
    return () => clearTimeout(timer);
  }, [activePlayerId]);
  const hoardingActive = isHoardingActive(turn.state);
  const endgame = checkEndgame(turn.state);
  // #349: who waits at the Crown, for the line beside the turn indicator.
  const crownWaiting = crownWaitingLine(ketherHeldPlayers(turn.state).map((p) => p.name));
  // #376: a Kether-held player cannot receive a gift.
  const giftableAllies =
    activePlayer !== undefined ? giftRecipients(turn.state, activePlayer.id) : [];

  // #299: TurnBanner — fire when the turn rotates to the local player.
  // Tracks the previous activePlayerId via a ref so the banner only
  // shows on transitions, not on initial mount.
  useEffect(() => {
    const prev = prevActivePlayerIdRef.current;
    prevActivePlayerIdRef.current = activePlayerId;
    if (prev === undefined) return; // skip initial mount
    if (isMyTurn && prev !== activePlayerId) {
      setShowTurnBanner(true);
    }
  }, [activePlayerId, isMyTurn]);

  // #349: the engine rotates the seat the instant a player steps into
  // the Kether hold, so the arrival is only visible as a diff between
  // two snapshots. Hot-seat only: in a room the arriving player gets
  // the hold view and their peers a toast (`usePeerEvents`).
  useEffect(() => {
    const prev = prevStateRef.current;
    prevStateRef.current = turn.state;
    if (prev === null || currentPlayerId !== undefined) return;
    const arrived = newKetherArrival(prev, turn.state);
    if (arrived === undefined) return;
    const next = turn.state.players.find((p) => p.id === turn.state.activePlayerId);
    setKetherArrival({ playerName: arrived.name, nextPlayerName: next?.name ?? 'the team' });
  }, [turn.state, currentPlayerId]);

  // #299: peer event toasts — non-active multiplayer players only.
  const peerEvent = usePeerEvents(turn.state, currentPlayerId, roomCode !== undefined);

  // #526: ambient music. Must come before any early returns so the hook
  // fires on every render path. During a challenge, the active player's
  // position is the encounter Sefirah — use it directly rather than
  // waiting for challengeContext to be built later in the component.
  useMusic(
    turn.phase === 'challenge' && activePlayer !== undefined ? activePlayer.position : 'play',
  );

  const { pantheon } = usePantheon();

  // Final Threshold takeover: once the engine flips `phase: 'kether'`
  // (K1's `maybeTriggerKetherRitual` fires when every player has
  // arrived), the play surface yields to the FinalThresholdScreen for
  // the round-robin witness ritual. Per § 4.1 Kether is a Shell-free
  // zone — no shell-panel render in this branch (the early-return is
  // the gate).
  //
  // Seat derivation (#562): during the witness sub-phase, the rendered
  // seat must follow `currentWitnessPlayerId` — the engine reducers
  // rotate `witnessTurnIndex` independently of `activePlayerIndex`,
  // so pinning to `activePlayer` would freeze the trial on the first
  // handoff. The close sub-phase exposes a null trial pointer
  // (`currentTrialPlayerId` returns null once all challenges resolve);
  // fall back to `activePlayer` then so the closure-window UI still
  // mounts. Multiplayer's per-client seat derivation (each client
  // renders for its own selfPlayerId) is deferred to the
  // `/rooms/[code]/play` route landing per #325.
  if (turn.phase === 'kether') {
    const trialId = turn.currentTrialPlayerId;
    const seatPlayer =
      trialId !== null
        ? turn.state.players.find((p) => p.id === trialId)
        : // TODO(#325): close sub-phase needs per-player rotation in
          // hot-seat (each player stages their own Sparks). Falling
          // back to activePlayer here means only one seat surfaces
          // their Sparks; multiplayer will solve this via per-client
          // selfPlayerId rendering when the /rooms/[code]/play route
          // lands.
          activePlayer;
    if (seatPlayer !== undefined) {
      return (
        <FinalThresholdScreen
          state={turn.state}
          player={seatPlayer}
          turn={turn}
          mode={roomCode !== undefined ? 'multiplayer' : 'hot-seat'}
          {...(className !== undefined ? { className } : {})}
        />
      );
    }
  }

  // Pre-ritual hold view: a player has arrived at Kether but the rest
  // of the team has not. Their seat is held — skipped in turn rotation,
  // hand frozen — and they see a "waiting for the team" surface
  // instead of the normal turn UI. The active player (still climbing)
  // sees their normal play surface; only held seats route here.
  //
  // Routed by the viewer's seat (#349), not the active seat: rotation
  // skips held seats, so a held player is never the active one. In
  // hot-seat the viewer is the active player, so this never fires
  // there; `KetherArrivalBanner` and the waiting line cover it.
  //
  // Only while the game is ongoing (#394): after Confirm closure the
  // phase is 'end' and every player is still at Kether, so `isKetherHeld`
  // stays true. A finished game goes to its win or loss screen below.
  if (
    viewerPlayer !== undefined &&
    endgame.status === 'ongoing' &&
    isKetherHeld(turn.state, viewerPlayer.id)
  ) {
    // The wait can last many turns: keep settings (sound, Leave) and
    // the peer toasts that the play surface would have given them.
    return (
      <>
        <FinalThresholdScreen
          state={turn.state}
          player={viewerPlayer}
          turn={turn}
          mode={roomCode !== undefined ? 'multiplayer' : 'hot-seat'}
          {...(className !== undefined ? { className } : {})}
        />
        <SettingsButton {...(onQuit !== undefined ? { onQuit } : {})} />
        <GameEventToast event={peerEvent} />
      </>
    );
  }

  if (endgame.status === 'lost') {
    return (
      <section
        data-play-screen
        data-status="lost"
        className={`mx-auto max-w-md p-8 text-center text-veil${className ? ` ${className}` : ''}`}
      >
        <h2 className="font-display text-3xl tracking-widest">The light fell.</h2>
        <p className="mt-2 italic opacity-80">
          {endgame.reason !== undefined && LOSS_COPY[endgame.reason](turn.state)}
        </p>
      </section>
    );
  }

  // Win path: phase transitions 'kether' → 'end' on threshold-confirm.
  // checkEndgame returns 'won' once closureLocked && illumination margin met.
  // Route through KetherCelebration (Act 3) before the JourneySummary.
  if (endgame.status === 'won') {
    if (!celebrationDone) {
      return (
        <KetherCelebration
          state={turn.state}
          onContinue={() => setCelebrationDone(true)}
          {...(className !== undefined ? { className } : {})}
        />
      );
    }
    return (
      <JourneySummary
        state={turn.state}
        outcome={{ ok: true, value: { state: turn.state, status: 'won' } }}
        reflections={{}}
        {...(className !== undefined ? { className } : {})}
      />
    );
  }

  // Challenge modal: useTurn's phase moves to 'challenge' when the
  // active player arrives at an uncleared 'check' Sefirah. The
  // engine is the authoritative gate — once `prep-confirm` succeeds
  // (pass) or `accept-setback` fires (fail) or `react-continue` fires
  // (pass + Continue), phase leaves 'challenge' and this gate
  // unmounts the modal. Pre-#385 we also short-circuited on
  // `clearedSefirot.has(position)` to defensively unmount when the
  // engine had recorded the win but stayed at challenge/react — but
  // that was masking the real bug (no event for pass + Continue) and
  // caused the modal to disappear mid-react with no UI to advance.
  // Now that `react-continue` exists, trust the engine: the phase
  // check alone is sufficient.
  const showChallenge = turn.phase === 'challenge' && activePlayer !== undefined && isMyTurn;

  const challengeContext: ChallengeContext | null =
    showChallenge && activePlayer ? buildChallengeContext(turn.state, activePlayer.id) : null;

  const handlePathClick = (pathNumber: number): void => {
    if (!activePlayer || !isMyTurn) return;
    if (selectedCard === undefined) {
      // No card selected — short-circuit. Phase 6 polish: surface a
      // hint that the player must select a card first.
      return;
    }
    const path = tryPathByNumber(pathNumber);
    if (!path || path.arcanumNumber !== selectedCard) return;
    const result = turn.move(pathNumber);
    if (result.ok) {
      setSelectedCard(undefined);
    }
  };

  // #412: drag-to-play drop handler. Hit-tests the pointer-up
  // coordinates against the Tree's `[data-drop-zone="path-N"]`
  // elements (set in TreeBoard.tsx on each path's wide hit-line).
  // Valid drop fires `turn.move`; invalid drop sets an aria-live
  // announcement so AT users hear the rejection.
  //
  // Design note: this dispatches via `turn.move` directly rather
  // than going through `selectedCard` + `handlePathClick`. Drag-to-
  // play is its own commit gesture — bypassing selection state
  // means a successful drop doesn't leave a stale `selectedCard`
  // that the next click-then-click flow would have to clear.
  // Helper for the announce-on-rejection pattern: clear then set on
  // the next microtask so re-attempts with the same message still
  // re-announce in the aria-live region.
  const announceDragRejection = (message: string): void => {
    setDragAnnouncement('');
    queueMicrotask(() => setDragAnnouncement(message));
  };

  const handleCardDrop = (
    arcanum: number,
    position: { readonly x: number; readonly y: number },
  ): void => {
    setDraggingCard(undefined);
    if (!activePlayer || !isMyTurn) return;
    const target = document.elementFromPoint(position.x, position.y);
    // Sefirah-node HTML buttons (h-12 w-12, pointer-events-auto) sit above
    // the SVG path hit-lines. #213 trims hit-lines back by NODE_RADIUS, so
    // drops near a node can miss the path. When the topmost element is a
    // Sefirah button, probe nearby pixels to find the hit-line below.
    const dropZone =
      target?.closest('[data-drop-zone]') ??
      (target?.closest('[data-sefirah-link]') != null
        ? findDropZoneNear(position.x, position.y)
        : null);
    const slug = dropZone?.getAttribute('data-drop-zone') ?? '';

    // #462: drag-to-discard-pile branch. Routes to `turn.discard`,
    // which is the same engine action the click-the-card-name
    // DiscardPrompt fires. The discard reducer is gated on
    // `pendingDiscard.count > 0` (over-cap reconciliation at end of
    // turn, #291); outside that state the engine refuses and we
    // announce the rejection.
    //
    // No phase guard here on purpose. The engine's `discard` action
    // is intentionally phase-agnostic — `turn-machine.ts` accepts a
    // `discard` event whenever `pendingDiscard.count > 0`,
    // regardless of `phase`. Today `pendingDiscard` only ever ticks
    // up during `end` phase (the post-Meditate over-cap path), so a
    // UI phase guard would be redundant. If a future ticket sets
    // `pendingDiscard` from `challenge` or any other phase, the
    // engine gate stays authoritative and this branch surfaces the
    // affordance correctly without code change. The DiscardPrompt
    // at the bottom of this component follows the same pattern (it
    // mounts purely on `pendingDiscardCount > 0`, no phase check),
    // so the two discard surfaces are consistent.
    if (slug === 'discard') {
      if (pendingDiscardCount === 0) {
        announceDragRejection(
          'You only need to discard when over the hand cap. Try a Tree path instead.',
        );
        return;
      }
      turn.discard(arcanum);
      // Clear any selection that was set before the drag; same
      // bookkeeping as drag-to-play.
      setSelectedCard(undefined);
      setDragAnnouncement('');
      return;
    }

    // #412: drag-to-play branch. Path drops are gated on `move`
    // phase — the player can only play a card to advance during
    // their move. Outside `move`, the path drop is rejected.
    if (turn.phase !== 'move') {
      announceDragRejection('You can only play a card during the move phase.');
      return;
    }
    const pathMatch = /^path-(\d+)$/.exec(slug);
    if (!pathMatch || pathMatch[1] === undefined) {
      announceDragRejection('No path under the pointer. Drag onto a Tree path to play.');
      return;
    }
    const pathNumber = Number(pathMatch[1]);
    const path = tryPathByNumber(pathNumber);
    if (!path || path.arcanumNumber !== arcanum) {
      announceDragRejection('This card cannot be played on that path.');
      return;
    }
    const result = turn.move(pathNumber);
    if (!result.ok) {
      announceDragRejection('That move is not available right now. Try a different path.');
      return;
    }
    setSelectedCard(undefined);
    setDragAnnouncement('');
  };

  const handleChallengeResolved = (resolution: ChallengeResolution): void => {
    if (!activePlayer) return;
    const ctx = challengeContext;
    if (!ctx) return;
    // EncounterScreen calls the engine itself (`submitChallenge` for
    // hot-seat, `prepConfirm` for multiplayer) before invoking
    // `onResolved`, so by the time we get here the engine's
    // post-resolve snapshot already reflects the pass-with-Spark or
    // fail-no-state-change outcome. The orchestrator no longer
    // forwards the outcome to the engine — that double-dispatched the
    // event in the pre-#228 ChallengeModal flow and is unnecessary now.
    //
    // The retry path doesn't reach here: `EncounterScreen` handles
    // it internally via `turn.reactRetry()` and stays mounted. The
    // only resolutions surfaced are `pass` (player saw the win, hit
    // Continue) and `accept` (player saw the fail, hit Accept setback).
    if (resolution.pass) {
      // #385: dispatch `react-continue` to advance phase out of
      // 'challenge.react'. The engine clears all challenge machinery
      // (sub-phase, lastOutcome, encounter, pendingModifiers) and
      // transitions phase → 'end' (#502: pre-#502 the post-pass phase
      // was 'draw'; with the start-of-turn refill folded into
      // `end-turn`, the discrete `'draw'` phase no longer exists).
      // The reward (cleared Sefirah, +1 Illumination) was already
      // applied at prep-confirm; this dispatch is purely the phase
      // teardown.
      //
      // Pre-#385 this branch returned without dispatching, leaving
      // the snapshot stuck at challenge/react indefinitely while the
      // showChallenge gate unmounted on the over-eager
      // `clearedSefirot.has(position)` short-circuit. The player was
      // left UI-less — phase hint read "Resolve the challenge" but
      // no modal, and turn.move()/turn.endTurn() all failed their
      // phase guards.
      turn.reactContinue();
      return;
    }
    // 'accept': apply the engine's failure consequence — Separation
    // ticks up by 1 (or +2 on shortcut arrivals) — and advance the
    // phase to 'end' atomically via `acceptChallengeSetback` (#502
    // moved this from 'draw' to 'end' when the discrete draw phase
    // was folded into `end-turn`). The
    // earlier pattern (setState(acceptSetback(...)) +
    // submitChallenge(failed-outcome)) lost the setback to a React
    // batching race: submitChallenge's internal `setState(unchanged)`
    // overwrote the setback in the same flush. The dedicated action
    // collapses both updates into one setState call.
    turn.acceptChallengeSetback({
      sefirah: ctx.sefirah,
      shortcut: ctx.shortcut ?? false,
    });
  };

  return (
    <main
      data-play-screen
      data-phase={turn.phase}
      data-active-player={activePlayer?.id}
      // #411: at lg+ the padding tightens (p-6 → p-4), the gap
      // shrinks (gap-6 → gap-4), and the sidebar narrows (400px →
      // 320px). Every reclaimed pixel of chrome lets the Tree
      // column breathe more after the viewport-height-aware sizing.
      // Below lg, the original gap-6 / p-6 is preserved. At ≤767px the
      // mobile tab pattern (#15) takes over via MobilePlaySurface.
      className={`mx-auto grid max-w-6xl grid-cols-1 gap-0 p-0 md:gap-6 md:p-6 lg:grid-cols-[1fr_320px] lg:gap-4 lg:p-4${className ? ` ${className}` : ''}`}
    >
      {!isMobile ? (
        // Desktop layout (#411) — section + aside side-by-side.
        <>
          <section
            aria-label="Tree of Life board"
            className="flex flex-col items-center gap-4 lg:gap-3"
          >
            {/*
          #428: the action bar sits above the Tree, out of the floating
          Hand's footprint. Below the Tree it shared the viewport's
          bottom band with the Hand (fixed, z-30): card names showed
          through the bar at rest, and the bar's text was printed
          across the raised cards. Up here the two never share pixels,
          so the bar needs no z-index or pointer-events handling.
          `lg:py-2` makes it a 62 px row at lg+; the Tree's height
          budget below counts on that.
        */}
            <div
              data-action-bar
              className={`flex w-full max-w-2xl flex-col items-stretch gap-2 rounded border bg-ground/40 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between sm:gap-3 lg:py-2 ${
                pendingDiscardCount > 0 && isMyTurn ? 'border-amber-400/50' : 'border-veil/20'
              }`}
            >
              {pendingDiscardCount > 0 && isMyTurn ? (
                // #355: while a shed is owed it is the one thing the
                // player can do, so it takes the phase hint's place.
                // `max-w-[16rem]` wraps it to two lines and leaves the
                // turn indicator its width: the bar stays a 62 px row.
                <span
                  role="status"
                  aria-live="polite"
                  data-discard-status
                  className="max-w-[16rem] text-xs text-veil/70"
                >
                  <span className="font-display tracking-widest text-amber-300">
                    Shed {pendingDiscardCount} Card{pendingDiscardCount === 1 ? '' : 's'}
                  </span>{' '}
                  Hover a card to see its paths, then click{' '}
                  <DiscardGlyph className="inline-block h-4 w-4 align-text-bottom text-veil/90" />
                  <span className="sr-only">the discard icon</span> to discard
                </span>
              ) : (
                <span className="text-xs uppercase tracking-widest opacity-60" data-phase-hint>
                  {phaseHint(turn.phase)}
                </span>
              )}
              {crownWaiting === null ? (
                // #357: three buttons is now the bar's usual state, so
                // the row is tight. The hint wraps; the name does not.
                <span
                  className="font-display tracking-widest sm:shrink-0 sm:whitespace-nowrap"
                  data-turn-indicator
                >
                  {activePlayer?.name ?? '—'}&apos;s turn
                </span>
              ) : (
                <span className="flex flex-col sm:items-center">
                  <span className="font-display tracking-widest" data-turn-indicator>
                    {activePlayer?.name ?? '—'}&apos;s turn
                  </span>
                  <span data-crown-waiting className="text-xs text-illumination/80">
                    {crownWaiting}
                  </span>
                </span>
              )}
              {/* shrink-0: in a tight row the hint text wraps, not the
                  button labels. A wrapped label makes the bar taller
                  than the 62 px the Tree's height budget allows. */}
              <div className="flex shrink-0 gap-2">
                {turn.phase === 'move' && turn.state.players.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => setGiftStep({ kind: 'pick-card' })}
                    disabled={
                      !isMyTurn ||
                      hoardingActive ||
                      (activePlayer?.hand.length ?? 0) === 0 ||
                      giftableAllies.length === 0
                    }
                    {...(giftableAllies.length === 0
                      ? { title: 'No ally can receive a gift: everyone else waits at the Crown' }
                      : {})}
                    data-action="gift-card"
                    className="min-h-11 rounded border border-veil/30 px-3 py-2 text-xs hover:border-veil/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-illumination/80 disabled:opacity-40"
                  >
                    Gift card
                  </button>
                ) : null}
                {turn.phase === 'move' || turn.phase === 'end' ? (
                  <MeditateButton
                    onMeditate={() => setShowMeditateConfirm(true)}
                    disabled={!isMyTurn || turn.state.meditatedThisTurn === true}
                  />
                ) : null}
                {/*
                 * #357: End turn is on offer for the whole of `'move'`
                 * and `'end'`. A turn may be passed: a player with no
                 * playable card is not made to Meditate and shed first.
                 * While a shed is owed the button is disabled (#355).
                 */}
                {turn.phase === 'end' || turn.phase === 'move' ? (
                  <EndTurnButton
                    onEndTurn={() => turn.endTurn()}
                    disabled={!isMyTurn || pendingDiscardCount > 0}
                    guarded={endTurnGuarded}
                  />
                ) : null}
              </div>
            </div>
            {/*
          #579: free-floating Hand. The Hand is a `position: fixed`
          overlay anchored to the viewport's bottom edge; raised, it
          floats over the Tree. At rest it peeks 72 px, and the Tree
          must end above that band or Malkuth sits under the cards.
          #428 budget at lg+, 164 px in all: 16 px top padding, the
          62 px action bar, the 12 px gap, and the 72 px peek, plus
          2 px of slack. (Before #428 the bar sat below the Tree and
          the budget was 120 px, which left the bar under the peek.)
          Below lg the wrapper stays `w-full max-w-xl` — mobile layout
          is explicitly preserved here (#466 owns the mobile tab
          pattern, which will likely revisit the floating-Hand mobile
          story alongside it).
          The wrapper goes here rather than on TreeBoard's prop
          because TreeBoard's own root has `inline-block` +
          `style={{width:'100%'}}` shipped behaviour — height
          constraints from outside fire correctly through it, but
          `inline-block` would defeat the aspect-ratio sizing if
          applied to the wrapper itself.
        */}
            <div className="w-full max-w-2xl lg:aspect-[400/620] lg:h-[calc(100vh-164px)] lg:max-h-[820px] lg:w-auto lg:max-w-none">
              <TreeBoard
                state={turn.state}
                {...(activePlayer ? { activePlayerId: activePlayer.id } : {})}
                {...(isMyTurn ? { onPathClick: handlePathClick } : {})}
                // #384: opens an inline popover instead of navigating to
                // the Codex detail page (which would strand the player
                // off-game with no return-to-game affordance).
                onSefirahClick={(key) => setOpenSefirah(key)}
                // #129: only highlight paths during the move phase. Once
                // the player has moved, the board is decorative until the
                // next turn begins; the action bar above carries the
                // available affordances (End Turn, etc.).
                movesEnabled={turn.phase === 'move' && isMyTurn}
                // #312 + #405: light the corresponding paths on the Tree
                // when the player is considering a card. The signal source
                // is `hoveredCard` (mouse / focus) with `selectedCard` as
                // a sticky fallback — a clicked card stays lit even when
                // the mouse moves to the Tree. Active across all phases
                // except `'challenge'` (the resolution moment) so the
                // path-light doesn't compete with movement animation. The
                // `'move'` phase covers both the pre-move card evaluation
                // and (post-#503) the post-Meditate review window where
                // the player is considering whether to play a freshly
                // drawn card.
                {...((): { highlightedCard?: number } => {
                  if (turn.phase === 'challenge') return {};
                  // #412: drag wins over hover wins over select. While
                  // a card is mid-drag the pointer has left the card
                  // (it's hovering over the Tree), so `hoveredCard` is
                  // undefined; without this precedence the path-light
                  // would drop the moment the gesture leaves the hand.
                  const effective = draggingCard ?? hoveredCard ?? selectedCard;
                  return effective === undefined ? {} : { highlightedCard: effective };
                })()}
                className="w-full"
              />
            </div>
            {/*
             * #292/#503: post-Meditate a11y callout. Post-#503 Meditate
             * stays in `'move'` phase rather than transitioning to
             * `'end'`, so the callout fires while `meditatedThisTurn`
             * is true and the player is still in `'move'`. The aria-live
             * region nudges screen-reader users that the player has just
             * drawn cards and may still play one. `polite` (not
             * `assertive`) so it queues behind any in-progress
             * announcement (e.g. the move resolution) rather than
             * interrupting it.
             */}
            {(turn.phase === 'move' || turn.phase === 'end') &&
            turn.state.meditatedThisTurn === true ? (
              <div
                role="status"
                aria-live="polite"
                data-meditate-callout
                className="w-full max-w-xl rounded border border-veil/20 bg-ground/40 px-4 py-2 text-xs italic opacity-80"
              >
                {turn.phase === 'move'
                  ? 'You drew 2 cards. You may still play a card, or End your turn.'
                  : 'You drew 2 cards. End your turn when ready.'}
              </div>
            ) : null}
            {turn.phase === 'end' && activePlayer?.position === 'malkuth' ? (
              <HestiaCompanionLine sign={activePlayer.zodiacSign} pantheon={pantheon} rng={rng} />
            ) : null}
            {viewerPlayer ? (
              <Hand
                hand={viewerPlayer.hand}
                visible={isHandVisible(turn.state, viewerPlayer.id, viewerPlayer.id)}
                {...(isMyTurn && pendingDiscardCount === 0
                  ? { onCardSelect: (n: number) => setSelectedCard(n) }
                  : {})}
                {...(isMyTurn ? { onCardHover: (n: number | undefined) => setHoveredCard(n) } : {})}
                // #412: drag-to-play wiring. drag-start lights the path
                // beneath the gesture; drag-end runs the drop handler;
                // drag-cancel clears the highlight without dispatching.
                {...(isMyTurn
                  ? {
                      onCardDragStart: (n: number) => setDraggingCard(n),
                      onCardDragEnd: handleCardDrop,
                      onCardDragCancel: () => setDraggingCard(undefined),
                    }
                  : {})}
                {...(isMyTurn && selectedCard !== undefined && pendingDiscardCount === 0
                  ? { selectedArcanum: selectedCard }
                  : {})}
                {...(isMyTurn && pendingDiscardCount > 0
                  ? {
                      discardMode: true as const,
                      onDiscard: (arcanum: number) => turn.discard(arcanum),
                    }
                  : {})}
                ariaLabel={`${viewerPlayer.name}'s hand`}
                // #355: centred on this column, under the Tree. See
                // `anchor` in Hand.tsx for how.
                anchor="parent"
              />
            ) : null}
            {/* #412: aria-live region for invalid drag-to-play attempts. */}
            <div
              role="status"
              aria-live="polite"
              aria-atomic="true"
              data-drag-announcement
              className="sr-only"
            >
              {dragAnnouncement}
            </div>
          </section>

          {/*
        #411: at lg+ the inter-panel gap drops to gap-3 (was gap-6)
        and per-panel padding drops to p-3 (was p-4) — reclaims
        ~48 px of aside height so the right column stops dominating
        the document height at 1280×800. Mobile (gap-6 / p-4) is
        preserved unchanged. ShellPanel collapse-to-strip shipped in
        #14 — active Shells show full-size, dormant/banished collapse.
      */}
          <aside aria-label="Game status" className="flex flex-col gap-6 text-veil lg:gap-3">
            {/*
             * #507 + #25: deck/discard cluster. Both are informational and
             * not phase-gated — they stay mounted across `move` /
             * `challenge` / `end` and reflect engine state live.
             * DrawDeck is visualization-only since #502 folded the discrete
             * 'draw' phase into end-turn / Meditate.
             */}
            <div className="flex justify-center gap-4 rounded border border-veil/20 bg-ground/40 p-4 lg:p-2">
              <DrawDeck deck={turn.state.deck} />
              <DiscardPile
                discardPile={turn.state.discardPile}
                dragActive={draggingCard !== undefined}
              />
            </div>
            {activePlayer ? (
              <div className="rounded border border-veil/20 bg-ground/40 p-4 lg:p-3">
                <StatSheet player={activePlayer} />
              </div>
            ) : null}
            <div className="rounded border border-veil/20 bg-ground/40 p-4 lg:p-3">
              <TeamMeters
                illumination={turn.state.illumination}
                separation={turn.state.separation}
                pillarStreak={turn.state.pillarStreak}
                // #321: route the per-meter callbacks straight into
                // `playSound`. The hook itself is a no-op when sound is
                // off and throttled per cue, so we don't need a guard
                // here.
                onIlluminationIncrease={() => playSound('illumination-up')}
                onSeparationIncrease={() => playSound('separation-up')}
              />
            </div>
            <div className="rounded border border-veil/20 bg-ground/40 p-4 lg:p-3">
              <ShellStrip
                shells={turn.state.shells}
                headingLevel={3}
                onShellAwakened={() => playSound('shell-awakened')}
                onShellBanished={() => playSound('shell-banished')}
              />
            </div>
          </aside>
        </>
      ) : (
        // Mobile layout (#15) — tab pattern with persistent MobileHud strip.
        <MobilePlaySurface
          activeView={mobileView}
          onSetView={setMobileView}
          phase={turn.phase}
          activePlayerName={activePlayer?.name ?? '—'}
          {...(crownWaiting !== null ? { crownWaiting } : {})}
          illumination={turn.state.illumination}
          separation={turn.state.separation}
          shells={turn.state.shells}
          treeContent={
            <div className="flex flex-col items-center gap-4 p-4">
              <div className="w-full">
                <TreeBoard
                  state={turn.state}
                  {...(activePlayer ? { activePlayerId: activePlayer.id } : {})}
                  {...(isMyTurn ? { onPathClick: handlePathClick } : {})}
                  onSefirahClick={(key) => setOpenSefirah(key)}
                  movesEnabled={turn.phase === 'move' && isMyTurn}
                  {...((): { highlightedCard?: number } => {
                    if (turn.phase === 'challenge') return {};
                    const effective = selectedCard;
                    return effective === undefined ? {} : { highlightedCard: effective };
                  })()}
                  className="w-full"
                />
              </div>
              <div className="flex w-full flex-col gap-2 rounded border border-veil/20 bg-ground/40 px-4 py-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  {turn.phase === 'move' && turn.state.players.length > 1 ? (
                    <button
                      type="button"
                      onClick={() => setGiftStep({ kind: 'pick-card' })}
                      disabled={
                        !isMyTurn ||
                        hoardingActive ||
                        (activePlayer?.hand.length ?? 0) === 0 ||
                        giftableAllies.length === 0
                      }
                      data-action="gift-card"
                      className="min-h-11 rounded border border-veil/30 px-3 py-2 text-xs hover:border-veil/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-illumination/80 disabled:opacity-40"
                    >
                      Gift card
                    </button>
                  ) : null}
                  {turn.phase === 'move' || turn.phase === 'end' ? (
                    <MeditateButton
                      onMeditate={() => setShowMeditateConfirm(true)}
                      disabled={!isMyTurn || turn.state.meditatedThisTurn === true}
                    />
                  ) : null}
                  {turn.phase === 'end' || turn.phase === 'move' ? (
                    <EndTurnButton
                      onEndTurn={() => turn.endTurn()}
                      disabled={!isMyTurn || pendingDiscardCount > 0}
                      guarded={endTurnGuarded}
                    />
                  ) : null}
                </div>
              </div>
              {(turn.phase === 'move' || turn.phase === 'end') &&
              turn.state.meditatedThisTurn === true ? (
                <div
                  role="status"
                  aria-live="polite"
                  data-meditate-callout
                  className="w-full rounded border border-veil/20 bg-ground/40 px-4 py-2 text-xs italic opacity-80"
                >
                  {turn.phase === 'move'
                    ? 'You drew 2 cards. You may still play a card, or End your turn.'
                    : 'You drew 2 cards. End your turn when ready.'}
                </div>
              ) : null}
            </div>
          }
          handContent={
            viewerPlayer ? (
              <div className="flex flex-col items-center p-4">
                <Hand
                  layout="inline"
                  hand={viewerPlayer.hand}
                  visible={isHandVisible(turn.state, viewerPlayer.id, viewerPlayer.id)}
                  {...(isMyTurn && pendingDiscardCount === 0
                    ? {
                        onCardSelect: (n: number) => {
                          setSelectedCard(n);
                          setMobileView('tree');
                        },
                      }
                    : {})}
                  {...(isMyTurn && selectedCard !== undefined && pendingDiscardCount === 0
                    ? { selectedArcanum: selectedCard }
                    : {})}
                  {...(isMyTurn && pendingDiscardCount > 0
                    ? {
                        discardMode: true as const,
                        onDiscard: (arcanum: number) => turn.discard(arcanum),
                      }
                    : {})}
                  ariaLabel={`${viewerPlayer.name}'s hand`}
                  className="w-full"
                />
              </div>
            ) : null
          }
        />
      )}

      {challengeContext && activePlayer ? (
        // #38 / #353: overlay and dialog sizing live in
        // `encounter-modal.ts`, shared with the demo capture route.
        <div className={ENCOUNTER_BACKDROP_CLASS}>
          {/*
           * #278: mode is derived from `roomCode`. Multiplayer routes
           * each modifier change over the wire as a per-step
           * `prep-add-modifier` event so allies see staging in real
           * time; hot-seat collapses staging into one Roll click via
           * the `submitChallenge` wrapper. EncounterScreen's
           * discriminated-union props require `player` in
           * multiplayer mode; we pass it unconditionally because
           * `activePlayer` is in scope and the hot-seat branch
           * accepts it too (it powers the embedded StatSheet either
           * way).
           */}
          {roomCode !== undefined ? (
            <EncounterScreen
              mode="multiplayer"
              context={challengeContext}
              rng={rng}
              turn={turn}
              onResolved={handleChallengeResolved}
              player={activePlayer}
              className={ENCOUNTER_DIALOG_CLASS}
            />
          ) : (
            <EncounterScreen
              mode="hot-seat"
              context={challengeContext}
              rng={rng}
              turn={turn}
              onResolved={handleChallengeResolved}
              // #134: embedded stat sheet so players can see their
              // full stat row without dismissing the dialog.
              player={activePlayer}
              className={ENCOUNTER_DIALOG_CLASS}
            />
          )}
        </div>
      ) : null}

      {/*
       * #90: end-of-turn over-cap reconciliation. Status bar replaces
       * the DiscardPrompt bottom sheet — discard icons now overlay the
       * hand cards directly so players can hover for path-lighting
       * before committing.
       */}
      {/* #299: discard mode amber wash — subtle fixed overlay so the
          entire play surface takes on a warm amber hue while the
          player must shed cards. pointer-events-none so it doesn't
          block clicks on the board below. */}
      {pendingDiscardCount > 0 && isMyTurn ? (
        <div aria-hidden="true" className="bg-amber-400/8 pointer-events-none fixed inset-0 z-10" />
      ) : null}
      {/* #299: prominent discard banner. #355: mobile only. On desktop
          the same status sits in the action bar, clear of the Tree and
          of the raised hand, which covered a banner down here. */}
      {pendingDiscardCount > 0 && isMyTurn && isMobile ? (
        <div
          role="status"
          aria-live="polite"
          data-discard-status
          className="fixed inset-x-0 bottom-24 z-20 mx-auto flex w-full max-w-xl flex-col items-center gap-1 rounded-lg border border-amber-400/50 bg-ground/95 px-6 py-4 text-center shadow-lg shadow-amber-400/10"
        >
          <p className="font-display text-lg tracking-widest text-amber-300">
            Shed {pendingDiscardCount} Card{pendingDiscardCount === 1 ? '' : 's'}
          </p>
          <p className="text-xs text-veil/70">
            Tap a card to see its paths, then tap{' '}
            <DiscardGlyph className="inline-block h-4 w-4 align-text-bottom text-veil/90" />
            <span className="sr-only">the discard icon</span> to discard
          </p>
        </div>
      ) : null}

      {/* #321: floating settings cog. Always available on the play
          surface so players can flip sound on/off without leaving
          the game. Renders fixed bottom-right; the inline div keeps
          it inside the main layout for SR ordering, but the
          component itself uses `position: fixed` so it floats. */}
      {!isMobile && <SettingsButton {...(onQuit !== undefined ? { onQuit } : {})} />}
      {/* #384: in-game Sefirah info popover. Mounted at the play-
          screen root so the backdrop covers the full viewport, but
          inside <main> so accessibility-tree ordering keeps it
          adjacent to the play surface that triggered it. */}
      {openSefirah !== undefined ? (
        <SefirahInfoPopover
          sefirahKey={openSefirah}
          teamSparks={turn.state.players.filter((p) => p.sparksHeld.has(openSefirah)).length}
          activePlayerSign={activePlayer?.zodiacSign}
          onClose={() => setOpenSefirah(undefined)}
        />
      ) : null}
      {/* #24: Meditate confirm dialog — opens when the player clicks
          Meditate, preventing accidental state mutation on misclick. */}
      {showMeditateConfirm ? (
        <MeditateConfirmDialog
          onCancel={() => setShowMeditateConfirm(false)}
          onConfirm={() => {
            setShowMeditateConfirm(false);
            turn.meditate();
          }}
        />
      ) : null}
      {giftStep !== null && activePlayer !== undefined ? (
        <GiftModal
          step={giftStep}
          activePlayer={activePlayer}
          players={turn.state.players}
          recipients={giftableAllies}
          onClose={() => setGiftStep(null)}
          onPickCard={(arcanum) => setGiftStep({ kind: 'pick-recipient', arcanum })}
          onPickRecipient={(arcanum, recipientId) => {
            const result = turn.giftTurn(arcanum, recipientId);
            if (result.ok) {
              setGiftStep(null);
            } else if (result.reason.kind === 'gift-recipient-at-cap') {
              setGiftStep({ kind: 'over-cap', arcanum, recipientId });
            } else {
              // Unexpected failure (e.g. Hoarding became active between open and pick).
              setGiftStep(null);
            }
          }}
          onAcceptOverCap={(arcanum, recipientId, discardArcanum) => {
            const result = turn.giftTurnAcceptOverCap(arcanum, recipientId, discardArcanum);
            // Always close — unexpected failure (e.g. Hoarding race) is not user-actionable;
            // the transfer did NOT happen, but the modal can still dismiss cleanly.
            setGiftStep(null);
            if (!result.ok)
              console.error('[gift] accept-over-cap unexpected failure', result.reason);
          }}
          onShowRefuseWarning={(arcanum, recipientId) =>
            setGiftStep({ kind: 'refuse-warning', arcanum, recipientId })
          }
          onBackToOverCap={(arcanum, recipientId) =>
            setGiftStep({ kind: 'over-cap', arcanum, recipientId })
          }
          onRefuse={(recipientId) => {
            turn.refuseGiftTurn(recipientId);
            setGiftStep(null);
          }}
        />
      ) : null}
      {/* #299: TurnBanner — full-screen atmospheric overlay on turn
          rotation. Active player only; auto-dismisses in 2.5s. */}
      {ketherArrival !== null ? (
        <KetherArrivalBanner
          playerName={ketherArrival.playerName}
          nextPlayerName={ketherArrival.nextPlayerName}
          onContinue={() => setKetherArrival(null)}
        />
      ) : null}
      {showTurnBanner && activePlayer && ketherArrival === null ? (
        <TurnBanner playerName={activePlayer.name} onDismiss={handleDismissTurnBanner} />
      ) : null}
      {/* #299: GameEventToast — peer narrative pills for non-active
          multiplayer players. usePeerEvents handles debounce + dismiss.
          #428: below the action bar, which now leads the Tree column. */}
      <GameEventToast event={peerEvent} belowActionBar />
    </main>
  );
}

/**
 * Build a ChallengeContext from the active player's current state.
 * The check is for the Sefirah they just arrived at; the relevant
 * stat is that Sefirah's stat. Allies are other players currently
 * at the same Sefirah; their relevant stat is the same.
 *
 * Shortcut derivation: a "shortcut" arrival is one that travelled a
 * central-pillar path (Kether↔Tiferet, Tiferet↔Yesod, Yesod↔Malkuth —
 * `pillarsCrossed === ['balance', 'balance']`). The flag drives BOTH
 * the +3 DC penalty inside `EncounterScreen` AND the +2 Separation
 * tick on `acceptChallengeSetback` (vs. the +1 tick on a non-shortcut
 * failure) — without it the engine silently applies the wrong cost
 * for any shortcut-path failure. Pre-#228 review fix this field was
 * never populated; `acceptChallengeSetback` always saw `shortcut: false`.
 */
function buildChallengeContext(state: GameState, playerId: string): ChallengeContext | null {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return null;
  const sefirahData = sefirahByKey(player.position);
  if (sefirahData.challenge.kind !== 'check') return null;
  const allies = state.players
    .filter((p) => p.id !== player.id && p.position === player.position)
    .map((p) => ({
      id: p.id,
      name: p.name,
      stat: p.stats[sefirahData.stat],
    }));
  // #245 / Epic #240: compute the Door delta here (where we already
  // have the player + sefirah) so the modal can render the "Soul Door
  // open here" callout and pass the delta through to CheckModifiers.
  // zodiacSign is required on PlayerState since #237 (T8); the modal's
  // `showSoulDoor` guard skips the callout when the delta is 0.
  const doorDelta = soulDoorDcDelta(player.zodiacSign, sefirahData.key);
  // Derive shortcut from the path the player just travelled. Set by
  // `engine/movement.ts:applyMove`; `undefined` for a fresh game (no
  // moves yet) which folds to a non-shortcut arrival. A "shortcut"
  // path is one whose `pillarsCrossed` is two `'balance'` entries —
  // i.e. Kether↔Tiferet, Tiferet↔Yesod, Yesod↔Malkuth (paths 13, 25, 32).
  // The same `isPathShortcut` helper drives the engine-side derivation
  // in `lib/turn-machine.ts:prep-confirm` (#286), so UI and engine
  // can never disagree about which paths are shortcuts.
  const isShortcut =
    player.lastArrivalPathNumber !== undefined && isPathShortcut(player.lastArrivalPathNumber);
  return {
    sefirah: sefirahData.key,
    stat: player.stats[sefirahData.stat],
    statLabel: sefirahData.stat,
    availableAllies: allies,
    // #347: a card a setback returned this turn cannot be burned yet.
    availableCardBurns: playableHand(state, player).length,
    availableSparkBurns: player.sparksHeld.size,
    playerSign: player.zodiacSign,
    ...(doorDelta !== 0 ? { soulDoorDelta: doorDelta } : {}),
    ...(isShortcut ? { shortcut: true } : {}),
  };
}

/**
 * End turn button, shared by the desktop action bar and the mobile
 * one. `disabled` is the hard rule (not your turn, or a shed is owed).
 * `guarded` is the short window after a seat change (#357,
 * END_TURN_GUARD_MS): the button keeps focus and says `aria-disabled`,
 * and a click does nothing. The second click of a double-click and
 * key repeat are ignored as well, so one press ends one turn.
 */
function EndTurnButton({
  onEndTurn,
  disabled,
  guarded,
}: {
  onEndTurn: () => void;
  disabled: boolean;
  guarded: boolean;
}): JSX.Element {
  return (
    <button
      type="button"
      onClick={(event) => {
        if (guarded || event.detail > 1) return;
        onEndTurn();
      }}
      onKeyDown={(event) => {
        if (event.repeat) event.preventDefault();
      }}
      disabled={disabled}
      aria-disabled={guarded ? true : undefined}
      data-action="end-turn"
      className="min-h-11 rounded bg-illumination px-3 py-2 text-xs text-ground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-illumination/80 disabled:opacity-40 aria-disabled:cursor-default aria-disabled:opacity-40"
    >
      End turn
    </button>
  );
}

/**
 * Meditate button. Always enabled (#291): clicking from at-or-above
 * HAND_CAP draws past the cap and renders a DiscardPrompt for the
 * over-cap excess. The pre-#291 disable-at-cap gating produced a
 * softlock when the player had no usable paths.
 *
 * `onMeditate` is `() => void` because the button discards the
 * caller's return value (`turn.meditate` returns `GameState`, but
 * the button doesn't use it).
 */
function MeditateButton({
  onMeditate,
  disabled,
}: {
  onMeditate: () => void;
  disabled?: boolean;
}): JSX.Element {
  return (
    <button
      type="button"
      onClick={() => onMeditate()}
      data-action="meditate"
      disabled={disabled === true}
      aria-disabled={disabled === true}
      title={disabled === true ? 'You can only Meditate once per turn' : undefined}
      className="min-h-11 rounded border border-veil/30 px-3 py-2 text-xs disabled:cursor-not-allowed disabled:opacity-40"
    >
      Meditate
    </button>
  );
}

/**
 * #24 — Confirmation dialog for the Meditate action. Prevents accidental
 * state mutation: clicking the Meditate button opens this dialog; the
 * player must explicitly Confirm before `turn.meditate()` fires.
 * The copy states the real cost (#351): the draw is once per turn and
 * cannot be undone; it does not cost the move.
 *
 * Follows the SefirahInfoPopover pattern: backdrop click closes, Escape
 * closes via a document keydown listener, the dialog grabs focus on
 * mount, and the Confirm button is auto-focused so Enter confirms.
 */
function MeditateConfirmDialog({
  onCancel,
  onConfirm,
}: {
  onCancel: () => void;
  onConfirm: () => void;
}): JSX.Element {
  const onCancelRef = useRef(onCancel);
  useEffect(() => {
    onCancelRef.current = onCancel;
  });
  useEffect(() => {
    function onKey(e: KeyboardEvent): void {
      if (e.key === 'Escape') onCancelRef.current();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div
      data-meditate-confirm-backdrop
      onClick={onCancel}
      className="fixed inset-0 z-40 flex items-center justify-center bg-ground/60 backdrop-blur-sm"
    >
      <div
        data-meditate-confirm
        role="dialog"
        aria-modal="true"
        aria-labelledby="meditate-confirm-title"
        aria-describedby="meditate-confirm-body"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="flex w-[min(22rem,calc(100vw-2rem))] flex-col gap-4 rounded-md border border-veil/30 bg-ground/95 px-5 py-4 text-veil shadow-2xl outline-none focus:outline-none"
      >
        <p id="meditate-confirm-title" className="text-sm font-medium">
          Meditate?
        </p>
        <p id="meditate-confirm-body" className="text-xs opacity-70">
          Draw up to {MEDITATE_DRAW} cards. You can only Meditate once per turn, and if you end the
          turn over {HAND_CAP} cards you&apos;ll have to discard down. This cannot be undone.
        </p>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            data-meditate-confirm-cancel
            onClick={onCancel}
            className="rounded border border-veil/30 px-4 py-2 text-xs hover:border-veil/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-illumination/80"
          >
            Cancel
          </button>
          {/* autoFocus: Enter confirms when dialog has keyboard focus. */}
          <button
            type="button"
            // eslint-disable-next-line jsx-a11y/no-autofocus
            autoFocus
            data-meditate-confirm-confirm
            onClick={onConfirm}
            className="rounded border border-illumination/50 px-4 py-2 text-xs hover:border-illumination focus:outline-none focus-visible:ring-2 focus-visible:ring-illumination/80"
          >
            Confirm
          </button>
        </div>
      </div>
    </div>
  );
}

function GiftModal({
  step,
  activePlayer,
  players,
  recipients,
  onClose,
  onPickCard,
  onPickRecipient,
  onAcceptOverCap,
  onShowRefuseWarning,
  onBackToOverCap,
  onRefuse,
}: {
  step: GiftStep;
  activePlayer: PlayerState;
  players: readonly PlayerState[];
  /** Allies who can receive a gift; Kether-held players are left out (#376). */
  recipients: readonly PlayerState[];
  onClose: () => void;
  onPickCard: (arcanum: number) => void;
  onPickRecipient: (arcanum: number, recipientId: string) => void;
  onAcceptOverCap: (arcanum: number, recipientId: string, discardArcanum: number) => void;
  onShowRefuseWarning: (arcanum: number, recipientId: string) => void;
  onBackToOverCap: (arcanum: number, recipientId: string) => void;
  onRefuse: (recipientId: string) => void;
}): JSX.Element {
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  useEffect(() => {
    function onKey(e: KeyboardEvent): void {
      if (e.key === 'Escape') onCloseRef.current();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  let title: string;
  let body: JSX.Element;

  if (step.kind === 'pick-card') {
    title = 'Gift a card';
    body = (
      <div className="flex flex-col gap-2">
        <p className="text-xs opacity-70">Choose a card from your hand to give to an ally.</p>
        <div className="flex flex-wrap gap-2">
          {activePlayer.hand.map((arcanum, idx) => {
            const card = arcanumByNumber(arcanum);
            return (
              <button
                key={arcanum}
                type="button"
                // autoFocus: keyboard focus lands on the first card so the player can act without Tabbing in.
                // eslint-disable-next-line jsx-a11y/no-autofocus
                autoFocus={idx === 0}
                onClick={() => onPickCard(arcanum)}
                className="rounded border border-veil/30 px-3 py-2 text-xs hover:border-veil/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-illumination/80"
              >
                {card.name}
              </button>
            );
          })}
        </div>
      </div>
    );
  } else if (step.kind === 'pick-recipient') {
    const cardName = arcanumByNumber(step.arcanum).name;
    title = `Gift ${cardName} to…`;
    body = (
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap gap-2">
          {recipients.map((p, idx) => (
            <button
              key={p.id}
              type="button"
              // autoFocus: keyboard focus lands on the first recipient so the player can act without Tabbing in.
              // eslint-disable-next-line jsx-a11y/no-autofocus
              autoFocus={idx === 0}
              onClick={() => onPickRecipient(step.arcanum, p.id)}
              className="rounded border border-veil/30 px-3 py-2 text-xs hover:border-veil/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-illumination/80"
            >
              {p.name}
            </button>
          ))}
        </div>
      </div>
    );
  } else if (step.kind === 'over-cap') {
    const recipient = players.find((p) => p.id === step.recipientId);
    const cardName = arcanumByNumber(step.arcanum).name;
    title = `${recipient?.name ?? 'Recipient'}'s hand is full`;
    body = (
      <div className="flex flex-col gap-3">
        <p className="text-xs opacity-70">
          Discard one card to make room for {cardName}, or refuse the gift (+1 Separation).
        </p>
        <div className="flex flex-wrap gap-2">
          {(recipient?.hand ?? []).map((arcanum, idx) => {
            const card = arcanumByNumber(arcanum);
            return (
              <button
                key={arcanum}
                type="button"
                // autoFocus: keyboard focus lands on the first discard button so the player can act without Tabbing in.
                // eslint-disable-next-line jsx-a11y/no-autofocus
                autoFocus={idx === 0}
                onClick={() => onAcceptOverCap(step.arcanum, step.recipientId, arcanum)}
                className="rounded border border-veil/30 px-3 py-2 text-xs hover:border-veil/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-illumination/80"
              >
                Discard {card.name}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => onShowRefuseWarning(step.arcanum, step.recipientId)}
          className="self-start rounded border border-separation/40 px-3 py-2 text-xs hover:border-separation focus:outline-none focus-visible:ring-2 focus-visible:ring-illumination/80"
        >
          Refuse gift (+1 Separation)
        </button>
      </div>
    );
  } else {
    title = 'Refuse the gift?';
    body = (
      <div className="flex flex-col gap-3">
        <p className="text-xs opacity-70">
          Refusing adds +1 Separation to the team&apos;s total. This cannot be undone.
        </p>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => onBackToOverCap(step.arcanum, step.recipientId)}
            className="rounded border border-veil/30 px-4 py-2 text-xs hover:border-veil/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-illumination/80"
          >
            Back
          </button>
          {/* autoFocus: Enter confirms when dialog has keyboard focus. */}
          <button
            type="button"
            // eslint-disable-next-line jsx-a11y/no-autofocus
            autoFocus
            onClick={() => onRefuse(step.recipientId)}
            className="rounded border border-separation/40 px-4 py-2 text-xs hover:border-separation focus:outline-none focus-visible:ring-2 focus-visible:ring-illumination/80"
          >
            Refuse (+1 Separation)
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      data-gift-modal-backdrop
      onClick={onClose}
      className="fixed inset-0 z-40 flex items-center justify-center bg-ground/60 backdrop-blur-sm"
    >
      <div
        data-gift-modal
        role="dialog"
        aria-modal="true"
        aria-labelledby="gift-modal-title"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="flex w-[min(26rem,calc(100vw-2rem))] flex-col gap-4 rounded-md border border-veil/30 bg-ground/95 px-5 py-4 text-veil shadow-2xl outline-none focus:outline-none"
      >
        <div className="flex items-center justify-between">
          <p id="gift-modal-title" className="text-sm font-medium">
            {title}
          </p>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded px-2 py-1 text-xs opacity-60 hover:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-illumination/80"
          >
            ✕
          </button>
        </div>
        {body}
      </div>
    </div>
  );
}

/**
 * Plain-English phase hint shown next to the active player's name.
 * Replaces the raw enum value (`Phase: end`) so a first-time player
 * can read the panel and know what they're allowed to do without
 * knowing the engine's vocabulary (#129). Post-#502 the discrete
 * `'draw'` phase no longer exists (the refill moved to start-of-turn
 * inside `end-turn`), so the switch is one case shorter.
 */
function phaseHint(phase: TurnPhase): string {
  switch (phase) {
    case 'move':
      return 'Pick a card and a path, or meditate';
    case 'challenge':
      return 'Resolve the challenge';
    case 'end':
      return 'Move complete — end turn';
    case 'kether':
      // K1 / #335: top-level phase for the Final Threshold collective
      // ritual. The dedicated `FinalThresholdScreen` (K3) takes over
      // the play surface when this phase is active and the inline
      // phase hint isn't visible — but the switch must stay
      // exhaustive so a future routing bug surfaces at compile time.
      return 'Final Threshold ritual';
  }
}

/**
 * When a drag ends on a Sefirah-node HTML button (which sits above the SVG
 * path hit-lines in z-order), `elementFromPoint` returns the button and
 * misses the path. Probe a ring of 8 neighbouring pixels — 4 cardinal and
 * 4 diagonal — offset to land just past NODE_RADIUS scaled to screen pixels.
 *
 * Cardinal step: just past the trim point in each axis direction.
 * Diagonal step: cardinal_step / √2 per axis, so each diagonal probe lands
 * at roughly the same Euclidean distance from the node center as a cardinal
 * probe. Without this, diagonal probes at (±step, ±step) sit √2 × further
 * out and can miss the short trimmed segment near the path endpoint.
 *
 * Scale is derived from the SVG's actual rendered width. Falls back to
 * scale=1 when the SVG is not yet laid out (jsdom, server-side).
 */
function findDropZoneNear(cx: number, cy: number): Element | null {
  const svgWidth =
    document.querySelector(TREE_ROOT_SVG_SELECTOR)?.getBoundingClientRect().width ?? 0;
  const scale = svgWidth > 0 ? svgWidth / TREE_VIEW_W : 1;
  const stepC = Math.ceil(NODE_RADIUS * scale) + 4; // +4px sub-pixel margin
  const stepD = Math.ceil((NODE_RADIUS * scale) / Math.SQRT2) + 4;
  const probes: [number, number][] = [
    [stepC, 0],
    [-stepC, 0],
    [0, stepC],
    [0, -stepC],
    [stepD, stepD],
    [-stepD, stepD],
    [stepD, -stepD],
    [-stepD, -stepD],
  ];
  for (const [dx, dy] of probes) {
    const zone = document.elementFromPoint(cx + dx, cy + dy)?.closest('[data-drop-zone]');
    if (zone) return zone;
  }
  return null;
}
