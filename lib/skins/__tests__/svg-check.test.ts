import { describe, expect, it } from 'vitest';

import { checkSkinSvg } from '../svg-check';

const SVG_NS = 'http://www.w3.org/2000/svg';
const XLINK_NS = 'http://www.w3.org/1999/xlink';

/** Wraps a body in a valid root element. */
const svg = (body: string, rootAttributes = ''): string =>
  `<svg xmlns="${SVG_NS}" xmlns:xlink="${XLINK_NS}" viewBox="0 0 180 142" ${rootAttributes}>${body}</svg>`;

const CLEAN = svg(`
  <title>The Fool</title>
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#1a1542" />
      <stop offset="100%" stop-color="#0a0820" />
    </linearGradient>
    <clipPath id="frame"><rect x="0" y="0" width="180" height="142" /></clipPath>
    <filter id="soft"><feGaussianBlur stdDeviation="2" /></filter>
    <path id="ray" d="M0 0 L10 40" stroke="#f4e9c1" stroke-width="1.5" />
    <style>.sun { fill: #f4e9c1; } .hill { fill: url(#sky); }</style>
  </defs>
  <rect width="180" height="142" fill="url(#sky)" />
  <g clip-path="url(#frame)" filter="url('#soft')" style="opacity: 0.9">
    <circle class="sun" cx="90" cy="50" r="24" />
    <use href="#ray" transform="translate(90 50)" />
    <use xlink:href="#ray" transform="translate(90 50) rotate(40)" />
  </g>
`);

describe('checkSkinSvg', () => {
  it('reports each forbidden construct and accepts a clean file', () => {
    expect(checkSkinSvg(CLEAN)).toEqual([]);

    const cases: readonly (readonly [string, RegExp])[] = [
      [svg('<script>alert(1)</script>'), /forbidden element <script>/],
      [
        svg('<foreignObject><div xmlns="http://www.w3.org/1999/xhtml" /></foreignObject>'),
        /forbidden element <foreignObject>/,
      ],
      [svg('<text x="10" y="20">The Fool</text>'), /forbidden element <text>/],
      [svg('<image href="#a" width="10" height="10" />'), /forbidden element <image>/],
      [svg('<use href="other.svg#ray" />'), /href "other\.svg#ray" on <use>/],
      [
        svg('<rect width="1" height="1" />', 'onload="alert(1)"'),
        /event attribute onload on <svg>/,
      ],
      [
        svg('<rect width="1" height="1" fill="url(https://example.org/p.svg#a)" />'),
        /url\(\) in fill on <rect>/,
      ],
      [svg('<style>@import "https://example.org/a.css";</style>'), /@import/],
      [svg('<blink />'), /<blink> is not on the allow-list/],
    ];
    for (const [source, expected] of cases) {
      const problems = checkSkinSvg(source);
      expect(problems, source).toHaveLength(1);
      expect(problems[0]).toMatch(expected);
    }
  });

  it('reports a missing or malformed viewBox', () => {
    expect(checkSkinSvg(`<svg xmlns="${SVG_NS}"><rect width="1" height="1" /></svg>`)).toEqual([
      expect.stringMatching(/viewBox/),
    ]);
    expect(checkSkinSvg(`<svg xmlns="${SVG_NS}" viewBox="0 0 180" />`)).toEqual([
      expect.stringMatching(/viewBox/),
    ]);
  });

  it('reports a root element that is not an SVG <svg>', () => {
    expect(checkSkinSvg('<svg viewBox="0 0 1 1" />')).toEqual([
      expect.stringMatching(/root element/),
    ]);
    expect(checkSkinSvg(`<g xmlns="${SVG_NS}" />`)).toEqual([
      expect.stringMatching(/root element/),
    ]);
  });

  it('reports a file that is not well-formed XML', () => {
    for (const source of ['', 'not xml', `<svg xmlns="${SVG_NS}" viewBox="0 0 1 1"><g></svg>`]) {
      expect(checkSkinSvg(source), source).toEqual([expect.stringMatching(/not well-formed XML/)]);
    }
  });

  it('allows references inside the file', () => {
    const source = svg(`
      <defs>
        <radialGradient id="base"><stop offset="0" stop-color="#fff" /></radialGradient>
        <radialGradient id="glow" href="#base" />
        <mask id="m"><rect width="10" height="10" fill="#fff" /></mask>
      </defs>
      <rect width="10" height="10" fill="url( #glow )" mask='url("#m")' style="stroke: url(#base)" />
    `);
    expect(checkSkinSvg(source)).toEqual([]);
  });

  it('reads an entity-encoded href as the parser does', () => {
    // &#104; is 'h': a string match on "http" would miss it.
    const numeric = checkSkinSvg(svg('<use href="&#104;ttps://example.org/x.svg#a" />'));
    expect(numeric).toEqual([expect.stringMatching(/href "https:\/\/example\.org\/x\.svg#a"/)]);

    const script = checkSkinSvg(svg('<use xlink:href="&#x6A;avascript:alert(1)" />'));
    expect(script).toEqual([expect.stringMatching(/href "javascript:alert\(1\)"/)]);
  });

  it('refuses a DOCTYPE, so a file cannot declare its own entities', () => {
    const source = `<!DOCTYPE svg [<!ENTITY away "https://example.org/x.svg#a">]>${svg('<use href="&away;" />')}`;
    expect(checkSkinSvg(source)).toContainEqual(expect.stringMatching(/DOCTYPE/));
  });

  it('refuses a processing instruction', () => {
    const source = `<?xml-stylesheet href="https://example.org/a.css"?>${svg('')}`;
    expect(checkSkinSvg(source)).toEqual([expect.stringMatching(/processing instruction/)]);
  });

  it('refuses a processing instruction inside an element, <style> included', () => {
    for (const body of ['<g><?note x?></g>', '<style><?note x?></style>']) {
      expect(checkSkinSvg(svg(body)), body).toEqual([
        expect.stringMatching(/processing instruction <\?note\?>/),
      ]);
    }
  });

  it('judges an element by its namespace, not its prefix', () => {
    const prefixed = `<s:svg xmlns:s="${SVG_NS}" viewBox="0 0 1 1"><s:script>alert(1)</s:script></s:svg>`;
    expect(checkSkinSvg(prefixed)).toEqual([expect.stringMatching(/forbidden element <script>/)]);

    // An allow-listed name in another namespace is a different element.
    const foreign = svg('<rect xmlns="http://www.w3.org/1999/xhtml" />');
    expect(checkSkinSvg(foreign)).toEqual([expect.stringMatching(/<rect>.*not on the allow-list/)]);

    // xlink:href under another prefix is still a link.
    const relinked = `<svg xmlns="${SVG_NS}" xmlns:l="${XLINK_NS}" viewBox="0 0 1 1"><use l:href="//example.org/x.svg#a" /></svg>`;
    expect(checkSkinSvg(relinked)).toEqual([expect.stringMatching(/href "\/\/example\.org/)]);
  });

  it('reports an attribute that is not on the allow-list', () => {
    expect(checkSkinSvg(svg('<rect width="1" height="1" data-tool="x" />'))).toEqual([
      expect.stringMatching(/attribute data-tool on <rect> is not on the allow-list/),
    ]);
    // A namespaced attribute with an allow-listed local name is not that attribute.
    const source = `<svg xmlns="${SVG_NS}" xmlns:e="https://example.org/ns" viewBox="0 0 1 1"><rect e:fill="#fff" /></svg>`;
    expect(checkSkinSvg(source)).toEqual([expect.stringMatching(/attribute e:fill on <rect>/)]);
  });

  it('reports an event attribute in any letter case', () => {
    expect(checkSkinSvg(svg('<rect ONCLICK="x()" />'))).toEqual([
      expect.stringMatching(/event attribute ONCLICK on <rect>/),
    ]);
  });

  it('reports every url() that leaves the file, in attributes and in <style>', () => {
    const cases = [
      svg('<rect style="fill: url(paint.svg#a)" />'),
      svg('<rect style="fill: URL( \'https://example.org/a.svg#p\' )" />'),
      svg('<rect mask="url(data:image/svg+xml;base64,AAAA)" />'),
      svg('<rect fill="url()" />'),
      svg('<style>.a { fill: url("//example.org/a.svg#p"); }</style>'),
      svg('<style><![CDATA[ .a { filter: url(f.svg#blur) } ]]></style>'),
    ];
    for (const source of cases) {
      expect(checkSkinSvg(source), source).toEqual([expect.stringMatching(/url\(\)/)]);
    }
  });

  it('refuses CSS that can load a file without url()', () => {
    const cases: readonly (readonly [string, RegExp])[] = [
      [svg('<style>@IMPORT url(#a);</style>'), /@import/],
      [svg('<style>@im\\70ort "a.css";</style>'), /escape/],
      [svg('<rect style="fill: u\\72l(a.svg#p)" />'), /escape/],
      [svg('<style>.a { background: image-set("a.png" 1x); }</style>'), /image-set\(\)/],
      [svg('<style>@font-face { font-family: x; src: local(x); }</style>'), /@font-face/],
    ];
    for (const [source, expected] of cases) {
      expect(checkSkinSvg(source), source).toContainEqual(expect.stringMatching(expected));
    }
  });

  it('refuses an element inside <style>, which hides CSS from the check', () => {
    // A browser builds the sheet from the <style> element's own text nodes,
    // so it reads `url(` and `@import` here; the text of the whole subtree
    // reads `urxl(` and `@media import`.
    const cases = [
      svg('<style>.a{fill:ur<g>x</g>l(https://example.org/p.svg#a)}</style>'),
      svg('<style>@<g>media </g>import "https://example.org/a.css";</style>'),
      svg('<style>.a{background:u<desc> </desc>rl(https://example.org/x.png)}</style>'),
    ];
    for (const source of cases) {
      const problems = checkSkinSvg(source);
      expect(problems, source).toContainEqual(expect.stringMatching(/inside <style>/));
      // The CSS the browser reads is checked too.
      expect(problems, source).toContainEqual(expect.stringMatching(/url\(\)|@import/));
    }
  });

  it('reads a viewBox as plain decimal numbers', () => {
    const withViewBox = (viewBox: string): string[] =>
      checkSkinSvg(`<svg xmlns="${SVG_NS}" viewBox="${viewBox}" />`);
    expect(withViewBox('0,0,180,142')).toEqual([]);
    expect(withViewBox(' -10 -10 1.8e2 142.5 ')).toEqual([]);
    for (const viewBox of [
      '0x0 0 0xB4 142',
      '0 0 0 142',
      '0 0 180 -1',
      '0 0 180 Infinity',
      '0,,0 180 142',
    ]) {
      expect(withViewBox(viewBox), viewBox).toEqual([expect.stringMatching(/viewBox/)]);
    }
  });

  it('reports every problem in a file, not only the first', () => {
    const problems = checkSkinSvg(
      `<svg xmlns="${SVG_NS}"><script /><text>a</text><rect onclick="x()" fill="url(a.svg#b)" /></svg>`,
    );
    expect(problems).toHaveLength(5);
  });
});
