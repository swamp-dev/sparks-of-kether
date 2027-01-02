# Journal — #425: SVG card skins with a safety check, treatment and tint options

Append-only. Never edit or delete past entries. One entry per `git push`
on this branch.

---

## 2027-01-02T06:18:00-05:00 — push 1: checkSkinSvg, SVG files checked by the skin validator

**Pushed:** `lib/skins/svg-check.ts` (`checkSkinSvg`: parses a skin file as XML and refuses anything off its element and attribute allow-lists) with its tests; `validateCardSkin` runs it on every file of a `format: 'svg'` skin and on any `.svg` file; a two-file test-only SVG skin under `data/skins/__tests__/fixtures/svg-skin/`; a component test that pins `treatment` and `tint` each on its own; the refusal list in `docs/plans/tarot-skins.md`.
**Why:** draft 1 of #425.
**Notes:** `ArcanumCard` already honoured `treatment` and `tint` (#422, #423), so the component and `data/skins/types.ts` did not change and no visual-regression baseline moved. The parser is the platform `DOMParser`, which vitest's jsdom environment provides: no import and no new dependency (`jsdom` has no types installed, so a direct import would not typecheck). `checkSkinSvg` throws outside a DOM environment; a plain-node script that wants it needs jsdom set up first. A parse failure comes back as a `<parsererror>` document, not an exception. The XML side works from the parsed tree (namespace and local name, entity-decoded values); the CSS side is pattern-based on the parsed text, so it is strict: any backslash escape is refused, and only `@media` and `@supports` pass. Review (code-reviewer): round 1 said fix, one significant finding: an element inside `<style>` made the text the check read differ from the sheet a browser builds, so `url()` and `@import` could hide. Fixed by refusing element children of `<style>` and checking only its own text nodes. Round 2 said ship; its three small minors (processing instruction inside `<style>`, a backtracking number pattern, `0,,0` in a viewBox) are fixed in `07c81d7`. Deferred minors, noted on #425: CSS comments are not ignored (a comment holding `url(` or `@word` is refused; fails safe), the allow-list lacks some design-tool attributes (`overflow`, `transform-origin`, `role`, `aria-hidden`) and `<metadata>`, and a non-UTF-8 XML declaration is not refused. One e2e flake seen once in the first local run, unrelated to this diff: `full-playthrough.spec.ts` seed 375 stalled on "Meditate" and passed on retry.
**Commit(s):** `3e0e316..07c81d7`
