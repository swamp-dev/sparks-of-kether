'use client';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { arcanumByNumber, sefirahByKey, zodiacSigns } from '@/data';
import { Hand } from '@/components/hand/Hand';
import type { EncounterAvatarKey } from '@/data/types';
import { usePantheon } from '@/lib/settings/pantheon';
// Pickers are pantheon-neutral (matrix-as-parameter, post-#550) — the
// `greco-roman/` import path is incidental, the active pantheon's
// matrix is what determines the rendered copy. If a future ticket
// extracts the pickers to a neutral location (e.g. `@/data/pantheons/
// pickers`), update this import alongside the corresponding test
// imports. B3 (#553) ships Egyptian verdicts and B5 (#555) ships
// Egyptian framing — those tickets are the natural moment to revisit
// where the picker functions live.
import { pickPlayerResponse, pickVerdict } from '@/data/pantheons/greco-roman/verdicts';
import { pickFraming } from '@/data/pantheons/greco-roman/framing';
import { sefirahTwist } from '@/data/sefirah-twists';
import {
  CARD_BURN_BONUS,
  CHESED_DC_REDUCTION_CAP,
  SHORTCUT_DC_PENALTY,
  SPARK_BURN_BONUS,
  rollCheck,
  type CheckModifiers,
  type CheckOutcome,
} from '@/engine/checks';
import { isKetherHeld } from '@/engine/kether';
import { isHoardingActive } from '@/engine/shells';
import { playableHand } from '@/engine/turn';
import type { Rng } from '@/engine/rng';
import { dcHeadline, dcSum, dcTotal, type DcAdjustment } from '@/lib/dc-breakdown';
import type { PlayerState } from '@/engine/types';
import { StatSheet } from '@/components/player/StatSheet';
import type { ChallengeContext, ChallengeResolution } from '@/lib/challenge-types';
import type { UseTurnReturn } from '@/lib/use-turn';
import { partitionPendingBurns, type PrepModifier } from '@/lib/turn-machine';
import { useSound } from '@/lib/sound/useSound';
import { avatarArrivesCueFor, avatarGreetingVoicePathFor } from '@/lib/sound/cues';
import { useVoice } from '@/lib/voice/useVoice';
import {
  burnDiscardNarratorPath,
  playerResponseVoicePath,
  verdictVoicePath,
} from '@/lib/voice/paths';
import { AvatarPortrait } from './encounter/AvatarPortrait';
import { DialogueLine } from './encounter/DialogueLine';
import { derivePose, type UiSubPhase } from './encounter/encounter-pose';
import { D20Button } from './encounter/D20Button';
import { SEFIRAH_FRAME_TOKENS } from './encounter/sefirah-frame-tokens';
import { StatReadout } from './encounter/StatReadout';
import { VerdictReveal } from './encounter/VerdictReveal';
import { ColorBloom } from '@/components/atmosphere/ColorBloom';

/**
 * EncounterScreen — replaces `ChallengeModal` (#228) as the visual layer
 * for an arrival at an uncleared Sefirah. Renders one of three layouts
 * based on the engine's `turn.challengeSubPhase`:
 *
 *   prep    — modifier-staging affordances (card-burn / spark-burn /
 *             assist-request). Hot-seat collapses everything into one
 *             "Roll" click; multiplayer dispatches per-step modifier
 *             events so allies see staged modifiers in real time.
 *   resolve — brief d20 animation + outcome reveal (`aria-live="polite"`).
 *   react   — pass: "Continue" advances the turn. fail: choose between
 *             retry (loop back to prep, cumulative burns preserved by
 *             the engine) or accept-setback.
 *
 * The component is the orchestrator's view of `useTurn` — it dispatches
 * via the per-step methods (`prepAddModifier`, `prepConfirm`,
 * `reactRetry`) and reads `turn.challengeSubPhase` /
 * `turn.pendingModifiers` to decide what to render.
 *
 * Engine state is the source of truth. The component carries a small
 * amount of LOCAL UI state — a brief "uiPhase = resolve" lag — to give
 * the d20 animation room to breathe before the engine's "react"
 * sub-phase view replaces it. The engine has already advanced; the
 * UI is showing the animation that the engine's `prep-confirm` step
 * fired internally.
 *
 * Per-Sefirah avatar copy (Epic #117 sub-tickets 1-3) slots into the
 * react sub-state's verdict line; for now the placeholder reads "The
 * Sefirah responds." and is filled in by future tickets.
 */

/**
 * Common (mode-agnostic) prop fields. Mode-specific props are added by
 * the discriminated union below — `mode: 'multiplayer'` requires
 * `player` (its absence in multiplayer would silently drop card-burn
 * / spark-burn dispatches, since the head-of-hand / head-of-sparksHeld
 * lookups bottom out at `[]`). Hot-seat keeps `player` optional for
 * back-compat with the demo / test harnesses that don't construct one.
 */
interface EncounterScreenCommonProps {
  readonly context: ChallengeContext;
  /**
   * Seeded RNG used for the d20 roll. The engine's reducer rolls
   * via `engine/checks.ts:resolveChallenge`; this component
   * pre-rolls a `CheckOutcome` so the player sees the same
   * face the engine commits to state. Each "Roll" click consumes
   * one value from the rng — the prep sub-phase guard prevents a
   * double-consume.
   */
  readonly rng: Rng;
  /** The full `useTurn` return value — read for sub-phase / dispatched for events. */
  readonly turn: UseTurnReturn;
  /**
   * Called when the encounter is fully resolved (pass + Continue,
   * fail + accept-setback). Retry doesn't fire `onResolved` — the
   * engine loops back to prep on its own and the parent stays
   * mounted.
   *
   * The component dispatches the engine event (submitChallenge /
   * acceptChallengeSetback) before invoking `onResolved`, so the
   * parent's reaction to `onResolved` runs against the post-resolve
   * snapshot.
   */
  readonly onResolved: (resolution: ChallengeResolution) => void;
  readonly onCancel?: () => void;
  readonly className?: string;
}

/**
 * Hot-seat: collapses prep-staging into a single click via the
 * `submitChallenge` wrapper. `player` is optional because the
 * wrapper reads the active player from `useTurn`'s state directly,
 * and demo / test harnesses occasionally mount without one.
 */
interface EncounterScreenHotSeatProps extends EncounterScreenCommonProps {
  readonly mode: 'hot-seat';
  /**
   * Active player for the embedded stat sheet. Optional in hot-seat
   * mode — the stat sheet is omitted when not provided.
   */
  readonly player?: PlayerState;
}

/**
 * Multiplayer: each modifier dispatches over the wire as it's
 * staged so allies see the staging in real time. The card-burn /
 * spark-burn synthesisers MUST be able to read the active player's
 * `hand` and `sparksHeld` to construct the per-step events; without
 * a `player` every step click would silently no-op (the lookup
 * bottoms out at `[]`). Required so TypeScript catches the mistake
 * at the call site instead of letting the runtime fail-closed
 * silently.
 */
interface EncounterScreenMultiplayerProps extends EncounterScreenCommonProps {
  readonly mode: 'multiplayer';
  readonly player: PlayerState;
}

export type EncounterScreenProps = EncounterScreenHotSeatProps | EncounterScreenMultiplayerProps;

/**
 * Local UI sub-phase (imported from encounter-pose.ts — single source of
 * truth). Lags the engine's `challengeSubPhase` by one tick during the
 * resolve animation: the engine sets sub-phase to `'react'` immediately
 * on `prep-confirm`, but we want the d20 spin to show before the react
 * choices appear.
 */

const RESOLVE_ANIMATION_MS = 800;

/**
 * Near-zero delay used when `prefers-reduced-motion: reduce` is set.
 * 0ms would skip the React tick and flush the resolve→react sub-state
 * change synchronously inside the click handler, which can interleave
 * badly with other state updates; one tick (50ms is generous) gives
 * React room to commit while still being effectively instantaneous to
 * the player. Mirrors `D20Roll`'s no-animation branch in spirit.
 */
const REDUCED_MOTION_RESOLVE_MS = 50;

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

/** Remove one occurrence of each `exclude` entry from `hand` (multiset difference). */
function withoutEach(hand: readonly number[], exclude: readonly number[]): readonly number[] {
  const out = [...hand];
  for (const arcanum of exclude) {
    const idx = out.indexOf(arcanum);
    if (idx >= 0) out.splice(idx, 1);
  }
  return out;
}

export function EncounterScreen(props: EncounterScreenProps): JSX.Element {
  const { context, rng, mode, turn, onResolved, onCancel, className } = props;
  // `player` is optional in hot-seat, required in multiplayer. After
  // narrowing on `mode` TS would track this — but the consumers below
  // (card-burn / spark-burn synthesisers; embedded StatSheet render)
  // don't need to re-narrow if we just lift it out. The discriminated
  // union ensures multiplayer callers cannot reach this with `player`
  // undefined.
  const player: PlayerState | undefined = props.player;
  const { pantheon } = usePantheon();
  const sefirahData = useMemo(() => sefirahByKey(context.sefirah), [context.sefirah]);
  // Malkuth (no-check) and Kether (collective) don't run a standard
  // d20 challenge. Mirrors the loud-fail in `ChallengeModal` rather
  // than silently rendering DC 0.
  if (sefirahData.challenge.kind !== 'check') {
    throw new Error(
      `EncounterScreen: sefirah "${context.sefirah}" has no stat check (kind: ${sefirahData.challenge.kind})`,
    );
  }
  const baseDC = sefirahData.challenge.dc;

  // Local UI tracking — staged modifier counts for the prep panel, the
  // committed outcome we're animating, and a one-tick `animatingResolve`
  // flag that lags the engine's instant `prep → react` jump just long
  // enough for the d20 spin to play.
  const [stagedAssistIds, setStagedAssistIds] = useState<ReadonlySet<string>>(() => new Set());
  const [stagedCardBurns, setStagedCardBurns] = useState(0);
  const [stagedSparkBurns, setStagedSparkBurns] = useState(0);
  // Shaped exactly like ChallengeModal's `outcome`/`committedModifiers`
  // pair so the resolve / react sub-states have both the d20 face and
  // the modifier breakdown.
  const [resolvedOutcome, setResolvedOutcome] = useState<CheckOutcome | null>(null);
  // #396 — Chesed's gift DC reduction in force when the die was rolled.
  // The engine clears `pendingModifiers` on a pass, so the react panel
  // cannot read the gift count back from state.
  const [rolledGiftCount, setRolledGiftCount] = useState(0);
  const [committedModifiers, setCommittedModifiers] = useState<CheckModifiers | null>(null);
  /**
   * Animation lag flag. The engine sets `challengeSubPhase: 'react'`
   * synchronously inside `prep-confirm`, but visually we want the
   * d20 spin to play before the react choices appear. This flag is
   * `true` for the brief animation window between Roll and the
   * setTimeout firing; it lets `uiSubPhase` (derived) read 'resolve'
   * during that interval even though the engine is already in
   * 'react'.
   */
  const [animatingResolve, setAnimatingResolve] = useState(false);

  // Avatar-voiced verdict / pre-roll player-response copy (#277).
  // The component owns the picker so the rng is consumed at a known
  // moment (player-response: once, on first prep entry per encounter
  // — picked into a ref-backed lazy initializer; verdict: once, on
  // Roll, alongside `rollCheck`). Both reset on a react→prep loopback
  // (retry). Cleared in the same useEffect that clears the staged
  // counters below.
  //
  // `avatarKey` is the narrow union excluding Kether/Malkuth — both
  // are already filtered upstream by the `challenge.kind === 'check'`
  // guard above (Kether is `'collective'`, Malkuth is `'no-check'`).
  // The cast is sound because the throw at line ~172 has already
  // ruled them out.
  const avatarKey = context.sefirah as EncounterAvatarKey;
  // Avatar copy requires a player sign. Kether/Malkuth are already
  // ruled out by the `challenge.kind === 'check'` throw above; no
  // need to re-check here.
  const avatarHasCopy = context.playerSign !== undefined;
  // Pre-roll player line — picked once per encounter. Lazy
  // initializer pulls from the same rng so deterministic seeds
  // produce deterministic copy. Rolls back to undefined on retry
  // (engine react→prep transition).
  // The setter is unused — the player response is picked once at
  // mount via the lazy initializer and never re-set; it's read-only
  // for the encounter's lifetime. (Retry intentionally does NOT
  // re-pick the player line — see the useEffect below.)
  const [playerResponse] = useState<string | undefined>(() => {
    if (!avatarHasCopy || context.playerSign === undefined) return undefined;
    return pickPlayerResponse(pantheon.sefirahPlayerResponses, avatarKey, context.playerSign, rng);
  });
  // Recover the variant index used by pickPlayerResponse so the voice path
  // matches the rendered text. No RNG draw — pure indexOf lookup, so the
  // RNG ordering noted in the framing comment below is unaffected.
  const [playerResponseVariantIndex] = useState<0 | 1 | 2 | undefined>(() => {
    if (!avatarHasCopy || context.playerSign === undefined || playerResponse === undefined) {
      return undefined;
    }
    const variants = pantheon.sefirahPlayerResponses[avatarKey]?.[context.playerSign] ?? [];
    const idx = variants.indexOf(playerResponse);
    if (idx < 0 && process.env.NODE_ENV !== 'production') {
      console.warn(
        '[EncounterScreen] playerResponse not found in variants — voice path will use variant 0',
      );
    }
    return (idx >= 0 && idx <= 2 ? idx : 0) as 0 | 1 | 2;
  });
  // Trial-framing line for the prep stage (#478). Picked ONCE per
  // encounter via the same lazy-initializer pattern as
  // `playerResponse` so the line stays stable across prep ↔ resolve ↔
  // react re-renders, including a `react-retry` loopback. Calls into
  // the same seeded `rng` so deterministic seeds replay deterministic
  // copy. Sign-less callers (demo / tests) hit the placeholder
  // fallback below — see `framingLine` derivation.
  //
  // ⚠️ **Pre-d20 rng-draw ordering matters for seeded tests.** The
  // initializer below consumes one `rng.int(0, 2)` after
  // `playerResponse` has consumed one — both fire before the d20
  // inside `rollCheck`. `PlayScreen.shortcut.test.tsx` calibrates
  // its seeds against this ordering. If you add another pre-Roll
  // rng draw between these two `useState` calls (or before either),
  // rebase the seeds in that file too.
  const [pickedFraming] = useState<string | undefined>(() => {
    if (!avatarHasCopy || context.playerSign === undefined) return undefined;
    return pickFraming(pantheon.sefirahFraming, avatarKey, context.playerSign, rng);
  });
  const [verdictLine, setVerdictLine] = useState<string | undefined>(undefined);
  const [verdictVariantIndex, setVerdictVariantIndex] = useState<0 | 1 | 2 | undefined>(undefined);
  // #228: declared here (before the loopback effect) so stopVoice can be
  // called inside the react→prep transition without a forward reference.
  const { playVoice, stopVoice } = useVoice();
  const firedVoiceForOutcomeRef = useRef<CheckOutcome | null>(null);
  // #482 framing-complete signal. Flips to `true` when `RevealLine`
  // finishes the staggered reveal of the trial-framing line. Surfaced
  // via the `data-framing-complete` attribute on the prep stage so
  // future polish can gate the d20 button on it (the AC's example
  // use case) without that gate landing in this PR — see PR body for
  // the deferral rationale and test-impact survey.
  const [framingComplete, setFramingComplete] = useState(false);
  // Dialogue sequence phase. Drives which line is shown in the
  // DialogueLine bar during prep. Sequencing:
  //   'framing'         → avatar's trial-naming line reveals
  //   'player-response' → zodiac player's response reveals (voice fires)
  //   'ready'           → dialogue done; bar is empty (intentional — the
  //                        PrepPanel is now the visual focus)
  // Resets to 'framing' on retry (same effect that clears stagedCardBurns).
  //
  // Coupling note: `framingComplete` is always set to `true` in the same
  // callback that advances this from 'framing' to 'player-response'/'ready'
  // (see the framing DialogueLine onComplete below). They must stay in sync —
  // `framingComplete` is what `derivePose` reads; `dialoguePhase` is what
  // the bar rendering reads. If you add a path that sets one without the
  // other, the avatar pose and the dialogue bar will diverge.
  const [dialoguePhase, setDialoguePhase] = useState<'framing' | 'player-response' | 'ready'>(
    'framing',
  );
  // #90: burn-discard gate. Set to true when the player has staged card
  // burns and clicks Roll — they must shed one card before the die rolls.
  const [awaitingBurnDiscard, setAwaitingBurnDiscard] = useState(false);
  // #286: selected card in the burn-discard picker (select → confirm flow).
  const [burnDiscardSelected, setBurnDiscardSelected] = useState<number | undefined>(undefined);
  // #353: the picker opens below the prep controls, and its confirm row
  // appears below the cards. Bring each into view inside the dialog's
  // scrolling body as it appears, so neither is ever out of sight.
  const burnPickerRef = useRef<HTMLDivElement>(null);
  const burnConfirmRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!awaitingBurnDiscard) return;
    // With a card selected, the confirm row is the thing to see: on a
    // short viewport the picker is taller than the scrolling body.
    const target =
      burnDiscardSelected !== undefined ? burnConfirmRef.current : burnPickerRef.current;
    target?.scrollIntoView({ block: 'nearest' });
  }, [awaitingBurnDiscard, burnDiscardSelected]);
  // #344: cards already confirmed in the picker this round (N staged
  // burns = N picks). Staged on the engine only once all picks are in.
  const [burnDiscardChosen, setBurnDiscardChosen] = useState<readonly number[]>([]);

  // #332 — Chesed gift staging UI state. Two-step pick flow:
  // idle → pick-card → pick-recipient → idle (card staged).
  const [giftPickStep, setGiftPickStep] = useState<'idle' | 'pick-card' | 'pick-recipient'>('idle');
  const [giftPickCard, setGiftPickCard] = useState<number | undefined>(undefined);

  // Reset staged counters when the engine sub-phase loops back to
  // 'prep' (a `react-retry`). The engine's `pendingModifiers` carries
  // the cumulative card / spark burns from the failed roll forward;
  // our local staged counters are the additional burns this round.
  // Using `useEffect` keyed on `challengeSubPhase` avoids the bug
  // where a stale-prop transition (`challengeSubPhase: 'prep'` while
  // we're animating resolve) trampled the in-flight uiPhase.
  const prevSubPhaseRef = useRef<typeof turn.challengeSubPhase>(turn.challengeSubPhase);
  useEffect(() => {
    const prev = prevSubPhaseRef.current;
    prevSubPhaseRef.current = turn.challengeSubPhase;
    // Retry: engine went react → prep. Clear the per-round staged
    // counters AND the resolved-outcome cache so the prep panel
    // renders fresh.
    if (prev === 'react' && turn.challengeSubPhase === 'prep') {
      setStagedAssistIds(new Set());
      setStagedCardBurns(0);
      setStagedSparkBurns(0);
      setResolvedOutcome(null);
      setCommittedModifiers(null);
      setAnimatingResolve(false);
      setAwaitingBurnDiscard(false);
      setBurnDiscardSelected(undefined);
      setBurnDiscardChosen([]);
      // #321: clear the verdict-cue ref so a retry's new outcome
      // fires its own cue. Without this, a retry that lands on the
      // same boolean (fail → fail) would still be a NEW outcome
      // instance from `rollCheck` and the identity check below
      // would correctly re-fire — but explicitly resetting here
      // keeps the intent obvious in the loopback path.
      // Drop the verdict so the next Roll picks a fresh variant.
      // Player-response stays put — it's pre-roll flavor for the
      // current encounter, and re-picking on every retry would
      // reroll the player's "voice" mid-encounter, which reads
      // wrong. (#277)
      setVerdictLine(undefined);
      setVerdictVariantIndex(undefined);
      // #228: stop any playing verdict voice and clear the voice guard
      // so the next outcome fires a fresh clip. Folded here instead of
      // a separate effect to avoid firing stopVoice on initial mount.
      stopVoice();
      firedVoiceForOutcomeRef.current = null;
      // Reset the framing-complete signal so the retry round shows
      // the avatar speak again from the top. The framing line itself
      // is stable across retries (#478 picks once per encounter via
      // `useState` lazy init), but the reveal animation re-runs.
      setFramingComplete(false);
      // Reset dialogue sequence so framing reveals again on retry.
      setDialoguePhase('framing');
    }
  }, [turn.challengeSubPhase, stopVoice]);

  /**
   * Derived UI sub-phase. Engine truth + animation lag:
   *   - engine 'prep'  → ui 'prep'
   *   - engine 'react' + animatingResolve → ui 'resolve'
   *   - engine 'react' + !animatingResolve → ui 'react'
   * The engine's `'resolve'` sub-phase value never appears in steady
   * state (the reducer transitions through it inside one tick), so
   * we don't read for it here.
   */
  const uiSubPhase: UiSubPhase = (() => {
    if (turn.challengeSubPhase === 'prep') return 'prep';
    if (animatingResolve) return 'resolve';
    return 'react';
  })();
  // #353: each sub-phase starts at the top of the scrolling body; a
  // scroll position left by the release picker means nothing to the
  // resolve or react content that replaces it.
  const bodyRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [uiSubPhase]);

  const pose = derivePose(uiSubPhase, framingComplete, resolvedOutcome);

  // #321: pass / fail cue. Fire once when the verdict reveals — i.e.
  // when the resolve animation finishes and the react sub-state is
  // about to render. The `firedForOutcomeRef` guard ties the cue to
  // a specific outcome instance (resets on retry by the existing
  // `setResolvedOutcome(null)` clear in the prep-loopback effect),
  // so re-renders inside react state don't re-fire.
  const { playSound } = useSound();
  const firedForOutcomeRef = useRef<CheckOutcome | null>(null);
  useEffect(() => {
    if (uiSubPhase !== 'react' || resolvedOutcome === null) return;
    if (firedForOutcomeRef.current === resolvedOutcome) return;
    firedForOutcomeRef.current = resolvedOutcome;
    playSound(resolvedOutcome.pass ? 'encounter-pass' : 'encounter-fail');
  }, [uiSubPhase, resolvedOutcome, playSound]);

  // #228: verdict voice narration. Mirrors the pass/fail cue effect
  // above — same guard pattern so re-renders inside react state don't
  // re-fire, and retry resets fire a fresh voice for the new outcome.
  // (useVoice and firedVoiceForOutcomeRef are declared above the loopback
  // effect so stopVoice can be called in the react→prep transition.)
  useEffect(() => {
    if (uiSubPhase !== 'react' || resolvedOutcome === null) return;
    if (verdictLine === undefined || verdictVariantIndex === undefined) return;
    if (context.playerSign === undefined) return;
    if (firedVoiceForOutcomeRef.current === resolvedOutcome) return;
    firedVoiceForOutcomeRef.current = resolvedOutcome;
    playVoice(
      verdictVoicePath(
        avatarKey,
        context.playerSign,
        resolvedOutcome.pass ? 'pass' : 'fail',
        verdictVariantIndex,
      ),
    );
  }, [
    uiSubPhase,
    resolvedOutcome,
    verdictLine,
    verdictVariantIndex,
    context.playerSign,
    avatarKey,
    playVoice,
  ]);

  // #484: avatar-arrival sting. Fire once on first prep mount per
  // encounter — the moment the avatar's portrait first appears. Does
  // NOT re-fire on a `react → prep` retry; the avatar is already
  // present on retry and another sting would feel like a re-greet.
  // The ref starts `false`, latches `true` after the first fire, and
  // never resets within this component's lifetime (a fresh encounter
  // unmounts + remounts EncounterScreen, getting a fresh ref).
  const avatarStingFiredRef = useRef(false);
  useEffect(() => {
    if (avatarStingFiredRef.current) return;
    if (uiSubPhase !== 'prep') return;
    const cue = avatarArrivesCueFor(context.sefirah);
    if (cue === null) return;
    avatarStingFiredRef.current = true;
    playSound(cue);
  }, [uiSubPhase, context.sefirah, playSound]);

  // Player response voice. Fires once per encounter when the dialogue
  // sequence reaches 'player-response' — after the framing line has
  // revealed. The latch (playerResponseVoiceFiredRef) mirrors the
  // greeting latch: retry resets dialoguePhase back to 'framing', which
  // would normally re-fire this effect on the retry's player-response
  // phase. We suppress that because the player has already "spoken"
  // this encounter — re-voicing on every retry would feel like a loop.
  const playerResponseVoiceFiredRef = useRef(false);
  useEffect(() => {
    if (playerResponseVoiceFiredRef.current) return;
    if (dialoguePhase !== 'player-response') return;
    if (playerResponse === undefined) return;
    if (context.playerSign === undefined || playerResponseVariantIndex === undefined) return;
    playerResponseVoiceFiredRef.current = true;
    playVoice(playerResponseVoicePath(avatarKey, context.playerSign, playerResponseVariantIndex));
  }, [
    dialoguePhase,
    playerResponse,
    avatarKey,
    context.playerSign,
    playerResponseVariantIndex,
    playVoice,
  ]);

  // #230: avatar spoken greeting. Fires once on first prep mount.
  // Returns null for Kether (narrator handled by #231).
  // The player-response voice now fires later (when dialoguePhase ===
  // 'player-response'), so there is no ordering dependency between
  // these two effects — greeting always wins the slot on mount because
  // the player-response effect doesn't run until the framing completes.
  const avatarGreetingFiredRef = useRef(false);
  useEffect(() => {
    if (avatarGreetingFiredRef.current) return;
    if (uiSubPhase !== 'prep') return;
    const path = avatarGreetingVoicePathFor(context.sefirah);
    if (path === null) return;
    avatarGreetingFiredRef.current = true;
    playVoice(path);
  }, [uiSubPhase, context.sefirah, playVoice]);

  // #286: narrator voice for burn-discard picker. Fires once per picker
  // opening; resets on close so a retry re-plays the instruction.
  const burnDiscardVoiceFiredRef = useRef(false);
  useEffect(() => {
    if (!awaitingBurnDiscard) {
      burnDiscardVoiceFiredRef.current = false;
      return;
    }
    if (burnDiscardVoiceFiredRef.current) return;
    burnDiscardVoiceFiredRef.current = true;
    playVoice(burnDiscardNarratorPath());
  }, [awaitingBurnDiscard, playVoice]);

  const effectiveDC = useMemo(() => {
    const soulDoorDelta = context.soulDoorDelta ?? 0;
    return baseDC + (context.shortcut ? SHORTCUT_DC_PENALTY : 0) + soulDoorDelta;
  }, [baseDC, context.shortcut, context.soulDoorDelta]);
  // #396 — once the die is cast, the header and the stat readout show
  // the DC the roll faced: Chesed's gifts have lowered it. In prep the
  // gift preview carries that number.
  const rolledGiftReduction = uiSubPhase === 'prep' ? 0 : chesedGiftDcReduction(rolledGiftCount);
  const soulDoorDelta = context.soulDoorDelta ?? 0;
  const showSoulDoor = soulDoorDelta < 0;
  // #352 — every adjustment behind `shownDC`, in the order it applies.
  // The header and the Soul Door banner both read from this list, so
  // neither can fall behind the other (playtest 2027-01-02: header
  // "DC 8" over a banner still at "DC 13 → 11").
  const dcAdjustments: readonly DcAdjustment[] = [
    { label: 'shortcut', delta: context.shortcut ? SHORTCUT_DC_PENALTY : 0 },
    { label: 'Soul Door', delta: soulDoorDelta },
    { label: rolledGiftCount === 1 ? 'gift' : 'gifts', delta: -rolledGiftReduction },
  ];
  // The shown number comes from the list, so a term added there reaches
  // the header, the stat readout and the result line as well.
  const shownDC = dcTotal(baseDC, dcAdjustments);

  const allies = useMemo(() => context.availableAllies ?? [], [context.availableAllies]);
  const maxCardBurns = context.availableCardBurns ?? 0;
  const maxSparkBurns = context.availableSparkBurns ?? 0;

  // Cumulative burn counts: burns a prior failed roll already consumed
  // (#281 retry semantic) + this round's staged burns. Surfaces "X cards
  // burned, +Y modifier" so the player sees they're stacking. Only the
  // *consumed* entries on `pendingModifiers` are counted — the envelope
  // also carries this round's staged cards once the picker (hot-seat) or
  // the stepper (multiplayer) stages them, and those are already in
  // `stagedCardBurns` (#344).
  const activePlayer = turn.state.players.find((p) => p.id === turn.state.activePlayerId);
  const priorBurns =
    turn.pendingModifiers !== undefined && activePlayer !== undefined
      ? partitionPendingBurns(turn.state, activePlayer)
      : undefined;
  const priorCardBurns = priorBurns?.cardsConsumed.length ?? 0;
  const priorSparkBurns = priorBurns?.sparksConsumed.length ?? 0;
  const cumulativeCardBurns = priorCardBurns + stagedCardBurns;
  const cumulativeSparkBurns = priorSparkBurns + stagedSparkBurns;
  // #345 / #362: the envelope's `retryCount` is the canonical retry
  // flag; prior consumed burns (card OR spark) also count so states
  // without an envelope still show the cumulative block.
  const isRetry =
    (turn.state.encounter?.retryCount ?? 0) > 0 || priorCardBurns > 0 || priorSparkBurns > 0;
  // #345 — mirror the engine's `retry-requires-new-burn` gate: a retry
  // is a burn-and-re-roll, so Roll stays disabled until this round
  // stages at least one new card or Spark burn.
  const retryRequiresBurn = isRetry && stagedCardBurns === 0 && stagedSparkBurns === 0;

  // Mirror the engine's `prep-confirm` gate (turn-machine.ts § tiferet/binah/gevurah-requires-burn):
  // Gevurah, Tiferet, and Binah each require at least one staged card burn when
  // the player has cards. We read from `turn.state.encounter` (not just
  // `context.sefirah`) to match the engine condition exactly — test fixtures
  // that manually construct challenge states without setting `encounter` are
  // unaffected. `maxCardBurns > 0` proxies a non-empty playable hand because
  // PlayScreen sets `availableCardBurns = playableHand(...).length`; if that
  // contract ever changes, revisit these gates.
  const requiresBurnSefirah = (['gevurah', 'tiferet', 'binah'] as const).find(
    (s) => s === turn.state.encounter?.sefirah,
  );
  const requiresBurn =
    requiresBurnSefirah !== undefined && cumulativeCardBurns === 0 && maxCardBurns > 0;

  // #332 — Chesed gift prep derivations.
  const isChesed = context.sefirah === 'chesed';
  const chesedShellActive = isChesed && isHoardingActive(turn.state);
  const stagedGiftCards = turn.state.pendingModifiers.giftCards;
  const giftRecipientCandidates = useMemo(() => {
    const activeId = turn.state.activePlayerId;
    return turn.state.players
      .filter((p) => p.id !== activeId && !isKetherHeld(turn.state, p.id))
      .map((p) => ({ id: p.id, name: p.name }));
  }, [turn.state]);

  const addGiftCard = useCallback(
    (arcanum: number, recipientId: string): void => {
      turn.prepAddModifier({ kind: 'gift-card', arcanum, recipientId });
      setGiftPickStep('idle');
      setGiftPickCard(undefined);
    },
    [turn],
  );

  const removeGiftCard = useCallback(
    (arcanum: number, recipientId: string): void => {
      turn.prepRemoveModifier({ kind: 'gift-card', arcanum, recipientId });
    },
    [turn],
  );

  const hoardingFail = turn.state.encounter?.hoardingFail === true;

  const assistTotal = useMemo(() => {
    return allies
      .filter((a) => stagedAssistIds.has(a.id))
      .reduce((sum, a) => sum + Math.floor(a.stat / 2), 0);
  }, [allies, stagedAssistIds]);

  const projectedTotal =
    context.stat +
    assistTotal +
    cumulativeCardBurns * CARD_BURN_BONUS +
    cumulativeSparkBurns * SPARK_BURN_BONUS;

  const toggleAssist = (allyId: string): void => {
    setStagedAssistIds((prev) => {
      const next = new Set(prev);
      if (next.has(allyId)) {
        next.delete(allyId);
        if (mode === 'multiplayer') {
          turn.prepRemoveModifier({ kind: 'assist-request', allyId });
        }
      } else {
        next.add(allyId);
        if (mode === 'multiplayer') {
          turn.prepAddModifier({ kind: 'assist-request', allyId });
        }
      }
      return next;
    });
  };

  // Stepper change handlers — multiplayer dispatches `prep-add-modifier`
  // / `prep-remove-modifier` events as the count changes so other
  // players see the staging in real time. Hot-seat doesn't go over a
  // wire, so the dispatch is deferred to the Roll click (synthesized
  // by `submitChallenge`).
  const adjustCardBurns = (next: number): void => {
    const clamped = Math.max(0, Math.min(maxCardBurns, next));
    if (mode === 'multiplayer' && clamped !== stagedCardBurns) {
      // Synthesize add/remove events for the diff. Card-burn modifiers
      // need an arcanum; we take from the head of the player's hand
      // (deterministic; matches the hot-seat wrapper).
      const playerHand = player ? playableHand(turn.state, player) : [];
      if (clamped > stagedCardBurns) {
        for (let i = stagedCardBurns; i < clamped; i++) {
          const arcanum = playerHand[i];
          if (arcanum === undefined) break;
          turn.prepAddModifier({ kind: 'card-burn', arcanum });
        }
      } else {
        for (let i = clamped; i < stagedCardBurns; i++) {
          const arcanum = playerHand[i];
          if (arcanum === undefined) break;
          turn.prepRemoveModifier({ kind: 'card-burn', arcanum });
        }
      }
    }
    setStagedCardBurns(clamped);
  };

  const adjustSparkBurns = (next: number): void => {
    const clamped = Math.max(0, Math.min(maxSparkBurns, next));
    if (mode === 'multiplayer' && clamped !== stagedSparkBurns) {
      const heldSparks = player ? Array.from(player.sparksHeld) : [];
      if (clamped > stagedSparkBurns) {
        for (let i = stagedSparkBurns; i < clamped; i++) {
          const sefirah = heldSparks[i];
          if (sefirah === undefined || !player) break;
          turn.prepAddModifier({
            kind: 'spark-burn',
            sefirah,
            sourcePlayerId: player.id,
          });
        }
      } else {
        for (let i = clamped; i < stagedSparkBurns; i++) {
          const sefirah = heldSparks[i];
          if (sefirah === undefined || !player) break;
          turn.prepRemoveModifier({
            kind: 'spark-burn',
            sefirah,
            sourcePlayerId: player.id,
          });
        }
      }
    }
    setStagedSparkBurns(clamped);
  };

  // Stable ref for onResolved so the resolve-timeout doesn't have to
  // depend on the function identity. Mirrors the PlayScreen pattern.
  const onResolvedRef = useRef(onResolved);
  useEffect(() => {
    onResolvedRef.current = onResolved;
  });

  // Track the resolve-animation timer so we can cancel it if the
  // component unmounts mid-spin. Without this an unmount during the
  // 800ms window leaves a queued setTimeout that fires into an
  // unmounted component (React 18 silently drops the setState, but
  // it's still a defensive smell — and tests using fake timers can
  // surface the dangling handle).
  const resolveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    return (): void => {
      if (resolveTimerRef.current !== null) {
        clearTimeout(resolveTimerRef.current);
        resolveTimerRef.current = null;
      }
    };
  }, []);

  const doRoll = (): void => {
    const modifiers: CheckModifiers = {
      assistStats: allies.filter((a) => stagedAssistIds.has(a.id)).map((a) => a.stat),
      // Use cumulative counts so a retry stacks. Engine validates at
      // confirm time and drops anything that no longer applies.
      cardBurns: cumulativeCardBurns,
      sparkBurns: cumulativeSparkBurns,
      shortcutPenalty: context.shortcut ?? false,
      ...(soulDoorDelta !== 0 ? { soulDoorDelta } : {}),
    };
    // Pre-roll the d20 with the same modifiers the engine will use.
    // The engine treats `outcome` as authoritative when supplied, so
    // the displayed face matches state.
    const rolled = rollCheck({
      stat: context.stat,
      dc: baseDC,
      modifiers,
      rng,
    });
    // Chesed with a gift staged unfolds: the engine forces a pass
    // whatever the total (`resolveChallenge`). Show the same verdict,
    // or the screen offers "Accept setback" for a roll the engine
    // passed, which the reducer rejects (#347).
    const unfolds = isChesed && stagedGiftCards.length > 0;
    const outcome = unfolds && !rolled.pass ? { ...rolled, pass: true } : rolled;

    // Hot-seat: collapse the staging into one shot via the
    // `submitChallenge` wrapper. The wrapper synthesizes per-step
    // modifier events from the active player's hand / sparks and
    // confirms with the supplied outcome.
    // Multiplayer: every modifier was already staged via
    // `prepAddModifier` events. Just confirm.
    const confirmed =
      mode === 'hot-seat'
        ? turn.submitChallenge(context.sefirah, modifiers, outcome)
        : turn.prepConfirm(context.sefirah, outcome);
    // #396 — the engine has the last word on pass or fail: it passes
    // every Chesed roll while a gift is staged, whatever the pre-roll
    // says. Show the outcome it settled on, so the dialog never offers
    // Retry or Accept setback for an encounter the engine has passed.
    const settled = confirmed.ok ? confirmed.value.outcome : outcome;
    setResolvedOutcome(settled);
    setRolledGiftCount(isChesed ? stagedGiftCards.length : 0);
    setCommittedModifiers(modifiers);
    // Pick the avatar's verdict variant alongside the d20 (#277) so
    // both come from the same rng and replay deterministically under
    // a seeded test. Skipped when the context has no sign (demo /
    // tests without a player) — the fallback placeholder renders.
    if (avatarHasCopy && context.playerSign !== undefined) {
      const outcomeKey = settled.pass ? 'pass' : 'fail';
      const line = pickVerdict(
        pantheon.sefirahVerdicts,
        avatarKey,
        context.playerSign,
        outcomeKey,
        rng,
      );
      setVerdictLine(line);
      // Recover the variant index so the voice path matches the rendered text.
      const variants =
        pantheon.sefirahVerdicts[avatarKey]?.[context.playerSign]?.[outcomeKey] ?? [];
      const idx = variants.indexOf(line);
      setVerdictVariantIndex((idx >= 0 && idx <= 2 ? idx : 0) as 0 | 1 | 2);
    }
    setAnimatingResolve(true);
    // Lag the engine's already-set 'react' sub-phase by the animation
    // duration so the spin renders before the react choices appear.
    // Honour `prefers-reduced-motion: reduce` — players with motion
    // preferences flip to react immediately (one tick, not 800ms) so
    // they aren't stuck on a static "Rolling…" screen with no visible
    // animation. Mirrors `D20Roll`'s no-animation branch.
    const reduceMotion =
      typeof window !== 'undefined' && window.matchMedia?.(REDUCED_MOTION_QUERY).matches === true;
    const delayMs = reduceMotion ? REDUCED_MOTION_RESOLVE_MS : RESOLVE_ANIMATION_MS;
    if (resolveTimerRef.current !== null) {
      clearTimeout(resolveTimerRef.current);
    }
    resolveTimerRef.current = setTimeout(() => {
      setAnimatingResolve(false);
      resolveTimerRef.current = null;
    }, delayMs);
  };

  // #90 / #344: deferred roll after the release picker. React 18 batches
  // all setState calls in a single event handler; calling doRoll()
  // directly inside handleBurnRelease would let the roll close over the
  // snapshot from before `prepStageCardBurns` committed and silently
  // overwrite the staged cards. This ref is set by handleBurnRelease and
  // cleared by the useLayoutEffect below, which fires on the NEXT render
  // — after the staging has committed — so doRoll() sees the staged
  // burns.
  const pendingRollAfterBurnDiscardRef = useRef(false);
  useLayoutEffect(() => {
    if (!pendingRollAfterBurnDiscardRef.current) return;
    pendingRollAfterBurnDiscardRef.current = false;
    doRoll();
  });

  const handleRoll = (): void => {
    // Defensive: only roll from prep. Without this guard, a double-
    // click between the click handler and the state flush would fire
    // two rolls and consume two values from `rng`.
    if (uiSubPhase !== 'prep') return;
    if (turn.challengeSubPhase !== 'prep') return;
    // #90 / #344: if the player staged card burns this round and still
    // has cards, they pick WHICH cards burn before rolling. Burns from a
    // prior failed attempt are already consumed, so a retry with no new
    // burns skips the picker.
    if (stagedCardBurns > 0 && (player?.hand.length ?? 0) > 0) {
      setAwaitingBurnDiscard(true);
      return;
    }
    doRoll();
  };

  const handleBurnRelease = (arcanum: number): void => {
    if (!player) return;
    const chosen = [...burnDiscardChosen, arcanum];
    setBurnDiscardSelected(undefined);
    if (chosen.length < stagedCardBurns) {
      setBurnDiscardChosen(chosen);
      return;
    }
    // All picks made: these cards are this round's burns. `prep-confirm`
    // consumes exactly them — there is no separate discard (#344).
    turn.prepStageCardBurns(chosen);
    setBurnDiscardChosen([]);
    setAwaitingBurnDiscard(false);
    // Defer the roll to the next render via pendingRollAfterBurnDiscardRef —
    // see the useLayoutEffect above for why doRoll() cannot be called here.
    pendingRollAfterBurnDiscardRef.current = true;
  };

  const handleContinue = (): void => {
    if (resolvedOutcome === null || committedModifiers === null) return;
    if (!resolvedOutcome.pass) {
      throw new Error('EncounterScreen.handleContinue: invoked on a failed outcome');
    }
    onResolvedRef.current({
      pass: true,
      outcome: resolvedOutcome,
      modifiers: committedModifiers,
    });
  };

  const handleRetry = (): void => {
    if (resolvedOutcome === null || committedModifiers === null) return;
    // The engine's reducer loops back to prep with cumulative burns
    // preserved. The parent doesn't need to know — onResolved isn't
    // fired for retry; the encounter stays open. The `useEffect`
    // watching `challengeSubPhase` clears staged counters and the
    // outcome cache when the engine signals the loopback.
    turn.reactRetry();
  };

  const handleAccept = (): void => {
    if (resolvedOutcome === null || committedModifiers === null) return;
    onResolvedRef.current({
      pass: false,
      outcome: resolvedOutcome,
      modifiers: committedModifiers,
      choice: 'accept',
    });
  };

  // Per-Sefirah dramatic framing (#315). Glow recipe + tinted accents
  // come from `SEFIRAH_FRAME_TOKENS`; the non-Kether/Malkuth invariant
  // is enforced by the `challenge.kind === 'check'` throw above.
  const frameTokens = SEFIRAH_FRAME_TOKENS[context.sefirah];

  // Reduced-motion snapshot. Owned at the top so each sub-component
  // gets the same value on the same render — avoids the case where
  // VerdictReveal probes mid-render and disagrees with the parent's
  // resolve-timer branch. Read once on mount + on sub-phase change
  // so a media-query change between roll and verdict doesn't tear.
  const [reducedMotion, setReducedMotion] = useState<boolean>(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mql = window.matchMedia(REDUCED_MOTION_QUERY);
    setReducedMotion(mql.matches);
    // No listener wiring — the flag is read once per encounter
    // sub-state. A user toggling reduced-motion mid-encounter is a
    // rare enough case that re-evaluating per state-change covers
    // it without the listener cleanup overhead.
  }, [uiSubPhase]);

  // The header portrait carries no caption in any sub-state: the
  // player line (prep) and the verdict (pass / fail) are each said
  // once, in the DialogueLine bar, with the speaker name and colour
  // (#354). The portrait itself stays mounted across all three
  // sub-states so its position / breath halo don't reset between them.
  const avatarState: 'prep' | 'pass' | 'fail' =
    uiSubPhase === 'prep' ? 'prep' : resolvedOutcome?.pass === true ? 'pass' : 'fail';
  const avatarNameLabel =
    avatarHasCopy && avatarKey in pantheon.avatarNames
      ? pantheon.avatarNames[avatarKey].primary
      : undefined;

  // Trial-framing line for the prep stage. Sign-aware multi-variant
  // copy from `pickFraming` when the encounter context carries a
  // player sign (#478); falls back to the deterministic per-avatar
  // placeholder from `sefirahFramingPlaceholder` when not (demo /
  // tests). Kether/Malkuth are already ruled out by the
  // `challenge.kind === 'check'` guard at mount time, so the
  // narrowed `avatarKey` lookup is total.
  const framingLine = pickedFraming ?? pantheon.sefirahFramingPlaceholder[avatarKey];

  // "Twist" banner — only Sefirot with shipped per-Sefirah mechanics
  // (#353 Hod Word-Match, #354 Yesod Dream-Peek) get a banner today.
  // The other six are tracked under Epic #475 and will register their
  // copy in `data/sefirah-twists.ts` as those mechanics land.
  const twistLine = sefirahTwist[avatarKey];

  // Player-sign zodiac entry — used for the Soul-Door payoff callout
  // (#315) when the door is open AND the player's sign was carried
  // through context. Falls back to undefined when sign is absent
  // (demo / test contexts); the original red banner still renders.
  const playerSignEntry =
    context.playerSign !== undefined
      ? zodiacSigns.find((s) => s.key === context.playerSign)
      : undefined;

  return (
    <section
      role="dialog"
      aria-modal="true"
      aria-labelledby={`encounter-${context.sefirah}-title`}
      data-encounter-screen
      data-encounter-sub-phase={uiSubPhase}
      data-sefirah={context.sefirah}
      data-mode={mode}
      // Card burns the engine holds for THIS round (still in hand) — the
      // observable proof that a multiplayer stepper click reached the
      // reducer, as opposed to hot-seat's deferred-to-Roll staging.
      data-engine-staged-card-burns={priorBurns?.cardsToConsume.length ?? 0}
      // Border + shadow follow the challenged Sefirah's tokens
      // (`docs/motion.md` § Glow scale). The `bg-ground` keeps the
      // panel itself clearly differentiated from the void
      // substrate underneath.
      className={`relative flex flex-col rounded-lg border bg-ground p-6 text-veil ${frameTokens.frameBorder} ${frameTokens.frameShadow}${className ? ` ${className}` : ''}`}
    >
      {/* #299: Sefirah-keyed bloom behind the encounter content.
          ColorBloom is `position:fixed` so it washes the full viewport
          — the `bg-ground/80` backdrop in PlayScreen absorbs most of it;
          the remainder gives the dialog a warm Sefirah tint. The
          component's own `-z-10` keeps it below all text/controls. */}
      <ColorBloom color={sefirahData.color} position="center" radius={55} intensity={0.22} />
      {/*
        Header row: title block + small avatar. In `prep`, the avatar
        moves down to the stage section (#479) where it leads the
        screen at full size; the header keeps just the title. In
        resolve / react, the small portrait stays in the header so
        its breath halo doesn't reset between those two sub-states.
      */}
      <header className="flex shrink-0 items-start gap-4">
        {uiSubPhase !== 'prep' ? (
          <AvatarPortrait
            sefirah={context.sefirah}
            state={avatarState}
            size="small"
            pose={pose}
            reducedMotion={reducedMotion}
            {...(avatarNameLabel !== undefined ? { avatarName: avatarNameLabel } : {})}
          />
        ) : null}
        <div className="flex-1">
          <h2
            id={`encounter-${context.sefirah}-title`}
            // Header underline is the per-Sefirah accent — a 2px
            // border-bottom in the Sefirah's colour. Picks up the
            // `headerAccent` token so swap is one-line.
            className={`border-b-2 pb-1 font-display text-2xl tracking-widest ${frameTokens.headerAccent}`}
          >
            Challenge: {sefirahData.englishName}
          </h2>
          <p className="mt-1 text-sm opacity-70">
            <span className="font-hebrew">{sefirahData.hebrewName}</span>
            {' · '}
            {/* #352: the banner under the header carries the arithmetic
                when a Soul Door is open; the header then gives only the
                number that sum ends on. */}
            {showSoulDoor ? `DC ${shownDC}` : dcHeadline(baseDC, dcAdjustments)}
          </p>
        </div>
      </header>

      {/*
        #353: the content between the header and the action footer
        scrolls inside the dialog when the host caps the dialog's height
        (`ENCOUNTER_DIALOG_CLASS`), so the title and the actions stay in
        view and the page never scrolls. The negative margins put the
        scroll edge on the dialog's border, not inside its padding, so
        glows are not clipped short of the frame.
      */}
      <div
        ref={bodyRef}
        data-encounter-body
        className="-mx-6 min-h-0 flex-1 overflow-y-auto px-6 pb-2"
      >
        {showSoulDoor ? (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <p
              data-soul-door
              className="rounded border border-illumination/40 bg-illumination/5 px-3 py-1 text-sm"
              style={{ borderColor: sefirahData.color }}
            >
              Soul Door open here: {dcSum(baseDC, dcAdjustments)}
            </p>
            {playerSignEntry !== undefined ? (
              // Sign-glyph payoff (#315 § 6). Renders the player's
              // zodiac glyph (e.g. ♈) next to the existing banner with
              // "Your Star opens this gate." copy — reads as the
              // payoff for the sign-picker choice.
              <span
                data-soul-door-sign
                className="inline-flex items-center gap-2 rounded border border-veil/20 bg-veil/5 px-3 py-1 text-sm"
              >
                <span aria-hidden className="text-lg">
                  {playerSignEntry.glyph}
                </span>
                <span className="opacity-80">Your Star opens this gate.</span>
              </span>
            ) : null}
          </div>
        ) : null}

        {player ? (
          <div className="mt-3 rounded border border-veil/15 bg-ground/60 p-2">
            <StatSheet player={player} mode="compact" activeStat={sefirahData.stat} />
          </div>
        ) : null}

        {/*
        Dramatized stat readout — replaces the old illumination-pill.
        Stat icon at large size with a Sefirah-coloured breath halo,
        display-face number, projected total animating upward as
        allies/burns are staged.
      */}
        <div className="mt-4">
          <StatReadout
            stat={sefirahData.stat}
            statLabel={context.statLabel}
            statValue={context.stat}
            projectedTotal={projectedTotal}
            effectiveDC={shownDC}
            glowClass={frameTokens.frameShadow}
          />
        </div>

        {uiSubPhase === 'prep' ? (
          <>
            {/*
            Prep stage (#479): avatar leads. The portrait sits at stage
            centre. Below it, the DialogueLine bar shows one line at a
            time — first the avatar's trial-framing line, then (after
            it completes) the player's zodiac response. When the Sefirah
            has a shipped per-Sefirah mechanic (#353 Hod, #354 Yesod),
            the "Twist" banner names it below the dialogue.
          */}
            <div
              data-encounter-prep-stage
              data-framing-complete={framingComplete ? 'true' : 'false'}
              className="mt-6 flex flex-col items-center gap-4"
            >
              <AvatarPortrait
                sefirah={context.sefirah}
                state="prep"
                size="stage"
                pose={pose}
                reducedMotion={reducedMotion}
                {...(avatarNameLabel !== undefined ? { avatarName: avatarNameLabel } : {})}
              />
              {dialoguePhase === 'framing' ? (
                <DialogueLine
                  key="framing"
                  speaker={avatarNameLabel ?? 'The Avatar'}
                  line={framingLine}
                  variant="avatar"
                  accentBorderClass={frameTokens.dialogueBorderL}
                  accentSpeakerClass={frameTokens.dialogueSpeakerText}
                  reducedMotion={reducedMotion}
                  onComplete={() => {
                    setFramingComplete(true);
                    setDialoguePhase(playerResponse !== undefined ? 'player-response' : 'ready');
                  }}
                  className="max-w-2xl"
                />
              ) : dialoguePhase === 'player-response' && playerResponse !== undefined ? (
                <DialogueLine
                  key="player-response"
                  speaker={
                    playerSignEntry !== undefined
                      ? `${playerSignEntry.glyph} ${playerSignEntry.name}`
                      : (context.playerSign ?? 'You')
                  }
                  line={playerResponse}
                  variant="player"
                  reducedMotion={reducedMotion}
                  onComplete={() => setDialoguePhase('ready')}
                  className="max-w-2xl"
                />
              ) : null}
              {twistLine !== undefined ? (
                <p
                  data-encounter-twist
                  className={`rounded border px-3 py-1 text-center text-sm ${frameTokens.frameBorder}`}
                >
                  <span className="mr-2 uppercase tracking-widest opacity-60">Twist</span>
                  {twistLine}
                </p>
              ) : null}
            </div>
            <PrepPanel
              mode={mode}
              allies={allies}
              stagedAssistIds={stagedAssistIds}
              toggleAssist={toggleAssist}
              assistTotal={assistTotal}
              stagedCardBurns={stagedCardBurns}
              adjustCardBurns={adjustCardBurns}
              maxCardBurns={maxCardBurns}
              stagedSparkBurns={stagedSparkBurns}
              adjustSparkBurns={adjustSparkBurns}
              maxSparkBurns={maxSparkBurns}
              cumulativeCardBurns={cumulativeCardBurns}
              cumulativeSparkBurns={cumulativeSparkBurns}
              isRetry={isRetry}
              retryRequiresBurn={retryRequiresBurn}
              // `undefined` while the release picker is open: Roll and the
              // burn steppers lock so the pick count can't drift mid-pick (#344).
              onRoll={awaitingBurnDiscard ? undefined : handleRoll}
              frameBorderClass={frameTokens.frameBorder}
              requiresBurn={requiresBurn}
              {...(requiresBurnSefirah !== undefined ? { requiresBurnSefirah } : {})}
              {...(isChesed
                ? {
                    sefirah: context.sefirah,
                    // #347: a card a setback returned this turn is not a gift,
                    // and neither is one already staged for an ally.
                    playerHand: player
                      ? withoutEach(
                          playableHand(turn.state, player),
                          stagedGiftCards.map((g) => g.arcanum),
                        )
                      : [],
                    chesedShellActive,
                    stagedGiftCards,
                    giftPickStep,
                    ...(giftPickCard !== undefined ? { giftPickCard } : {}),
                    onGiftPickStart: () => setGiftPickStep('pick-card'),
                    onGiftCardSelect: (arcanum: number) => {
                      setGiftPickCard(arcanum);
                      setGiftPickStep('pick-recipient');
                    },
                    onGiftRecipientSelect: addGiftCard,
                    onGiftRemove: removeGiftCard,
                    giftRecipientCandidates,
                    alliesAllHeld:
                      turn.state.players.length > 1 && giftRecipientCandidates.length === 0,
                    // The DC the roll faces before the gifts: Soul Door
                    // and shortcut tilts included (#396).
                    dcBeforeGifts: effectiveDC,
                  }
                : {})}
            />
            {awaitingBurnDiscard && player ? (
              <div
                ref={burnPickerRef}
                data-burn-discard-picker
                role="region"
                aria-label="Choose a card to release"
                // `scroll-mb-2`: scrolled into view, the picker keeps the body's
                // bottom padding below it instead of sitting on the frame (#353).
                className={`mt-4 scroll-mb-2 rounded border-2 bg-veil/5 p-4 ${frameTokens.frameBorder}`}
              >
                <p className="mb-1 font-display text-base tracking-widest">
                  Choose a card to release
                  {stagedCardBurns > 1
                    ? ` (${burnDiscardChosen.length + 1} of ${stagedCardBurns})`
                    : ''}
                </p>
                <p className="mb-3 text-xs opacity-60">
                  This card burns for +3 — select it below, then confirm your choice.
                </p>
                <Hand
                  hand={withoutEach(playableHand(turn.state, player), burnDiscardChosen)}
                  visible={true}
                  layout="inline"
                  onCardSelect={(n) => setBurnDiscardSelected(n)}
                  {...(burnDiscardSelected !== undefined
                    ? { selectedArcanum: burnDiscardSelected }
                    : {})}
                  ariaLabel="Cards available to discard"
                />
                {burnDiscardSelected !== undefined ? (
                  <div
                    ref={burnConfirmRef}
                    // `scroll-mb-5`: the picker's padding and bottom border stay
                    // in view below the row (#353).
                    className="mt-3 flex scroll-mb-5 items-center gap-3"
                  >
                    <p className="font-display text-sm">
                      {arcanumByNumber(burnDiscardSelected).name} — confirm release?
                    </p>
                    <button
                      type="button"
                      data-action="confirm-burn-discard"
                      onClick={() => {
                        handleBurnRelease(burnDiscardSelected);
                      }}
                      className={`rounded border px-4 py-1.5 font-display text-sm ${frameTokens.frameBorder} ${frameTokens.buttonGlow}`}
                    >
                      Release this card
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}
          </>
        ) : null}

        {uiSubPhase === 'resolve' && resolvedOutcome !== null ? (
          <ResolvePanel outcome={resolvedOutcome} glowClass={frameTokens.buttonGlow} />
        ) : null}

        {uiSubPhase === 'react' && resolvedOutcome !== null ? (
          <ReactPanel
            outcome={
              // #396 — the pre-roll runs against the DC without Chesed's
              // gift reduction (the engine measures the overflow bonus
              // against that DC). The result line shows the reduced DC,
              // the one the prep panel promised.
              rolledGiftReduction > 0
                ? { ...resolvedOutcome, effectiveDC: shownDC }
                : resolvedOutcome
            }
            reducedMotion={reducedMotion}
            glowClass={frameTokens.buttonGlow}
            {...(avatarHasCopy ? { avatarName: pantheon.avatarNames[avatarKey].primary } : {})}
            {...(verdictLine !== undefined ? { verdictLine } : {})}
          />
        ) : null}
      </div>
      {uiSubPhase === 'prep' ? (
        <PrepActions
          // `undefined` while the release picker is open: Roll stays in
          // place, without a handler, so the count can't drift mid-pick (#344).
          onRoll={awaitingBurnDiscard ? undefined : handleRoll}
          onCancel={onCancel}
          rollBlocked={requiresBurn || retryRequiresBurn}
          glowClass={frameTokens.buttonGlow}
        />
      ) : null}
      {uiSubPhase === 'react' && resolvedOutcome !== null ? (
        <ReactActions
          pass={resolvedOutcome.pass}
          onContinue={handleContinue}
          onRetry={handleRetry}
          onAccept={handleAccept}
          glowClass={frameTokens.buttonGlow}
          canRetry={maxCardBurns > 0 || maxSparkBurns > 0}
          hasBurned={cumulativeCardBurns + cumulativeSparkBurns > 0}
          hoardingFail={hoardingFail}
        />
      ) : null}
    </section>
  );
}

/**
 * Footer class for the dialog's primary actions (#353). The footer is a
 * sibling of the scrolling body, so Roll, Continue, Retry and Accept
 * stay in view however tall the content above them grows.
 */
const ACTION_FOOTER_CLASS = 'flex shrink-0 items-center justify-center gap-4 pt-4';

interface PrepActionsProps {
  /** `undefined` means the release picker is open: Roll is frozen (#344). */
  readonly onRoll: (() => void) | undefined;
  readonly onCancel: (() => void) | undefined;
  /** A burn is owed before the roll: the Sefirah demands one, or this is a retry (#345). */
  readonly rollBlocked: boolean;
  readonly glowClass: string;
}

function PrepActions({ onRoll, onCancel, rollBlocked, glowClass }: PrepActionsProps): JSX.Element {
  return (
    <div data-encounter-actions className={ACTION_FOOTER_CLASS}>
      <D20Button
        state="idle"
        glowClass={glowClass}
        {...(onRoll !== undefined && !rollBlocked ? { onClick: onRoll } : {})}
        disabled={rollBlocked || onRoll === undefined}
        caption="Roll"
      />
      {onCancel ? (
        <button
          type="button"
          onClick={onCancel}
          data-action="cancel"
          className="rounded border border-veil/30 px-4 py-2 text-sm"
        >
          Cancel
        </button>
      ) : null}
    </div>
  );
}

interface ReactActionsProps {
  readonly pass: boolean;
  readonly onContinue: () => void;
  readonly onRetry: () => void;
  readonly onAccept: () => void;
  readonly glowClass: string;
  /**
   * #345 — false when the player holds no cards and no Sparks: the
   * retry could never confirm (`retry-requires-new-burn`), so the
   * button is hidden and only Accept setback remains.
   */
  readonly canRetry: boolean;
  /** #345 — whether any burn has been paid this encounter; drives the retry label. */
  readonly hasBurned: boolean;
  /**
   * #332 — Chesed hoarding fail. When true, hide the retry button and
   * change the accept copy to show the +2 Separation penalty.
   */
  readonly hoardingFail: boolean;
}

function ReactActions({
  pass,
  onContinue,
  onRetry,
  onAccept,
  glowClass,
  canRetry,
  hasBurned,
  hoardingFail,
}: ReactActionsProps): JSX.Element {
  return (
    <div data-encounter-actions className={`${ACTION_FOOTER_CLASS} gap-2`}>
      {pass ? (
        <button
          type="button"
          onClick={onContinue}
          data-action="continue"
          // Pass action: bright Tiferet-gold button so the success
          // path reads as the rewarded one.
          className="rounded bg-illumination px-4 py-2 font-display tracking-widest text-ground shadow-glow-tiferet focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-illumination/80"
        >
          Continue
        </button>
      ) : (
        <>
          {!hoardingFail && canRetry ? (
            <button
              type="button"
              onClick={onRetry}
              data-fail-choice="retry"
              // Fail / retry: bright option — burn-another-card is the
              // active choice. Borders use the Sefirah glow so it
              // stays themed.
              className={`rounded border border-illumination px-4 py-2 text-sm ${glowClass}`}
            >
              {hasBurned ? 'Burn another card to retry' : 'Burn a card to retry'}
            </button>
          ) : null}
          <button
            type="button"
            onClick={onAccept}
            data-fail-choice="accept"
            // Fail / accept: dim/heavy — visually the resigned option.
            className="rounded bg-veil/10 px-4 py-2 text-sm opacity-70"
          >
            {hoardingFail ? 'Accept setback (+2 Separation)' : 'Accept setback'}
          </button>
        </>
      )}
    </div>
  );
}

interface PrepPanelProps {
  readonly mode: 'hot-seat' | 'multiplayer';
  readonly allies: readonly {
    readonly id: string;
    readonly name: string;
    readonly stat: number;
  }[];
  readonly stagedAssistIds: ReadonlySet<string>;
  readonly toggleAssist: (id: string) => void;
  readonly assistTotal: number;
  readonly stagedCardBurns: number;
  readonly adjustCardBurns: (n: number) => void;
  readonly maxCardBurns: number;
  readonly stagedSparkBurns: number;
  readonly adjustSparkBurns: (n: number) => void;
  readonly maxSparkBurns: number;
  readonly cumulativeCardBurns: number;
  readonly cumulativeSparkBurns: number;
  readonly isRetry: boolean;
  /**
   * #345 — true on a retried attempt with no new burn staged this round.
   * Roll is disabled and a callout explains the cost; mirrors the
   * engine's `retry-requires-new-burn` rejection.
   */
  readonly retryRequiresBurn: boolean;
  /**
   * `undefined` means "the release picker is open" — the only reason the
   * caller withholds it. Roll AND the burn steppers lock on it (#344), so
   * don't pass `undefined` for any other reason without splitting the prop.
   */
  readonly onRoll: (() => void) | undefined;
  /** Sefirah-coloured border class for the burn-required hint callout. */
  readonly frameBorderClass: string;
  /**
   * When true, the Roll button is disabled and a prominent callout is
   * shown — the current Sefirah (Gevurah / Tiferet / Binah) requires at
   * least one staged card burn before `prep-confirm` will accept the roll.
   * Mirrors the engine gate in `turn-machine.ts` so the player sees why
   * clicking does nothing.
   */
  readonly requiresBurn?: boolean;
  /** Which Sefirah triggered the gate — drives the hint copy. */
  readonly requiresBurnSefirah?: 'gevurah' | 'tiferet' | 'binah';
  // #332 — Chesed gift staging props. Only passed when sefirah === 'chesed'.
  readonly sefirah?: string;
  readonly playerHand?: readonly number[];
  readonly chesedShellActive?: boolean;
  readonly stagedGiftCards?: readonly {
    readonly arcanum: number;
    readonly recipientId: string;
  }[];
  readonly giftPickStep?: 'idle' | 'pick-card' | 'pick-recipient';
  readonly giftPickCard?: number;
  readonly onGiftPickStart?: () => void;
  readonly onGiftCardSelect?: (arcanum: number) => void;
  readonly onGiftRecipientSelect?: (arcanum: number, recipientId: string) => void;
  readonly onGiftRemove?: (arcanum: number, recipientId: string) => void;
  readonly giftRecipientCandidates?: readonly { readonly id: string; readonly name: string }[];
  /** #349 — there are allies, and every one of them is Kether-held (cannot receive a gift). */
  readonly alliesAllHeld?: boolean;
  /** #396 — the DC before Chesed's gifts lower it; the gift preview starts from it. */
  readonly dcBeforeGifts?: number;
}

function PrepPanel(props: PrepPanelProps): JSX.Element {
  // #315: `projectedTotal` and `effectiveDC` previously rendered
  // in the prep-panel "Projected before d20" footer; that block is
  // gone — the new `StatReadout` (rendered by the parent above
  // this panel) carries the canonical [data-projected-total]
  // surface. PrepPanel no longer needs either field.
  const {
    mode,
    allies,
    stagedAssistIds,
    toggleAssist,
    assistTotal,
    stagedCardBurns,
    adjustCardBurns,
    maxCardBurns,
    stagedSparkBurns,
    adjustSparkBurns,
    maxSparkBurns,
    cumulativeCardBurns,
    cumulativeSparkBurns,
    isRetry,
    retryRequiresBurn,
    onRoll,
    frameBorderClass,
    requiresBurn,
    requiresBurnSefirah,
    sefirah,
    playerHand,
    chesedShellActive,
    stagedGiftCards,
    giftPickStep,
    giftPickCard,
    onGiftPickStart,
    onGiftCardSelect,
    onGiftRecipientSelect,
    onGiftRemove,
    giftRecipientCandidates,
    alliesAllHeld,
    dcBeforeGifts,
  } = props;
  return (
    <div className="mt-4 space-y-4" data-encounter-prep>
      {isRetry ? (
        // Retry context — the player is stacking burns on top of a
        // failed-roll's preserved cumulative count. Surface what's
        // already locked in by the engine so they can see they're
        // stacking, not double-paying.
        <p
          data-cumulative-burns
          className="rounded border border-veil/20 bg-veil/5 px-3 py-1 text-xs opacity-80"
        >
          {cumulativeCardBurns} cards burned, +
          {cumulativeCardBurns * CARD_BURN_BONUS + cumulativeSparkBurns * SPARK_BURN_BONUS}
          {' modifier'}
        </p>
      ) : null}

      {allies.length > 0 ? (
        <fieldset data-modifier="assist">
          <legend className="text-xs uppercase tracking-widest opacity-60">
            Allies (each adds half their stat, rounded down)
          </legend>
          <div className="mt-1 flex flex-wrap gap-2">
            {allies.map((ally) => {
              const checked = stagedAssistIds.has(ally.id);
              return (
                <label
                  key={ally.id}
                  data-ally={ally.id}
                  className={`flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-sm ring-1 ${
                    checked ? 'ring-illumination' : 'ring-veil/20'
                  }`}
                >
                  <input type="checkbox" checked={checked} onChange={() => toggleAssist(ally.id)} />
                  {ally.name} (+{Math.floor(ally.stat / 2)})
                  {mode === 'multiplayer' && checked ? (
                    // Multiplayer: surface the offering state so allies
                    // know their assist is staged. Hot-seat doesn't
                    // need this — there's no remote ally to coordinate
                    // with on a single device.
                    <span data-ally-offering className="ml-1 text-xs opacity-70">
                      (offering +{Math.floor(ally.stat / 2)} stat)
                    </span>
                  ) : null}
                </label>
              );
            })}
          </div>
          <p className="mt-1 text-xs opacity-60">
            Assist contribution: <span data-assist-total>+{assistTotal}</span>
          </p>
        </fieldset>
      ) : null}

      {sefirah === 'chesed' ? (
        <fieldset data-modifier="gift-card">
          <legend className="text-xs uppercase tracking-widest opacity-60">
            Chesed unfolds. Give to lower the threshold.
          </legend>
          {chesedShellActive ? (
            <p data-shell-blocked className="mt-1 text-xs opacity-70">
              The Hoarding seals the exchange. No gifts flow.
            </p>
          ) : (playerHand ?? []).length === 0 && (stagedGiftCards ?? []).length === 0 ? (
            <p data-empty-hand className="mt-1 text-xs opacity-70">
              Chesed asks nothing. Pass freely.
            </p>
          ) : (
            <div className="mt-1 space-y-1">
              {(stagedGiftCards ?? []).map((g, i) => (
                <div key={i} className="flex items-center gap-2 text-sm">
                  <span>Card {g.arcanum}</span>
                  <span className="opacity-60">→</span>
                  <span>
                    {(giftRecipientCandidates ?? []).find((r) => r.id === g.recipientId)?.name ??
                      g.recipientId}
                  </span>
                  <button
                    type="button"
                    onClick={() => onGiftRemove?.(g.arcanum, g.recipientId)}
                    className="ml-auto text-xs opacity-60 hover:opacity-100"
                  >
                    Remove
                  </button>
                </div>
              ))}
              {alliesAllHeld === true ? (
                // #349: a Kether-held ally cannot receive a gift (#376).
                <p data-no-gift-recipient className="text-xs opacity-70">
                  No ally can receive a gift: everyone else waits at the Crown.
                </p>
              ) : giftPickStep === 'idle' ? (
                <button
                  type="button"
                  data-action="add-gift"
                  onClick={() => onGiftPickStart?.()}
                  className="text-xs underline opacity-70"
                >
                  Add a gift
                </button>
              ) : giftPickStep === 'pick-card' ? (
                <Hand
                  hand={playerHand ?? []}
                  visible
                  layout="inline"
                  onCardSelect={(n) => onGiftCardSelect?.(n)}
                  ariaLabel="Select a card to gift"
                />
              ) : (
                <div className="flex flex-wrap gap-1">
                  {(giftRecipientCandidates ?? []).map((ally) => (
                    <button
                      key={ally.id}
                      type="button"
                      onClick={() =>
                        giftPickCard !== undefined && onGiftRecipientSelect?.(giftPickCard, ally.id)
                      }
                      className="rounded border border-veil/30 px-3 py-1 text-sm"
                    >
                      {ally.name}
                    </button>
                  ))}
                </div>
              )}
              {(stagedGiftCards ?? []).length > 0 && dcBeforeGifts !== undefined ? (
                <p data-dc-preview className="text-xs opacity-70">
                  DC {dcBeforeGifts} →{' '}
                  {dcBeforeGifts - chesedGiftDcReduction((stagedGiftCards ?? []).length)} (
                  {(stagedGiftCards ?? []).length} gift
                  {(stagedGiftCards ?? []).length !== 1 ? 's' : ''})
                </p>
              ) : null}
            </div>
          )}
        </fieldset>
      ) : null}

      <Stepper
        kind="cardBurns"
        label={`Burn cards (+${CARD_BURN_BONUS} each)`}
        value={stagedCardBurns}
        max={maxCardBurns}
        onChange={adjustCardBurns}
        locked={onRoll === undefined}
      />
      <Stepper
        kind="sparkBurns"
        label={`Burn sparks (+${SPARK_BURN_BONUS} each)`}
        value={stagedSparkBurns}
        max={maxSparkBurns}
        onChange={adjustSparkBurns}
        locked={onRoll === undefined}
      />

      {requiresBurn === true ? (
        <div
          data-requires-burn
          className={`rounded border-l-4 bg-veil/10 px-4 py-3 text-sm ${frameBorderClass}`}
        >
          {requiresBurnSefirah === 'gevurah'
            ? 'Gevurah demands a sacrifice — burn at least one card before you roll.'
            : requiresBurnSefirah === 'tiferet'
              ? 'Tiferet weighs the cost — burn at least one card before you roll.'
              : requiresBurnSefirah === 'binah'
                ? 'Binah sits with the loss — burn at least one card before you roll.'
                : 'Burn at least one card before you roll.'}
        </div>
      ) : retryRequiresBurn ? (
        <div
          data-retry-requires-burn
          className={`rounded border-l-4 bg-veil/10 px-4 py-3 text-sm ${frameBorderClass}`}
        >
          A retry costs a sacrifice — burn a card or a Spark before you roll again.
        </div>
      ) : null}
    </div>
  );
}

interface StepperProps {
  readonly kind: 'cardBurns' | 'sparkBurns';
  readonly label: string;
  readonly value: number;
  readonly max: number;
  readonly onChange: (n: number) => void;
  /** Freeze both buttons — the release picker is open and the count is committed (#344). */
  readonly locked: boolean;
}

function Stepper({ kind, label, value, max, onChange, locked }: StepperProps): JSX.Element {
  const dec = (): void => onChange(Math.max(0, value - 1));
  const inc = (): void => onChange(Math.min(max, value + 1));
  return (
    <div className="flex items-center justify-between" data-stepper={kind}>
      <span className="text-sm">{label}</span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={dec}
          aria-label={`Decrease ${label}`}
          disabled={locked || value === 0}
          className="h-7 w-7 rounded border border-veil/30 disabled:opacity-30"
        >
          −
        </button>
        <span data-stepper-value={kind} className="w-6 text-center font-display tabular-nums">
          {value}
        </span>
        <button
          type="button"
          onClick={inc}
          aria-label={`Increase ${label}`}
          disabled={locked || value >= max}
          className="h-7 w-7 rounded border border-veil/30 disabled:opacity-30"
        >
          +
        </button>
        <span className="text-xs opacity-50">/ {max}</span>
      </div>
    </div>
  );
}

/**
 * How far Chesed's staged gifts lower the DC: 2 for the first gift, 1
 * for each further one, capped. Mirrors the engine's own fold
 * (`resolveChallenge`, "Chesed Overflow").
 */
function chesedGiftDcReduction(giftCount: number): number {
  return giftCount > 0 ? Math.min(giftCount + 1, CHESED_DC_REDUCTION_CAP) : 0;
}

interface ResolvePanelProps {
  readonly outcome: CheckOutcome;
  readonly glowClass: string;
}

function ResolvePanel({ outcome, glowClass }: ResolvePanelProps): JSX.Element {
  return (
    <div className="mt-6 flex flex-col items-center gap-3" data-encounter-resolve>
      <D20Button
        state="rolling"
        value={outcome.rolled}
        glowClass={glowClass}
        caption="Rolling…"
        disabled
      />
      <div
        // The d20 face is the only unambiguous status the resolve
        // sub-state can announce — modifier breakdown text appears in
        // the react sub-state once the spin settles. Keeping the
        // live region empty during the spin means screen readers don't
        // announce a stale value mid-roll.
        role="status"
        aria-live="polite"
        className="text-xs uppercase tracking-widest opacity-70"
        data-encounter-resolve-status
      >
        Rolling…
      </div>
      <ModifierStack outcome={outcome} />
    </div>
  );
}

function ModifierStack({ outcome }: { outcome: CheckOutcome }): JSX.Element {
  return (
    <ul data-modifier-stack className="mt-1 flex flex-wrap justify-center gap-2 text-xs opacity-80">
      <li data-stack-item="stat">+{outcome.statContribution} stat</li>
      {outcome.modifierBreakdown.cardBurn > 0 ? (
        <li data-stack-item="card-burn">+{outcome.modifierBreakdown.cardBurn} cards</li>
      ) : null}
      {outcome.modifierBreakdown.sparkBurn > 0 ? (
        <li data-stack-item="spark-burn">+{outcome.modifierBreakdown.sparkBurn} spark</li>
      ) : null}
      {outcome.modifierBreakdown.assist > 0 ? (
        <li data-stack-item="assist">+{outcome.modifierBreakdown.assist} ally</li>
      ) : null}
    </ul>
  );
}

interface ReactPanelProps {
  readonly outcome: CheckOutcome;
  readonly reducedMotion: boolean;
  readonly glowClass: string;
  /**
   * Greek avatar name (e.g. "Hermes", "Demeter"). Optional — when
   * absent (demo / tests without a player sign), the placeholder
   * "The gate considers you." line is rendered instead. Roman names
   * (and any future-pantheon names) live on the active `Pantheon`
   * object via `usePantheon()` (#293 — Phase A2/#548 added the hook,
   * Phase A3/#549 wired consumers).
   */
  readonly avatarName?: string;
  /**
   * The picked verdict line for this (sefirah, sign, outcome).
   * Owned by the parent so the picker's rng consumption is colocated
   * with the d20 roll. Optional — placeholder fallback as above.
   */
  readonly verdictLine?: string;
}

function ReactPanel({
  outcome,
  reducedMotion,
  glowClass,
  avatarName,
  verdictLine,
}: ReactPanelProps): JSX.Element {
  return (
    <div className="mt-6 flex flex-col items-center gap-3" data-encounter-react>
      <D20Button
        state="settled"
        value={outcome.rolled}
        result={outcome.pass ? 'pass' : 'fail'}
        glowClass={glowClass}
        caption={`${outcome.total} vs ${outcome.effectiveDC}`}
        disabled
      />
      <div
        role="status"
        aria-live="polite"
        data-result={outcome.pass ? 'pass' : 'fail'}
        className="text-center font-display tracking-widest"
      >
        <span className="text-2xl">
          {outcome.rolled} + {outcome.statContribution} +{' '}
          {outcome.modifierBreakdown.assist +
            outcome.modifierBreakdown.cardBurn +
            outcome.modifierBreakdown.sparkBurn}{' '}
          = <span data-total>{outcome.total}</span> vs {outcome.effectiveDC}
        </span>
        <p className="mt-1 text-sm opacity-80">{outcome.pass ? 'Pass' : 'Fail'}</p>
        {outcome.pass && outcome.total < outcome.effectiveDC ? (
          // #396 — only Chesed's forced pass (a gift staged) passes a
          // total below the DC. Say why, or the line reads as a mistake.
          <p data-forced-pass className="mt-1 text-xs normal-case tracking-normal opacity-70">
            A gift is given: Chesed can never fail, only unfold.
          </p>
        ) : null}
      </div>
      <VerdictReveal
        outcome={outcome}
        reducedMotion={reducedMotion}
        {...(avatarName !== undefined ? { avatarName } : {})}
        {...(verdictLine !== undefined ? { verdictLine } : {})}
      />
    </div>
  );
}

// Re-export the modifier shape so callers can construct one without
// digging into `lib/turn-machine`.
export type { PrepModifier };
