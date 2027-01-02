import { describe, expect, it, vi, beforeEach } from 'vitest';
import type * as SupabaseModule from '@/lib/supabase';
import { serializeGameState } from '@/lib/supabase';
import { makeFullGame } from '@/test/fixtures';
import {
  createMockBrowserClient,
  createMockServiceClient,
  makeInMemoryDb,
  type InMemoryDb,
} from '@/lib/__tests__/test-helpers/in-memory-supabase';

/**
 * Integration test for the multiplayer pipeline. Drives `POST /start`
 * then a sequence of `POST /events` against a SHARED in-memory db
 * — the same `InMemoryDb` object backs both the caller-auth client
 * and the service-role client, so writes from the start route are
 * visible to the events route.
 *
 * What this catches that the per-route unit tests cannot:
 *   - Last-event-id incrementing across multiple events.
 *   - Audit rows from rejected events surviving to the next call.
 *   - End-turn rotating activePlayerId in a way that affects the
 *     next event's authorize gate.
 *   - Snapshot state evolving across the start → events sequence.
 *
 * The shared in-memory shim is the abstraction T3 (#89) will mirror
 * against a real local Supabase. RLS-correctness lives there.
 */

let db: InMemoryDb;
let callerId = 'p1';

// Subtle: the mock factory captures `db` and `callerId` from this
// module's `let` bindings BY REFERENCE — the route call resolves
// them at request time, not at vi.mock-hoist time. A test that
// reassigns `callerId` mid-test will be reflected in the next route
// call. Do not snapshot these into a `beforeAll` helper or extract
// the factory: the closure dependency is load-bearing.
vi.mock('@/lib/supabase', async (importActual) => {
  const actual = await importActual<typeof SupabaseModule>();
  return {
    ...actual,
    createSupabaseServerClient: () => createMockBrowserClient(db, { callerId }),
    createSupabaseServiceClient: () => createMockServiceClient(db),
  };
});

// Imports MUST come after vi.mock so the routes pick up the mocked
// supabase module on first import.
import { POST as POST_START } from '../rooms/[code]/start/route';
import { POST as POST_EVENTS } from '../rooms/[code]/events/route';

interface RouteResponse {
  readonly status: number;
  readonly body: unknown;
}

async function callStart(code: string): Promise<RouteResponse> {
  const req = new Request(`http://localhost/api/rooms/${code}/start`, {
    method: 'POST',
    headers: {
      authorization: `Bearer test-token-${callerId}`,
      'content-type': 'application/json',
    },
  });
  const res = await POST_START(req, { params: { code } });
  return { status: res.status, body: await res.json() };
}

async function callEvent(code: string, action: unknown): Promise<RouteResponse> {
  const req = new Request(`http://localhost/api/rooms/${code}/events`, {
    method: 'POST',
    headers: {
      authorization: `Bearer test-token-${callerId}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify(action),
  });
  const res = await POST_EVENTS(req, { params: { code } });
  return { status: res.status, body: await res.json() };
}

/**
 * #357 note: end-turn is accepted from a fresh `'move'` phase now,
 * so this helper is no longer needed for the rotation to land. It
 * stays because the tests below pin the `'end'`-phase path.
 *
 * #522: flip the live in-memory snapshot's phase to `'end'`. The
 * `/start` route lands the snapshot at `'move'` (the engine's setup
 * default), and post-rotation `applyClientAction` resets it to
 * `'move'` for the new active player. Tests that exercise repeated
 * `end-turn` calls (seat-rotation plumbing, last_event_id increment)
 * are not testing the wrong-phase gate; this helper steps around it
 * minimally without rewriting the test in terms of meditate→end-turn.
 */
function forceSnapshotPhaseEnd(): void {
  const row = db.game_states[0];
  if (row === undefined) return;
  // GameStateRow.snapshot is readonly; rewrite the row in place.
  db.game_states[0] = { ...row, snapshot: { ...row.snapshot, phase: 'end' } };
}

/** Seed a 2-player lobby keyed by code. host_id = p1, other = p2. */
function seedLobby(code: string): void {
  db.rooms.push({
    id: 'room-uuid',
    code,
    host_id: 'p1',
    state: 'lobby',
    created_at: 't',
    started_at: null,
    finished_at: null,
    paused_at: null,
  });
  db.players.push({
    id: 'p1',
    room_id: 'room-uuid',
    nickname: 'Alex',
    zodiac_sign: 'aries',
    ready: true,
    seat: 0,
    joined_at: 't',
  });
  db.players.push({
    id: 'p2',
    room_id: 'room-uuid',
    nickname: 'Bea',
    zodiac_sign: 'leo',
    ready: true,
    seat: 1,
    joined_at: 't',
  });
}

describe('multiplayer flow — start → events integration', () => {
  beforeEach(() => {
    db = makeInMemoryDb();
    callerId = 'p1';
  });

  it('start → game_states snapshot exists; room state flips to playing', async () => {
    seedLobby('ABCDEF');
    const res = await callStart('ABCDEF');
    expect(res.status).toBe(200);
    expect(db.game_states).toHaveLength(1);
    const snapshot = db.game_states[0];
    expect(snapshot?.last_event_id).toBe(0);
    expect(db.rooms[0]?.state).toBe('playing');
  });

  it('first event after start updates last_event_id and snapshot', async () => {
    seedLobby('ABCDEF');
    await callStart('ABCDEF');

    // (Historical, pre-#357: end-turn was refused from a fresh 'move'.)
    // #522: end-turn now rejects from phase 'move' without
    // meditatedThisTurn. The start route lands the snapshot at
    // phase 'move'; force it to 'end' so this test exercises the
    // events-pipeline plumbing rather than the new wrong-phase
    // guard. (The rotation contract — last_event_id / snapshot
    // update / seat advance — is what the test is really pinning.)
    forceSnapshotPhaseEnd();
    // Active player (p1) ends their turn — the simplest action that
    // mutates snapshot without needing a card / move-path lookup.
    const res = await callEvent('ABCDEF', {
      kind: 'end-turn',
      playerId: 'p1',
    });
    expect(res.status).toBe(200);

    // game_events row appended, last_event_id advanced.
    expect(db.game_events).toHaveLength(1);
    expect(db.game_events[0]?.event_type).toBe('end-turn');
    const snapshot = db.game_states[0];
    expect(snapshot?.last_event_id).toBe(1);
    // active id rotated p1 → p2.
    expect(snapshot?.snapshot.activePlayerId).toBe('p2');
  });

  it('non-active player rejection writes a rejected: audit row + leaves snapshot untouched', async () => {
    seedLobby('ABCDEF');
    await callStart('ABCDEF');

    // p2 tries to end turn — but p1 is active.
    callerId = 'p2';
    const res = await callEvent('ABCDEF', {
      kind: 'end-turn',
      playerId: 'p2',
    });
    expect(res.status).toBe(403);

    // Audit row exists with `rejected:end-turn` event_type. The
    // count assertion guards against a regression that would write
    // BOTH an accepted event and a rejected audit row.
    expect(db.game_events).toHaveLength(1);
    const audit = db.game_events.find((e) => e.event_type === 'rejected:end-turn');
    expect(audit).toBeDefined();
    expect(audit?.player_id).toBe('p2');

    // Snapshot's last_event_id is still 0 (rejected event does not
    // count toward the engine sequence; only the audit insert
    // happened).
    expect(db.game_states[0]?.last_event_id).toBe(0);
    // activePlayerId still p1.
    expect(db.game_states[0]?.snapshot.activePlayerId).toBe('p1');
  });

  it('meditate then end-turn rotates the seat (real move-phase exit, #522)', async () => {
    // Reviewer flagged on #522 that `forceSnapshotPhaseEnd` lets the
    // sibling rotation tests bypass the only legitimate move-phase
    // path to end-turn (meditate → meditatedThisTurn=true → end-turn
    // allowed). This test pins that real path end-to-end through the
    // events route — meditate first, then end-turn — without
    // forcing the snapshot phase.
    seedLobby('ABCDEF');
    await callStart('ABCDEF');

    callerId = 'p1';
    const meditate = await callEvent('ABCDEF', {
      kind: 'meditate',
      playerId: 'p1',
    });
    expect(meditate.status).toBe(200);
    // After meditate, snapshot stays in 'move' but meditatedThisTurn
    // is true; the gate's #503 affordance lets end-turn through.
    const afterMeditate = db.game_states[0]?.snapshot;
    expect(afterMeditate?.phase).toBe('move');
    expect(afterMeditate?.meditatedThisTurn).toBe(true);

    const endTurn = await callEvent('ABCDEF', {
      kind: 'end-turn',
      playerId: 'p1',
    });
    expect(endTurn.status).toBe(200);
    expect(db.game_states[0]?.snapshot.activePlayerId).toBe('p2');
  });

  it('full turn cycle: end-turn rotates p1 → p2 → p1 across two events', async () => {
    seedLobby('ABCDEF');
    await callStart('ABCDEF');

    callerId = 'p1';
    // #522: see "first event after start" — force phase to 'end'
    // before each end-turn since the dispatcher resets it to 'move'
    // for the new active player after each rotation.
    forceSnapshotPhaseEnd();
    const r1 = await callEvent('ABCDEF', {
      kind: 'end-turn',
      playerId: 'p1',
    });
    expect(r1.status).toBe(200);
    expect(db.game_states[0]?.snapshot.activePlayerId).toBe('p2');

    callerId = 'p2';
    forceSnapshotPhaseEnd();
    const r2 = await callEvent('ABCDEF', {
      kind: 'end-turn',
      playerId: 'p2',
    });
    expect(r2.status).toBe(200);
    expect(db.game_states[0]?.snapshot.activePlayerId).toBe('p1');

    // Both events present in the log; ids strictly increasing.
    expect(db.game_events).toHaveLength(2);
    expect(db.game_events[0]?.id).toBe(1);
    expect(db.game_events[1]?.id).toBe(2);
    expect(db.game_states[0]?.last_event_id).toBe(2);
  });

  it('calling /start twice returns 409 not-lobby + leaves db unchanged', async () => {
    // Cross-call integration: after the first /start succeeds, the
    // room is in `state: 'playing'`. The second /start hits the
    // validateAndBuildSetup `not-lobby` branch BEFORE reaching the
    // game_states UNIQUE constraint — the validator gates on room
    // state first. Per-route unit tests cover the 23505 path with
    // a mocked duplicate; here we confirm the realistic cross-call
    // behavior: the validator wins, no snapshot drift.
    seedLobby('ABCDEF');
    const first = await callStart('ABCDEF');
    expect(first.status).toBe(200);
    expect(db.game_states).toHaveLength(1);
    expect(db.rooms[0]?.state).toBe('playing');

    const second = await callStart('ABCDEF');
    expect(second.status).toBe(409);
    const body = second.body as { reason: { kind: string } };
    expect(body.reason.kind).toBe('not-lobby');

    // Snapshot count + room state both unchanged by the rejected
    // second call.
    expect(db.game_states).toHaveLength(1);
    expect(db.rooms[0]?.state).toBe('playing');
  });

  it('non-host start request is rejected before snapshot creation', async () => {
    seedLobby('ABCDEF');
    callerId = 'p2'; // not the host
    const res = await callStart('ABCDEF');
    expect(res.status).toBe(403);
    expect(db.game_states).toHaveLength(0);
    expect(db.rooms[0]?.state).toBe('lobby'); // unchanged
  });

  it('meditate event grows the active player hand by 2 and is recorded', async () => {
    // #216: regression cover. Pre-fix the events route silently
    // accepted the action's audit but applyClientAction had no
    // 'meditate' case, so the snapshot's hand never grew. This
    // asserts both the audit log AND the snapshot mutation.
    seedLobby('ABCDEF');
    await callStart('ABCDEF');

    const before = db.game_states[0]?.snapshot.players.find((p) => p.id === 'p1')?.hand.length ?? 0;
    // Precondition: the start-route fixture must leave room for two
    // more cards. If `makeFullGame`'s starting hand size ever
    // changes, the test wants to fail loudly here, not via a
    // confusing assertion failure below.
    expect(before).toBeLessThan(6);

    const res = await callEvent('ABCDEF', {
      kind: 'meditate',
      playerId: 'p1',
    });
    expect(res.status).toBe(200);

    expect(db.game_events).toHaveLength(1);
    expect(db.game_events[0]?.event_type).toBe('meditate');
    expect(db.game_states[0]?.last_event_id).toBe(1);

    const after = db.game_states[0]?.snapshot.players.find((p) => p.id === 'p1')?.hand.length ?? 0;
    expect(after - before).toBe(2);
  });

  it('meditate at HAND_CAP succeeds; cap check defers to end-turn (#503)', async () => {
    // #291: meditate ALWAYS draws MEDITATE_DRAW (even past HAND_CAP).
    // #503: pendingDiscard is NOT set immediately on Meditate; the
    // cap check fires when the player tries to End the turn. End-to-
    // end test against the events route — proves the wire layer
    // mirrors the engine reducer's deferred-cap-check arm.
    seedLobby('ABCDEF');
    await callStart('ABCDEF');

    const original = db.game_states[0];
    expect(original).toBeDefined();
    if (!original) return;
    const players = original.snapshot.players.map((p) =>
      p.id === 'p1' ? { ...p, hand: [0, 1, 2, 3, 4] } : p,
    );
    db.game_states[0] = {
      ...original,
      snapshot: { ...original.snapshot, players },
    };

    const meditateRes = await callEvent('ABCDEF', {
      kind: 'meditate',
      playerId: 'p1',
    });
    expect(meditateRes.status).toBe(200);

    // Hand grew by exactly MEDITATE_DRAW (2) cards; pendingDiscard NOT
    // set yet (the cap check defers to end-turn).
    const afterMeditate = db.game_states[0]?.snapshot.players.find((p) => p.id === 'p1');
    expect(afterMeditate?.hand).toHaveLength(7);
    expect(db.game_states[0]?.snapshot.pendingDiscard).toBeUndefined();
    expect(db.game_events).toHaveLength(1);
    expect(db.game_events[0]?.event_type).toBe('meditate');

    // Now end-turn — the cap check fires. pendingDiscard pins the
    // over-cap excess and the seat does NOT advance.
    const endTurnRes = await callEvent('ABCDEF', {
      kind: 'end-turn',
      playerId: 'p1',
    });
    expect(endTurnRes.status).toBe(200);
    expect(db.game_states[0]?.snapshot.pendingDiscard).toEqual({
      count: 2,
      requiredBy: 'end-of-turn',
    });
    expect(db.game_states[0]?.snapshot.activePlayerId).toBe('p1');
  });

  it('full prep → resolve → react cycle through the events route', async () => {
    // E2 (#227) integration test. The active player (p1) is preset at
    // an uncleared check Sefirah (Gevurah), then drives:
    //   1. prep-add-modifier (card-burn, arcanum 5) → snapshot's
    //      pendingModifiers.cardBurns grows; sub-phase still 'prep'
    //      from the engine's perspective.
    //   2. prep-confirm with a forced-pass outcome → resolveChallenge
    //      fires; Gevurah cleared, Spark earned. The route persists
    //      only GameState (no challengeSubPhase / lastOutcome on the
    //      wire), so we assert on the cleared Sefirah / earned Spark
    //      as the proof that the kernel ran.
    seedLobby('ABCDEF');
    await callStart('ABCDEF');

    // Pre-position p1: at gevurah, uncleared, hand has card 5, stat
    // strength = 12 so the forced-pass outcome is internally
    // consistent. Splice the snapshot row directly — mirrors the
    // existing meditate-at-cap test's pattern.
    //
    // Post-#227 review fix: `phase` and `challengeSubPhase` live on
    // `GameState` directly (not synthesized by the dispatcher), so
    // the snapshot must already be in `'challenge'`/`'prep'` for the
    // first `prep-add-modifier` to land. (The natural flow would
    // also work — `move` to gevurah → reducer transitions phase —
    // but the test wants to avoid the extra event.)
    const original = db.game_states[0];
    expect(original).toBeDefined();
    if (!original) return;
    const players = original.snapshot.players.map((p) =>
      p.id === 'p1'
        ? {
            ...p,
            position: 'gevurah' as const,
            hand: [5],
            stats: { ...p.stats, strength: 12 },
          }
        : p,
    );
    db.game_states[0] = {
      ...original,
      snapshot: {
        ...original.snapshot,
        players,
        phase: 'challenge',
        challengeSubPhase: 'prep',
      },
    };

    // Step 1: stage a card-burn.
    const stage = await callEvent('ABCDEF', {
      kind: 'prep-add-modifier',
      playerId: 'p1',
      modifier: { kind: 'card-burn', arcanum: 5 },
    });
    expect(stage.status).toBe(200);
    expect(db.game_events).toHaveLength(1);
    expect(db.game_events[0]?.event_type).toBe('prep-add-modifier');
    expect(db.game_states[0]?.snapshot.pendingModifiers.cardBurns).toEqual([5]);

    // Step 2: confirm with a forced-pass outcome.
    const confirm = await callEvent('ABCDEF', {
      kind: 'prep-confirm',
      playerId: 'p1',
      sefirah: 'gevurah',
      outcome: {
        rolled: 18,
        statContribution: 12,
        modifierBreakdown: { assist: 0, cardBurn: 3, sparkBurn: 0 },
        total: 33,
        effectiveDC: 16,
        pass: true,
      },
    });
    expect(confirm.status).toBe(200);
    expect(db.game_events).toHaveLength(2);
    expect(db.game_events[1]?.event_type).toBe('prep-confirm');
    const passedSnapshot = db.game_states[0]?.snapshot;
    const passedP1 = passedSnapshot?.players.find((p) => p.id === 'p1');
    // Serialized snapshot uses arrays for the Set-shaped fields (see
    // lib/supabase.ts:serializeGameState) so assertions go through
    // `.includes(...)`, not `.has(...)`.
    expect(passedP1?.clearedSefirot).toContain('gevurah');
    expect(passedP1?.sparksHeld).toContain('gevurah');
    // Pass clears the prep stack so the next encounter starts fresh.
    expect(passedSnapshot?.pendingModifiers.cardBurns).toEqual([]);
    expect(db.game_states[0]?.last_event_id).toBe(2);
  });

  it('non-active player attempting prep-add-modifier writes a rejected:prep-add-modifier audit row', async () => {
    // E2 (#227) authorize-gate cover. The dispatcher must keep
    // honoring the active-player-only contract for the new prep
    // actions; the audit row's event_type prefix is built from
    // `action.kind` so new kinds are covered automatically by the
    // existing `rejected:${action.kind}` pattern.
    seedLobby('ABCDEF');
    await callStart('ABCDEF');

    const before = db.game_states[0];
    expect(before).toBeDefined();
    if (!before) return;
    const beforeSnapshot = before.snapshot;

    callerId = 'p2';
    const res = await callEvent('ABCDEF', {
      kind: 'prep-add-modifier',
      playerId: 'p2',
      modifier: { kind: 'card-burn', arcanum: 5 },
    });
    expect(res.status).toBe(403);

    expect(db.game_events).toHaveLength(1);
    const audit = db.game_events.find((e) => e.event_type === 'rejected:prep-add-modifier');
    expect(audit).toBeDefined();
    expect(audit?.player_id).toBe('p2');

    // Snapshot untouched.
    expect(db.game_states[0]?.last_event_id).toBe(0);
    expect(db.game_states[0]?.snapshot.pendingModifiers).toEqual(beforeSnapshot.pendingModifiers);
    expect(db.game_states[0]?.snapshot.activePlayerId).toBe('p1');
  });

  it('full prep → confirm(fail) → react-retry → confirm(pass) cycle through the events route', async () => {
    // E2 (#227) review-fix integration test: drives the full failed-
    // resolve / retry-loop through `POST /events`. Pre-#227 review
    // fix the dispatcher synthesized `lastOutcome` for `react-retry`
    // — this test exercises the natural flow that produces a real
    // `lastOutcome` on `GameState`, which the dispatcher now reads
    // directly. If the synthesis ever comes back, the retry would
    // accept against a synthetic outcome that doesn't match the
    // real one, and we'd see drift in the post-cycle assertions.
    seedLobby('ABCDEF');
    await callStart('ABCDEF');

    // Pre-position p1: at gevurah, uncleared, hand has card 5,
    // strength = 12. Pin phase machinery to challenge/prep so the
    // first prep-add-modifier lands without an explicit `move`.
    const original = db.game_states[0];
    expect(original).toBeDefined();
    if (!original) return;
    const players = original.snapshot.players.map((p) =>
      p.id === 'p1'
        ? {
            ...p,
            position: 'gevurah' as const,
            hand: [5, 8], // #345: a second card so the retry can stage a new burn
            stats: { ...p.stats, strength: 12 },
          }
        : p,
    );
    db.game_states[0] = {
      ...original,
      snapshot: {
        ...original.snapshot,
        players,
        phase: 'challenge',
        challengeSubPhase: 'prep',
      },
    };

    // Step 1: stage card 5.
    const stage = await callEvent('ABCDEF', {
      kind: 'prep-add-modifier',
      playerId: 'p1',
      modifier: { kind: 'card-burn', arcanum: 5 },
    });
    expect(stage.status).toBe(200);

    // Step 2: confirm with a forced-fail outcome. State should land
    // in challenge/react with lastOutcome.pass=false and the staged
    // card-burn preserved.
    const fail = await callEvent('ABCDEF', {
      kind: 'prep-confirm',
      playerId: 'p1',
      sefirah: 'gevurah',
      outcome: {
        rolled: 1,
        statContribution: 12,
        modifierBreakdown: { assist: 0, cardBurn: 3, sparkBurn: 0 },
        total: 16,
        effectiveDC: 25,
        pass: false,
      },
    });
    expect(fail.status).toBe(200);
    const afterFail = db.game_states[0]?.snapshot;
    expect(afterFail?.phase).toBe('challenge');
    expect(afterFail?.challengeSubPhase).toBe('react');
    expect(afterFail?.lastOutcome?.pass).toBe(false);
    expect(afterFail?.pendingModifiers.cardBurns).toEqual([5]);

    // Step 3: react-retry. Pre-fix the dispatcher synthesized a
    // failed `lastOutcome` here; post-fix it reads the real one
    // from snapshot. State should land back in challenge/prep with
    // pendingModifiers preserved.
    const retry = await callEvent('ABCDEF', {
      kind: 'react-retry',
      playerId: 'p1',
    });
    expect(retry.status).toBe(200);
    const afterRetry = db.game_states[0]?.snapshot;
    expect(afterRetry?.phase).toBe('challenge');
    expect(afterRetry?.challengeSubPhase).toBe('prep');
    expect(afterRetry?.lastOutcome).toBeUndefined();
    expect(afterRetry?.pendingModifiers.cardBurns).toEqual([5]);

    // Step 3b (#345): a retry must stage a new burn — stack card 8 on
    // top of the preserved card 5.
    const stageAgain = await callEvent('ABCDEF', {
      kind: 'prep-add-modifier',
      playerId: 'p1',
      modifier: { kind: 'card-burn', arcanum: 8 },
    });
    expect(stageAgain.status).toBe(200);
    expect(db.game_states[0]?.snapshot.pendingModifiers.cardBurns).toEqual([5, 8]);

    // Step 4: confirm with a forced-pass outcome. Sefirah cleared,
    // Spark earned, prep stack cleared.
    const pass = await callEvent('ABCDEF', {
      kind: 'prep-confirm',
      playerId: 'p1',
      sefirah: 'gevurah',
      outcome: {
        rolled: 18,
        statContribution: 12,
        modifierBreakdown: { assist: 0, cardBurn: 6, sparkBurn: 0 },
        total: 36,
        effectiveDC: 16,
        pass: true,
      },
    });
    expect(pass.status).toBe(200);
    const afterPass = db.game_states[0]?.snapshot;
    const passedP1 = afterPass?.players.find((p) => p.id === 'p1');
    expect(passedP1?.clearedSefirot).toContain('gevurah');
    expect(passedP1?.sparksHeld).toContain('gevurah');
    expect(afterPass?.pendingModifiers.cardBurns).toEqual([]);
    // 5 events appended.
    expect(db.game_events).toHaveLength(5);
    expect(db.game_states[0]?.last_event_id).toBe(5);
  });

  it('full prep → confirm(fail) → accept-setback cycle through the events route', async () => {
    // E2 (#227) review-fix integration test: drives the alternate
    // post-fail branch (`accept-setback` instead of `react-retry`).
    // Confirms separation ticks +1 and the snapshot teardown clears
    // both `lastOutcome` and `challengeSubPhase`.
    seedLobby('ABCDEF');
    await callStart('ABCDEF');

    const original = db.game_states[0];
    expect(original).toBeDefined();
    if (!original) return;
    const players = original.snapshot.players.map((p) =>
      p.id === 'p1'
        ? {
            ...p,
            position: 'gevurah' as const,
            hand: [],
            stats: { ...p.stats, strength: 8 },
          }
        : p,
    );
    db.game_states[0] = {
      ...original,
      snapshot: {
        ...original.snapshot,
        players,
        phase: 'challenge',
        challengeSubPhase: 'prep',
      },
    };
    const initialSep = db.game_states[0]?.snapshot.separation ?? 0;

    // Confirm with a forced-fail.
    const fail = await callEvent('ABCDEF', {
      kind: 'prep-confirm',
      playerId: 'p1',
      sefirah: 'gevurah',
      outcome: {
        rolled: 1,
        statContribution: 8,
        modifierBreakdown: { assist: 0, cardBurn: 0, sparkBurn: 0 },
        total: 9,
        effectiveDC: 22,
        pass: false,
      },
    });
    expect(fail.status).toBe(200);

    // Accept setback.
    const setback = await callEvent('ABCDEF', {
      kind: 'accept-setback',
      playerId: 'p1',
      sefirah: 'gevurah',
    });
    expect(setback.status).toBe(200);
    const after = db.game_states[0]?.snapshot;
    expect(after?.separation).toBe(initialSep + 1);
    // #502: post-#502 accept-setback lands in `'end'` (the discrete
    // `'draw'` phase has been folded into the `end-turn` start-of-turn
    // refill).
    expect(after?.phase).toBe('end');
    expect(after?.challengeSubPhase).toBeUndefined();
    expect(after?.lastOutcome).toBeUndefined();
  });

  it('serialized snapshot round-trips through engine state correctly', async () => {
    // Sanity check on the makeFullGame setup we use for the start
    // route's initial state. Confirms the in-memory shim's snapshot
    // serialization matches `serializeGameState`.
    const expected = makeFullGame({
      playerCount: 2,
      seed: 1,
      zodiacSigns: ['aries', 'leo'],
    });
    const serialized = serializeGameState(expected);
    expect(serialized.activePlayerId).toBe(expected.activePlayerId);
    expect(serialized.players).toHaveLength(expected.players.length);
  });
});
