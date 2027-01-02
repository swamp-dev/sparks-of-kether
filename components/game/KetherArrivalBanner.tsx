'use client';

import { useEffect, useRef } from 'react';
import { ColorBloom } from '@/components/atmosphere/ColorBloom';

/** Kether's white brilliance, softened so the copy stays readable. */
const KETHER_WHITE = '#f8f8ff';

interface KetherArrivalBannerProps {
  /** The player who just reached Kether. */
  readonly playerName: string;
  /** The next still-climbing player, who takes the device. */
  readonly nextPlayerName: string;
  readonly onContinue: () => void;
}

/**
 * Hot-seat arrival moment (#349). The engine rotates the seat the
 * instant a player steps into Kether, so without this the arriving
 * player would see nothing but the next player's turn. Unlike
 * `TurnBanner` it does not dismiss itself: the arriving player reads
 * it, then hands the device over.
 */
export function KetherArrivalBanner({
  playerName,
  nextPlayerName,
  onContinue,
}: KetherArrivalBannerProps): JSX.Element {
  const buttonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    buttonRef.current?.focus();
  }, []);

  return (
    <div
      data-kether-arrival
      role="dialog"
      aria-modal="true"
      aria-labelledby="kether-arrival-title"
      aria-describedby="kether-arrival-body"
      // One focusable control: keep Tab on it, so the keyboard cannot
      // reach the next player's surface behind the opaque overlay.
      onKeyDown={(e) => {
        if (e.key === 'Tab') e.preventDefault();
      }}
      className="fixed inset-0 z-[70] flex flex-col items-center justify-center bg-ground p-6 text-center"
    >
      <ColorBloom color={KETHER_WHITE} position="center" radius={65} intensity={0.22} />
      <h2
        id="kether-arrival-title"
        className="font-display text-3xl tracking-widest text-illumination sm:text-4xl"
      >
        {playerName} stands at the Crown
      </h2>
      <div id="kether-arrival-body" className="mt-4 max-w-md text-veil">
        <p className="italic opacity-80">Waiting for the rest of the team to arrive.</p>
        <p className="mt-3 text-sm opacity-70">
          {playerName}&apos;s hand is frozen and their turns are skipped until everyone reaches
          Kether.
        </p>
      </div>
      <button
        ref={buttonRef}
        type="button"
        data-action="kether-arrival-continue"
        onClick={onContinue}
        className="mt-8 min-h-11 rounded border border-illumination/60 px-5 py-2 font-display tracking-widest text-illumination hover:border-illumination focus:outline-none focus-visible:ring-2 focus-visible:ring-illumination/80"
      >
        Pass to {nextPlayerName}
      </button>
    </div>
  );
}
