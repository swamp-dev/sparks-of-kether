'use client';
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useSoundEnabled } from '@/lib/sound/settings';
import { pantheons } from '@/data/pantheons';
import { usePantheon } from '@/lib/settings/pantheon';
import { useCardSkin } from '@/lib/settings/card-skin';

interface RadioOption {
  readonly id: string;
  readonly label: string;
}

const PANTHEON_OPTIONS: readonly RadioOption[] = [
  { id: 'greco-roman', label: pantheons['greco-roman'].displayName },
  { id: 'egyptian', label: pantheons['egyptian'].displayName },
];

/**
 * A labelled radio group in the popover. Arrow keys move the choice and
 * the focus together and wrap at both ends. Only one radio is a tab stop:
 * the selected one, or the first when `selectedId` matches no option (an
 * id stored by another version), so the group stays reachable by Tab.
 *
 * `name` prefixes the label id and the `data-` hooks: `pantheon` gives
 * `pantheon-label`, `data-pantheon-group` and `select-pantheon-<id>`.
 */
function RadioGroup({
  name,
  label,
  options,
  selectedId,
  onSelect,
}: {
  readonly name: string;
  readonly label: string;
  readonly options: readonly RadioOption[];
  readonly selectedId: string;
  readonly onSelect: (id: string) => void;
}): JSX.Element {
  const groupRef = useRef<HTMLDivElement | null>(null);
  const labelId = `${name}-label`;
  const focusId = options.some((o) => o.id === selectedId) ? selectedId : options[0]?.id;

  const handleKey = (e: KeyboardEvent<HTMLDivElement>): void => {
    const current = options.findIndex((o) => o.id === selectedId);
    let next = -1;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      e.preventDefault();
      next = current < 0 ? 0 : (current + 1) % options.length;
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      e.preventDefault();
      next = current < 0 ? options.length - 1 : (current - 1 + options.length) % options.length;
    }
    const nextOption = options[next];
    if (nextOption === undefined) return;
    onSelect(nextOption.id);
    groupRef.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[next]?.focus();
  };

  return (
    <div className="mb-3">
      <p id={labelId} className="mb-2 text-sm">
        {label}
      </p>
      <div
        ref={groupRef}
        role="radiogroup"
        aria-labelledby={labelId}
        {...{ [`data-${name}-group`]: true }}
        onKeyDown={handleKey}
        className="flex flex-col gap-1"
      >
        {options.map((opt) => {
          const checked = selectedId === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={checked}
              tabIndex={opt.id === focusId ? 0 : -1}
              onClick={() => onSelect(opt.id)}
              data-action={`select-${name}-${opt.id}`}
              className={`flex items-center gap-2 rounded px-2 py-1 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-illumination ${
                checked ? 'bg-illumination/20 text-illumination' : 'opacity-70 hover:opacity-100'
              }`}
            >
              <span
                aria-hidden="true"
                className={`flex h-3.5 w-3.5 flex-shrink-0 items-center justify-center rounded-full border ${
                  checked ? 'border-illumination bg-illumination/30' : 'border-veil/40'
                }`}
              >
                {checked ? (
                  <span className="block h-1.5 w-1.5 rounded-full bg-illumination" />
                ) : null}
              </span>
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Toggle({
  checked,
  label,
  onChange,
  testId,
}: {
  checked: boolean;
  label: string;
  onChange: () => void;
  testId: string;
}): JSX.Element {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      data-action={testId}
      className={`relative h-6 w-11 overflow-hidden rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-illumination ${
        checked ? 'border-illumination bg-illumination/70' : 'border-veil/40 bg-ground'
      }`}
    >
      <span
        aria-hidden="true"
        className={`absolute top-1/2 h-4 w-4 -translate-y-1/2 rounded-full transition-transform ${
          checked ? 'translate-x-[1.375rem] bg-ground' : 'translate-x-1 bg-veil'
        }`}
      />
    </button>
  );
}

/**
 * SettingsButton — floating cog button + popover for the play surface
 * (#321 — Epic #310 phase 6).
 *
 * Renders a cog button anchored bottom-right of the page (the caller
 * controls the surrounding layout). Clicking opens a small popover
 * with:
 *
 *   - **Sound effects** — interactive toggle. Persists to `localStorage`.
 *     Default ON (SFX fire on user gestures, safe from autoplay policy).
 *   - **Music** — interactive toggle. Persists to `localStorage`.
 *     Default OFF (ambient auto-play is hostile by default).
 *   - **Voice** — interactive toggle. Persists to `localStorage`.
 *     Default OFF (voice plays in effects, same rationale as music).
 *   - **Pantheon** — radio group (Greco-Roman / Egyptian). Persists to
 *     `localStorage` via `usePantheon()`. Default Greco-Roman.
 *     Arrow keys navigate and immediately select within the group.
 *   - **Card art** — radio group, one radio per card skin the card skin
 *     provider lists (`useCardSkin()`), with the Pantheon group's keyboard
 *     behaviour. Persists to `localStorage`. Hidden while there is one skin.
 *   - **Reduced motion** — read-only status. The OS-level
 *     `prefers-reduced-motion` value is system-driven; we surface
 *     it here so the player knows the game is honoring their
 *     setting. There is no in-game override.
 *
 * A11y:
 *   - The cog has `aria-label="Settings"` and reflects the open state
 *     via `aria-expanded` + `aria-haspopup`.
 *   - The popover renders inside a `role="dialog"` with
 *     `aria-modal="true"` and a `aria-labelledby` reference to the
 *     heading.
 *   - Esc closes the popover and returns focus to the trigger.
 *   - A simple Tab loop keeps focus inside the popover while open
 *     (the close button anchors the front of the loop).
 */

export function SettingsButton({ onQuit }: { readonly onQuit?: () => void } = {}): JSX.Element {
  const {
    sfxEnabled,
    setSfxEnabled,
    musicEnabled,
    setMusicEnabled,
    voiceEnabled,
    setVoiceEnabled,
  } = useSoundEnabled();
  const { pantheonId, setPantheonId } = usePantheon();
  // The card skins come from the provider, so the picker lists the same
  // skins the provider resolves against. `cardSkin` is the resolved skin:
  // an unknown stored id shows the default skin as selected, which is
  // what the cards draw.
  const { cardSkin, cardSkins, setCardSkinId } = useCardSkin();
  const [open, setOpen] = useState(false);
  const [confirmingQuit, setConfirmingQuit] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const confirmBtnRef = useRef<HTMLButtonElement | null>(null);

  // OS-level reduced-motion read-out. Refreshed on every popover
  // open so a user toggling their system setting between sessions
  // sees the right value when they next look. The popover is
  // ephemeral; a media-query listener for the closed-popover case
  // would be wasted work.
  const [reducedMotion, setReducedMotion] = useState(false);
  useEffect(() => {
    if (!open) return;
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mql.matches);
  }, [open]);

  const close = useCallback(() => {
    setOpen(false);
    setConfirmingQuit(false);
    // Return focus to the trigger for screen-reader / keyboard users
    // — without this, focus would land on document.body after the
    // dialog unmounts.
    triggerRef.current?.focus();
  }, []);

  // Esc closes and returns focus. We attach to the dialog ref so the
  // listener auto-cleans on unmount.
  useEffect(() => {
    if (!open) return undefined;
    const handler = (e: globalThis.KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
      }
    };
    document.addEventListener('keydown', handler);
    return (): void => document.removeEventListener('keydown', handler);
  }, [open, close]);

  // On open, move focus into the dialog so screen readers announce
  // it correctly and so Esc / Tab work without the user clicking
  // inside first.
  useEffect(() => {
    if (open) {
      closeBtnRef.current?.focus();
    }
  }, [open]);

  // When the quit confirmation appears, move focus to Confirm so
  // keyboard users don't have to Tab there themselves. (#116)
  useEffect(() => {
    if (confirmingQuit) {
      confirmBtnRef.current?.focus();
    }
  }, [confirmingQuit]);

  // Minimal focus trap: Tab from the last focusable element loops
  // back to the close button; Shift+Tab from the close button loops
  // to the last focusable element. The selector captures all buttons
  // and switches dynamically (close + sfx + music + voice + 1 pantheon radio;
  // +1 card art radio when that group is shown;
  // +1 Leave Game when onQuit is provided; +2 Confirm + Cancel when
  // confirmingQuit is active), so a full focus-trap library would be
  // overkill but the count must not be hardcoded.
  //
  // Radio buttons with tabIndex=-1 are excluded — only the selected
  // radio (tabIndex=0) participates in the Tab cycle. The selector
  // relies on React serialising tabIndex={-1} to the DOM attribute
  // string `tabindex="-1"`, which is guaranteed by React's behaviour.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.key !== 'Tab') return;
    if (!dialogRef.current) return;
    const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
      'button:not([tabindex="-1"])',
    );
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (!first || !last) return;
    const active = document.activeElement;
    if (e.shiftKey && active === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  };

  return (
    <div data-settings-anchor className="fixed bottom-4 right-4 z-40">
      <button
        ref={triggerRef}
        type="button"
        aria-label="Settings"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((v) => !v)}
        data-action="open-settings"
        className="flex h-11 w-11 items-center justify-center rounded-full border border-veil/40 bg-ground/80 text-veil opacity-80 shadow-lg backdrop-blur-sm transition-opacity hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-illumination"
      >
        <CogGlyph />
      </button>

      {open ? (
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="settings-heading"
          data-settings-popover
          onKeyDown={onKeyDown}
          className="absolute bottom-12 right-0 w-64 rounded border border-veil/30 bg-ground/95 p-4 text-veil shadow-xl backdrop-blur"
        >
          <div className="mb-3 flex items-center justify-between">
            <h2 id="settings-heading" className="font-display text-sm uppercase tracking-widest">
              Settings
            </h2>
            <button
              ref={closeBtnRef}
              type="button"
              aria-label="Close settings"
              onClick={close}
              data-action="close-settings"
              className="flex h-8 w-8 items-center justify-center rounded text-veil opacity-70 hover:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-illumination"
            >
              ×
            </button>
          </div>

          <div className="mb-3 flex items-center justify-between">
            <span className="text-sm">Sound effects</span>
            <Toggle
              checked={sfxEnabled}
              label="Toggle sound effects"
              onChange={() => setSfxEnabled(!sfxEnabled)}
              testId="toggle-sfx"
            />
          </div>

          <div className="mb-3 flex items-center justify-between">
            <span className="text-sm">Music</span>
            <Toggle
              checked={musicEnabled}
              label="Toggle music"
              onChange={() => setMusicEnabled(!musicEnabled)}
              testId="toggle-music"
            />
          </div>

          <div className="mb-3 flex items-center justify-between">
            <span className="text-sm">Voice</span>
            <Toggle
              checked={voiceEnabled}
              label="Toggle voice narration"
              onChange={() => setVoiceEnabled(!voiceEnabled)}
              testId="toggle-voice"
            />
          </div>

          <RadioGroup
            name="pantheon"
            label="Pantheon"
            options={PANTHEON_OPTIONS}
            selectedId={pantheonId}
            onSelect={setPantheonId}
          />

          {/* Card art (#423): hidden while there is nothing to choose. */}
          {cardSkins.length > 1 ? (
            <RadioGroup
              name="card-skin"
              label="Card art"
              options={cardSkins.map((skin) => ({ id: skin.id, label: skin.name }))}
              selectedId={cardSkin.id}
              onSelect={setCardSkinId}
            />
          ) : null}

          {/* Reduced motion — system-driven, read-only. Surface the
              current state so the player knows the game is honoring
              the setting; copy explicitly says "follows your system". */}
          <div className="mb-1 flex items-center justify-between text-sm">
            <span>Reduced motion</span>
            <span
              data-testid="reduced-motion-status"
              className="text-xs uppercase tracking-widest opacity-70"
            >
              {reducedMotion ? 'On (system)' : 'Off (system)'}
            </span>
          </div>
          <p className="text-xs italic opacity-60">Reduced motion follows your system setting.</p>

          {onQuit !== undefined ? (
            <div className="mt-4 border-t border-veil/20 pt-3">
              {confirmingQuit ? (
                <div className="flex flex-col gap-2">
                  <p role="alert" className="text-center text-xs opacity-60">
                    Leave this game?
                  </p>
                  <div className="flex gap-2">
                    <button
                      ref={confirmBtnRef}
                      type="button"
                      onClick={() => onQuit()}
                      data-action="confirm-quit"
                      className="flex-1 rounded bg-pillar-severity/80 px-3 py-2 text-xs uppercase tracking-widest text-ground hover:bg-pillar-severity focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-pillar-severity"
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmingQuit(false)}
                      data-action="cancel-quit"
                      className="flex-1 rounded border border-veil/30 px-3 py-2 text-xs uppercase tracking-widest opacity-70 hover:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-illumination"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmingQuit(true)}
                  data-action="leave-game"
                  className="w-full rounded border border-veil/30 px-3 py-2 text-xs uppercase tracking-widest opacity-70 hover:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-illumination"
                >
                  Leave Game
                </button>
              )}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Inline cog glyph. SVG so we don't ship an icon font for a single
 * symbol. `currentColor` so the surrounding `text-veil` class wins.
 */
function CogGlyph(): JSX.Element {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h0a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h0a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v0a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}
