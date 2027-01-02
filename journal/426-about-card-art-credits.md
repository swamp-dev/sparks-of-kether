# Journal — #426: Card art credits on /about, generated from the skin registry

Append-only. Never edit or delete past entries. One entry per `git push`
on this branch.

---

## 2027-01-02T04:30:50-05:00 — push 1: credits section, tests, about baselines

**Pushed:** `components/about/CardArtCredits.tsx` (a server component that lists each card skin's name, maker and date, source, licence status and, when set, `creditLine`, `holderTerms` and `culturalNote`), its seven component tests, the section rendered on `/about` above the footer, and the three regenerated `about` baselines.
**Why:** draft 1 of #426: a skin registered in `CARD_SKINS` gets its credit with no page edit, so a source that asks for a visible credit (the BnF) cannot be missed.
**Notes:** "Holding institution or source" is one line: the link text is `holder`, or the host name of `sourceUrl` when the skin names no holder (Waite-Smith shows `commons.wikimedia.org`). `licence.basis`, `licence.evidence` and `provenance.edition` are not shown; the ticket's field list leaves them out. The component takes a `skins` prop that defaults to the registry, which is how the tests inject a two-skin registry. Baselines were regenerated with `pnpm e2e:ci visual-regression --update-snapshots` with network (web fonts loaded); only the three `about` files changed. This machine has no ImageMagick: PIL cropped the tall baselines for the look.
**Commit(s):** `db76e8b..669babe` and this entry
