# Web fonts

The font files the app serves, loaded with `next/font/local` in
[`index.ts`](index.ts). Nothing is downloaded when the dev server or
the build starts (#438). The type stack and its rules are in
[`docs/typography.md`](../../docs/typography.md).

| Directory | Family | Version on Google Fonts | Licence |
|---|---|---|---|
| `fraunces/` | Fraunces, variable (`opsz` 9–144, `wght` 100–900) | v40 | [OFL 1.1](fraunces/OFL.txt) |
| `inter/` | Inter, variable (`wght` 100–900) | v21 | [OFL 1.1](inter/OFL.txt) |
| `frank-ruhl-libre/` | Frank Ruhl Libre, variable (`wght`), served at 400, 500 and 700 | v23 | [OFL 1.1](frank-ruhl-libre/OFL.txt) |

## Where the files come from

They are the WOFF2 subsets that Google Fonts served on 2027-01-02 for
these stylesheets, unchanged, one file per `/* subset */` block, named
`<family>-<subset>.woff2`:

```
https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,100..900&display=swap
https://fonts.googleapis.com/css2?family=Inter:wght@100..900&display=swap
https://fonts.googleapis.com/css2?family=Frank+Ruhl+Libre:wght@400;500;700&display=swap
```

These are the requests Next's Google font loader made before, so the glyphs
are the same ones the visual-regression baselines were drawn with.
Each `OFL.txt` is the family's licence file from
`https://github.com/google/fonts` (`ofl/<family>/OFL.txt`).

## Updating or adding a font

1. Request the stylesheet with a current browser's `User-Agent` (an
   old one gets TTF, not WOFF2) and download each subset's file.
2. Copy each block's `unicode-range` into `index.ts` unchanged, and
   list a family's subsets in the reverse of the stylesheet's order;
   the comment in `index.ts` says why. A new family also needs a
   fallback face in `app/globals.css`.
3. Keep the family's `OFL.txt` beside its files.
4. Regenerate the visual-regression baselines
   (`pnpm e2e:ci visual-regression --update-snapshots`) and look at
   them.
