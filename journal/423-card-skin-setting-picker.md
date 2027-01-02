# Journal — #423: Per-player card skin setting and picker

Append-only. Never edit or delete past entries. One entry per `git push`
on this branch.

---

## 2027-01-02T04:58:05-05:00 — push 1: card skin store, active skin in ArcanumCard, Card art picker

**Pushed:** `lib/settings/card-skin.tsx` (provider, `useCardSkin`, `CARD_SKIN_STORAGE_KEY`), mounted in `app/layout.tsx`. `ArcanumCard` is a client component and draws the active skin when it gets no `skin` prop. The settings popover has a "Card art" radio group, hidden while one skin is listed. The Pantheon and Card art groups share one `RadioGroup` component in `SettingsButton.tsx`.
**Why:** draft 1 of #423.
**Notes:** The provider takes an optional `skins` list and the hook returns it as `cardSkins`; the picker reads that list. The registry ships one skin, so the tests inject a second one (`lib/settings/__tests__/test-card-skin.ts`) through the provider instead of mocking the registry module. Storage is read in an effect after mount, never in the `useState` initializer: a test records every render and checks the first is the default skin. With one skin the popover markup is unchanged, so no visual-regression baseline moves. The Pantheon group keeps its `data-pantheon-group` and `select-pantheon-<id>` hooks; nothing outside the component reads them. Review before the push (code-reviewer, ship): one minor fixed here, a test that rendered without a pantheon provider and so could not fail; one minor deferred, the popover has no max-height and grows with each skin added.
**Commit(s):** `365dc43..d52945c`
