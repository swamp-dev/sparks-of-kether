# Journal — #415: Tree skin contract, registry and the classic skin

Append-only. Never edit or delete past entries. One entry per `git push`
on this branch.

---

## 2027-01-02T05:20:49-05:00 — push 1: skin format, registry, classic, TreeBoard reads a skin

**Pushed:** `TreeSkin` (extends `SkinManifestBase`), the registry with
`resolveTreeSkin(id)` and `resolveTreeSkinFields(skin)`, `validateTreeSkin`,
the contrast check, the `classic` skin, and `TreeBoard`'s optional `skin`
prop (resting path stroke, node ring, starfield, ground rect, backdrop and
foreground layers). Default is `classic`: no DOM change, no snapshot or
baseline touched.
**Why:** draft 1 plus the first review's fixes.
**Notes:**
- `data/` must not import from `components/`: it puts `components` in the
  integration tests' import closure and `tests/ci/path-filters.test.ts`
  fails. The luminance helper moved to `lib/colour-contrast.ts`. The same
  tripwire fires when a `data/` test imports `tailwind.config.ts`; the test
  reads it as text instead.
- `exactOptionalPropertyTypes` is on: build an object with optional keys by
  conditional spread, not by assigning `undefined`.
- Adding any attribute to the starfield group or a resting line changes the
  unit snapshot. `classic` sets no `linecap` and no `dash` for that reason.
- Review 1 (code-reviewer, verdict fix): the contrast check passed an
  opacity above 1 (a blended channel overflowed two hex digits). Fixed: an
  opacity outside 0..1 is a reported problem. Minors fixed here: halo
  constant shared with `TreeBoard`, registry ids tied to `TreeSkinId`,
  `VOID_GROUND` tied to tailwind by a test. Deferred: layer file name
  check, which belongs with the asset test in #417.
**Commit(s):** `b528e2d..cf66434`
