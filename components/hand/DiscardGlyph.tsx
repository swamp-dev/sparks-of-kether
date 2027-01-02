/**
 * The discard icon (a bin). One glyph for the overlay on each card in
 * discard mode and for the shed banner that tells the player to press
 * it (#355), so the copy can never name a control the hand does not
 * show. Decorative: the caller supplies the accessible name.
 */
export function DiscardGlyph({ className }: { readonly className?: string }): JSX.Element {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden
      data-discard-glyph
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
    >
      <polyline points="3,6 5,6 21,6" />
      <path d="M19 6l-1 14H6L5 6" />
      <path d="M10 11v6M14 11v6" />
    </svg>
  );
}
