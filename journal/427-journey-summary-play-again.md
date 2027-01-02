# Journal — #427: Journey summary needs Play again and Home, and hides empty Reflections

Append-only. Never edit or delete past entries. One entry per `git push`
on this branch.

---

## 2027-01-02T03:12:38-05:00 — push 1: controls, reflections filter, Binah dot ring

**Pushed:** `JourneySummary` ends every branch (won, lost, rejected) with
"Play again" and "Home". Reflections rows show only for players who wrote
one; with none the section is gone. The Understanding dot keeps its
near-black and gets a silver ring. Unit tests for all three, and the
full-playthrough e2e now clicks "Play again" and lands on the count picker.
**Why:** draft 1. The summary after a won game was a dead end (playtest
2027-01-02, bug 7).
**Notes:**
- "Play again" is a plain anchor, not a `<Link>`: only a hard navigation
  resets the setup state in `app/play/page.tsx`. `PlayScreen.tsx` is
  untouched (#349 and #405 edit it).
- `PlayScreen` renders the summary in rooms too, so the href comes from
  the pathname: `/rooms/<code>/…` goes to that room's lobby, anything
  else to `/play`. Read from `window.location`, not `usePathname`:
  several test files mock `next/navigation` with `useRouter` only.
- `pnpm test -- JourneySummary` runs the whole unit suite (the `--`
  is passed through as an argument). `pnpm exec vitest run <path>` is
  the fast loop.
- Not done: the Binah glyph in the decorative Sefirot strip is as dark
  as the dot was. It is `aria-hidden` and outside the ticket.
**Commit(s):** `e5ad22a..9443d53`

## 2027-01-02T03:24:44-05:00 — push 1 (before it went out): review fix, rooms get Home only

**Pushed:** In a room the summary shows "Home" alone, and "Home" there
clears the stored last game. `playAgainHref` returns `null` for a room
path.
**Why:** code review, round 1 (not ship). The lobby link written in the
entry above looped: nothing ever sets a room to `'finished'`, so a won
room stays `'playing'`, and the lobby page redirects a `'playing'` room
back to the play page, which replays the celebration.
**Notes:**
- Corrects the entry above: a room path no longer maps to the lobby.
- Multiplayer has no "Play again" after a win. The proper fix is
  server-side (the events route marks the room `'finished'`; the lobby
  then shows its reset button). Out of this ticket's scope.
**Commit(s):** `92d0e36..5e6ae63`
