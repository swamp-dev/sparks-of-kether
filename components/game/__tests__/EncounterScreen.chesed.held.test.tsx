import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { EncounterScreen } from '../EncounterScreen';
import type { ChallengeContext } from '@/lib/challenge-types';
import { useTurn } from '@/lib/use-turn';
import { seededRng } from '@/engine/rng';
import { makeFullGame } from '@/test/fixtures';
import type { SefirahKey } from '@/data';
import type { GameState } from '@/engine/types';

/**
 * #349 (from the #376 review): the Chesed gift picker offered a
 * Kether-held ally. The reducer rejects that gift, so the picker must
 * not list them, and must say so when nobody is left.
 */

const chesedContext: ChallengeContext = {
  sefirah: 'chesed',
  stat: 8,
  statLabel: 'Lovingkindness',
  availableAllies: [],
  availableCardBurns: 3,
  availableSparkBurns: 0,
};

function makeChesedState(allyPosition: SefirahKey): GameState {
  const base = makeFullGame({ playerCount: 2, seed: 1 });
  return {
    ...base,
    players: base.players.map((p) =>
      p.id === base.activePlayerId
        ? { ...p, position: 'chesed' as const, hand: [1, 2, 3] }
        : { ...p, position: allyPosition },
    ),
    phase: 'challenge',
    challengeSubPhase: 'prep',
    lastOutcome: undefined,
    encounter: { sefirah: 'chesed', seed: 1, retryCount: 0 },
  };
}

function Harness({ state }: { readonly state: GameState }): JSX.Element {
  const rng = seededRng(1);
  const turn = useTurn({ initialState: state, rng });
  const player = state.players.find((p) => p.id === state.activePlayerId);
  if (!player) throw new Error('test setup: active player expected');
  return (
    <EncounterScreen
      mode="hot-seat"
      context={chesedContext}
      rng={rng}
      turn={turn}
      onResolved={() => undefined}
      player={player}
    />
  );
}

describe('EncounterScreen — Chesed gifts and Kether-held allies (#349)', () => {
  it('offers Add a gift while an ally is still climbing', () => {
    const { container } = render(<Harness state={makeChesedState('malkuth')} />);
    expect(container.querySelector('[data-action="add-gift"]')).not.toBeNull();
    expect(container.querySelector('[data-no-gift-recipient]')).toBeNull();
  });

  it('replaces Add a gift with a reason when the only ally waits at the Crown', () => {
    const { container } = render(<Harness state={makeChesedState('kether')} />);
    expect(container.querySelector('[data-action="add-gift"]')).toBeNull();
    expect(container.querySelector('[data-no-gift-recipient]')?.textContent).toContain(
      'waits at the Crown',
    );
  });

  it('does not claim anyone waits at the Crown in a solo game', () => {
    const two = makeChesedState('malkuth');
    const solo: GameState = {
      ...two,
      players: two.players.filter((p) => p.id === two.activePlayerId),
    };
    const { container } = render(<Harness state={solo} />);
    expect(container.querySelector('[data-no-gift-recipient]')).toBeNull();
  });
});
