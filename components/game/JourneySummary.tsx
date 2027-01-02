import Link from 'next/link';
import { sefirot, zodiacSigns } from '@/data';
import type { GameState } from '@/engine/types';
import type { FinalThresholdResult } from '@/engine/endgame';
import { clearLastGame } from '@/lib/last-game';

/**
 * Post-resolution screen. Renders win/loss/rejection state with a
 * brief breakdown and the per-player reflections collected during
 * the threshold ritual. Reflections are display-only — the engine
 * doesn't persist them; saving them to a journey log is a future
 * feature. A player who wrote none gets no row, and with none at all
 * the section is left out: hot-seat has no way to write one (#427).
 *
 * Every branch ends with "Play again" (hot-seat only) and "Home" —
 * before #427 the page was a dead end that only a reload or a typed
 * URL could leave.
 */

interface JourneySummaryProps {
  readonly state: GameState;
  readonly outcome: FinalThresholdResult;
  readonly reflections: Readonly<Record<string, string>>;
  readonly className?: string;
}

const zodiacByKey = new Map(zodiacSigns.map((s) => [s.key, s]));

/**
 * Ring drawn round a stat dot whose own colour is lost on the dark
 * panel. Only Binah needs it: its near-black (#1a1a1a) follows
 * `reference/sefirot.md`, so the dot keeps the colour and the ring
 * carries the 3:1 contrast. Chokmah's silver, as `ShellPanel` lifts
 * Binah's copy.
 */
export const LOW_CONTRAST_DOT_RING = '#c0c0c0';
const LOW_CONTRAST_DOTS: ReadonlySet<string> = new Set(['binah']);

const ROOM_PATH_RE = /^\/rooms\/[^/]+(\/|$)/;

/**
 * Where "Play again" leads from the page at `pathname`: a fresh
 * hot-seat setup, or `null` in a room, which gets no such control.
 * Nothing moves a finished room out of `'playing'`, and the lobby
 * sends a `'playing'` room straight back to the play page, so a link
 * to the lobby would loop into the game just won. Starting a room
 * over is the lobby's reset flow, not this screen's.
 */
export function playAgainHref(pathname: string): string | null {
  return ROOM_PATH_RE.test(pathname) ? null : '/play';
}

const CONTROL_CLASS =
  'rounded border px-6 py-3 font-display tracking-widest transition-colors focus-visible:outline-none focus-visible:ring-2';

function SummaryControls(): JSX.Element {
  // The summary only renders after play in the browser, never on the
  // server, so reading the location here cannot mismatch hydration.
  const pathname = typeof window === 'undefined' ? '/play' : window.location.pathname;
  const playAgain = playAgainHref(pathname);
  const inRoom = playAgain === null;
  return (
    <nav
      aria-label="After the journey"
      data-journey-controls
      className="mt-8 flex flex-wrap justify-center gap-4"
    >
      {/* A plain anchor, not a <Link>: the hard navigation is what
          resets the hot-seat setup state held in app/play/page.tsx. */}
      {playAgain !== null && (
        <a
          href={playAgain}
          data-action="play-again"
          className={`${CONTROL_CLASS} border-illumination/40 text-illumination hover:border-illumination/70 hover:bg-illumination/10 focus-visible:ring-illumination/70`}
        >
          Play again
        </a>
      )}
      {/* Leaving a room this way forgets it, as the play page's Leave
          does: otherwise the home screen offers to continue a game
          that is already over. */}
      <Link
        href="/"
        data-action="home"
        {...(inRoom ? { onClick: clearLastGame } : {})}
        className={`${CONTROL_CLASS} border-veil/30 text-veil hover:border-veil/60 hover:bg-veil/10 focus-visible:ring-veil/70`}
      >
        Home
      </Link>
    </nav>
  );
}

export function JourneySummary({
  state,
  outcome,
  reflections,
  className,
}: JourneySummaryProps): JSX.Element {
  if (!outcome.ok) {
    return (
      <section
        data-journey-summary
        data-status="rejected"
        aria-label="Final Threshold ritual rejected"
        className={`mx-auto max-w-md text-center${className ? ` ${className}` : ''}`}
      >
        <h2 className="font-display text-3xl tracking-widest">Not yet ready.</h2>
        <p className="mt-2 opacity-80">
          The ritual could not resolve: <code data-reason>{outcome.reason}</code>
        </p>
        <SummaryControls />
      </section>
    );
  }

  const { status } = outcome.value;
  const finalState = outcome.value.state;
  const written = state.players.flatMap((player) => {
    const text = reflections[player.id]?.trim() ?? '';
    return text === '' ? [] : [{ player, text }];
  });

  return (
    <section
      data-journey-summary
      data-status={status}
      aria-label={`Journey resolution: ${status}`}
      className={`mx-auto max-w-2xl text-center text-veil${className ? ` ${className}` : ''}`}
    >
      {/* Title */}
      <h2 className="font-display text-4xl tracking-widest">
        {status === 'won' ? 'The Tree is illuminated.' : 'The light fell short.'}
      </h2>
      <p className="mt-2 italic opacity-80">
        {status === 'won'
          ? 'You arrived together. The Crown received what you brought.'
          : 'Some light was given, but the Threshold required more.'}
      </p>

      {/* Sefirot decoration strip — 10 Hebrew glyphs with Sefirah colors */}
      <div aria-hidden="true" data-sefirot-strip className="mt-6 flex justify-center gap-2">
        {sefirot.map((s) => (
          <span
            key={s.key}
            data-sefirah-glyph={s.key}
            title={s.englishName}
            className="font-display text-sm leading-none"
            style={{ color: s.color, opacity: 0.7 }}
          >
            {s.hebrewName[0]}
          </span>
        ))}
      </div>

      {/* Final totals */}
      <dl className="mt-6 grid grid-cols-2 gap-2 text-sm">
        <dt className="opacity-60">Illumination</dt>
        <dd
          data-final-illumination
          data-testid="final-illumination"
          className="font-display text-xl tabular-nums"
        >
          {finalState.illumination}
        </dd>
        <dt className="opacity-60">Separation</dt>
        <dd
          data-final-separation
          data-testid="final-separation"
          className="font-display text-xl tabular-nums"
        >
          {finalState.separation}
        </dd>
      </dl>

      {/* Per-player stat breakdown with zodiac glyphs and Sefirah color dots */}
      <div className="relative mt-8 overflow-hidden rounded-lg border border-veil/20 p-4">
        {/* Ambient radial glow behind stat table */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              status === 'won'
                ? 'radial-gradient(ellipse at center, rgba(212,160,23,0.06) 0%, transparent 70%)'
                : 'radial-gradient(ellipse at center, rgba(100,100,140,0.07) 0%, transparent 70%)',
          }}
        />
        <div
          className="relative grid gap-6"
          style={{ gridTemplateColumns: `repeat(${state.players.length}, 1fr)` }}
        >
          {state.players.map((player) => {
            const sign = zodiacByKey.get(player.zodiacSign);
            return (
              <div key={player.id} data-player-stats={player.id}>
                {/* Player header with zodiac glyph */}
                <div className="mb-3 flex items-center justify-center gap-2">
                  {sign && (
                    <span aria-hidden="true" className="font-display text-xl opacity-80">
                      {sign.glyph}
                    </span>
                  )}
                  <p className="text-xs uppercase tracking-widest opacity-60">{player.name}</p>
                </div>
                {/* Stat rows */}
                <dl className="space-y-1 text-left text-xs">
                  {sefirot.map((s) => {
                    const val = player.stats[s.stat];
                    const ringed = LOW_CONTRAST_DOTS.has(s.key);
                    return (
                      <div key={s.key} className="flex items-center gap-2">
                        <span
                          data-sefirah-dot={s.key}
                          aria-hidden="true"
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={
                            ringed
                              ? {
                                  background: s.color,
                                  opacity: 1,
                                  boxShadow: `0 0 0 1px ${LOW_CONTRAST_DOT_RING}`,
                                }
                              : { background: s.color, opacity: 0.75 }
                          }
                        />
                        <dt className="flex-1 opacity-60">{s.englishName}</dt>
                        <dd className="font-display tabular-nums">{val}</dd>
                      </div>
                    );
                  })}
                </dl>
              </div>
            );
          })}
        </div>
      </div>

      {/* Reflections — only the ones somebody wrote */}
      {written.length > 0 && (
        <>
          <h3 className="mt-8 font-display text-lg tracking-widest opacity-90">Reflections</h3>
          <ul role="list" className="mt-3 space-y-2 text-left">
            {written.map(({ player, text }) => {
              const sign = zodiacByKey.get(player.zodiacSign);
              return (
                <li
                  key={player.id}
                  data-reflection-of={player.id}
                  className="rounded border border-veil/20 p-3"
                >
                  <p className="flex items-center gap-2 text-xs uppercase tracking-widest opacity-60">
                    {sign && <span aria-hidden="true">{sign.glyph}</span>}
                    {player.name}
                  </p>
                  <p className="mt-1 italic opacity-90">{`"${text}"`}</p>
                </li>
              );
            })}
          </ul>
        </>
      )}

      <SummaryControls />
    </section>
  );
}
