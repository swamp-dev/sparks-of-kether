import type { CSSProperties } from 'react';
import localFont from 'next/font/local';

/**
 * The app's three web fonts, served from font files in this directory
 * (#438). Nothing is downloaded when the dev server or the build
 * starts. See `docs/typography.md` and `README.md` beside this file.
 *
 * The files are the subsets Google Fonts serves for each family. A
 * browser downloads a subset only when the page has a character in its
 * `unicode-range`, so a Latin page fetches one file per family.
 *
 * `next/font/local` takes one `unicode-range` per call, so each subset
 * is its own call and its own generated family. A `--font-*` variable
 * lists a family's subsets, and the browser takes each character from
 * the first one whose range holds it and whose file has the glyph. In
 * Google's stylesheet the last `@font-face` of a family is tried
 * first, so each list below is that stylesheet's order reversed, with
 * the ranges copied unchanged. The choice per character is then the
 * same one.
 *
 * Each list ends with the family's metric-adjusted fallback face from
 * `app/globals.css`. The loader's own (`adjustFontFallback`) is off:
 * it would sit right after the subset that declares it and, having no
 * range, hide the subsets behind it.
 *
 * The font loader needs literal arguments, so the ranges are repeated
 * and not shared constants.
 */

const displayLatin = localFont({
  src: './fraunces/fraunces-latin.woff2',
  weight: '100 900',
  style: 'normal',
  display: 'swap',
  preload: true,
  adjustFontFallback: false,
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    },
  ],
});

const displayLatinExt = localFont({
  src: './fraunces/fraunces-latin-ext.woff2',
  weight: '100 900',
  style: 'normal',
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF',
    },
  ],
});

const displayVietnamese = localFont({
  src: './fraunces/fraunces-vietnamese.woff2',
  weight: '100 900',
  style: 'normal',
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB',
    },
  ],
});

const sansLatin = localFont({
  src: './inter/inter-latin.woff2',
  weight: '100 900',
  style: 'normal',
  display: 'swap',
  preload: true,
  adjustFontFallback: false,
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    },
  ],
});

const sansLatinExt = localFont({
  src: './inter/inter-latin-ext.woff2',
  weight: '100 900',
  style: 'normal',
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF',
    },
  ],
});

const sansVietnamese = localFont({
  src: './inter/inter-vietnamese.woff2',
  weight: '100 900',
  style: 'normal',
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB',
    },
  ],
});

const sansGreek = localFont({
  src: './inter/inter-greek.woff2',
  weight: '100 900',
  style: 'normal',
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
  declarations: [
    {
      prop: 'unicode-range',
      value: 'U+0370-0377, U+037A-037F, U+0384-038A, U+038C, U+038E-03A1, U+03A3-03FF',
    },
  ],
});

const sansGreekExt = localFont({
  src: './inter/inter-greek-ext.woff2',
  weight: '100 900',
  style: 'normal',
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
  declarations: [{ prop: 'unicode-range', value: 'U+1F00-1FFF' }],
});

const sansCyrillic = localFont({
  src: './inter/inter-cyrillic.woff2',
  weight: '100 900',
  style: 'normal',
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: 'unicode-range', value: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116' },
  ],
});

const sansCyrillicExt = localFont({
  src: './inter/inter-cyrillic-ext.woff2',
  weight: '100 900',
  style: 'normal',
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
  declarations: [
    {
      prop: 'unicode-range',
      value: 'U+0460-052F, U+1C80-1C8A, U+20B4, U+2DE0-2DFF, U+A640-A69F, U+FE2E-FE2F',
    },
  ],
});

const hebrewLatin = localFont({
  src: [
    { path: './frank-ruhl-libre/frank-ruhl-libre-latin.woff2', weight: '400', style: 'normal' },
    { path: './frank-ruhl-libre/frank-ruhl-libre-latin.woff2', weight: '500', style: 'normal' },
    { path: './frank-ruhl-libre/frank-ruhl-libre-latin.woff2', weight: '700', style: 'normal' },
  ],
  display: 'swap',
  preload: true,
  adjustFontFallback: false,
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    },
  ],
});

const hebrewLatinExt = localFont({
  src: [
    { path: './frank-ruhl-libre/frank-ruhl-libre-latin-ext.woff2', weight: '400', style: 'normal' },
    { path: './frank-ruhl-libre/frank-ruhl-libre-latin-ext.woff2', weight: '500', style: 'normal' },
    { path: './frank-ruhl-libre/frank-ruhl-libre-latin-ext.woff2', weight: '700', style: 'normal' },
  ],
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF',
    },
  ],
});

const hebrewHebrew = localFont({
  src: [
    { path: './frank-ruhl-libre/frank-ruhl-libre-hebrew.woff2', weight: '400', style: 'normal' },
    { path: './frank-ruhl-libre/frank-ruhl-libre-hebrew.woff2', weight: '500', style: 'normal' },
    { path: './frank-ruhl-libre/frank-ruhl-libre-hebrew.woff2', weight: '700', style: 'normal' },
  ],
  display: 'swap',
  preload: true,
  adjustFontFallback: false,
  declarations: [
    {
      prop: 'unicode-range',
      value: 'U+0307-0308, U+0590-05FF, U+200C-2010, U+20AA, U+25CC, U+FB1D-FB4F',
    },
  ],
});

function stack(fallback: string, ...faces: { style: { fontFamily: string } }[]): string {
  return [...faces.map((face) => face.style.fontFamily), `'${fallback}'`].join(', ');
}

/**
 * The `--font-display`, `--font-sans` and `--font-hebrew` custom
 * properties, for the `style` of `<html>`. Tailwind's `font-*`
 * utilities and the SVG text in the components read them.
 */
export const fontVariables = {
  '--font-display': stack('Fraunces Fallback', displayLatin, displayLatinExt, displayVietnamese),
  '--font-sans': stack(
    'Inter Fallback',
    sansLatin,
    sansLatinExt,
    sansVietnamese,
    sansGreek,
    sansGreekExt,
    sansCyrillic,
    sansCyrillicExt,
  ),
  '--font-hebrew': stack('Frank Ruhl Libre Fallback', hebrewLatin, hebrewLatinExt, hebrewHebrew),
} as CSSProperties;
