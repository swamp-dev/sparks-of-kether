/**
 * Safety check for an SVG card skin file (#425). The rules and their
 * reasons are in `docs/plans/tarot-skins.md` § Custom SVG skins: a skin
 * file is loaded through the card's `<image>` element, so it must be
 * static and self-contained, with no text.
 *
 * The check parses the file as XML and works from allow-lists: an
 * element or attribute that is not listed is a problem. It never matches
 * on the source string, which would miss entity-encoded and namespaced
 * forms. It refuses; it does not rewrite.
 *
 * The parser is the platform's `DOMParser`. Vitest's jsdom environment
 * provides it, so the check adds no dependency. Only the node-only skin
 * validator (`data/skins/cards/validate.ts`) imports this module: keep it
 * out of components.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';
const XLINK_NS = 'http://www.w3.org/1999/xlink';
const XMLNS_NS = 'http://www.w3.org/2000/xmlns/';
const XML_NS = 'http://www.w3.org/XML/1998/namespace';

/** Refused by name: these are the constructs the skin rules forbid outright. */
const FORBIDDEN_ELEMENTS: ReadonlySet<string> = new Set([
  'script',
  'foreignObject',
  'text',
  'image',
]);

const ALLOWED_ELEMENTS: ReadonlySet<string> = new Set([
  'svg',
  'g',
  'defs',
  'symbol',
  'use',
  'title',
  'desc',
  'style',
  // Shapes
  'path',
  'rect',
  'circle',
  'ellipse',
  'line',
  'polyline',
  'polygon',
  // Paint servers, clipping and masking
  'linearGradient',
  'radialGradient',
  'stop',
  'pattern',
  'clipPath',
  'mask',
  'marker',
  // Filters. `feImage` is left out: it loads an image.
  'filter',
  'feBlend',
  'feColorMatrix',
  'feComponentTransfer',
  'feComposite',
  'feConvolveMatrix',
  'feDiffuseLighting',
  'feDisplacementMap',
  'feDistantLight',
  'feDropShadow',
  'feFlood',
  'feFuncA',
  'feFuncB',
  'feFuncG',
  'feFuncR',
  'feGaussianBlur',
  'feMerge',
  'feMergeNode',
  'feMorphology',
  'feOffset',
  'fePointLight',
  'feSpecularLighting',
  'feSpotLight',
  'feTile',
  'feTurbulence',
]);

/** Attributes with no namespace. Event attributes (`on*`) are refused before this list is read. */
const ALLOWED_ATTRIBUTES: ReadonlySet<string> = new Set([
  // Core
  'id',
  'class',
  'style',
  'href',
  'version',
  'viewBox',
  'preserveAspectRatio',
  'transform',
  'type',
  'media',
  // Geometry
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'width',
  'height',
  'd',
  'points',
  'pathLength',
  // Paint
  'fill',
  'fill-opacity',
  'fill-rule',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-miterlimit',
  'stroke-dasharray',
  'stroke-dashoffset',
  'opacity',
  'color',
  'display',
  'visibility',
  'paint-order',
  'vector-effect',
  'shape-rendering',
  'mix-blend-mode',
  'isolation',
  // Clipping, masking, markers
  'clip-path',
  'clip-rule',
  'clipPathUnits',
  'mask',
  'maskUnits',
  'maskContentUnits',
  'marker-start',
  'marker-mid',
  'marker-end',
  'markerWidth',
  'markerHeight',
  'markerUnits',
  'refX',
  'refY',
  'orient',
  // Gradients and patterns
  'offset',
  'stop-color',
  'stop-opacity',
  'gradientUnits',
  'gradientTransform',
  'spreadMethod',
  'fx',
  'fy',
  'fr',
  'patternUnits',
  'patternContentUnits',
  'patternTransform',
  // Filters
  'filter',
  'filterUnits',
  'primitiveUnits',
  'color-interpolation-filters',
  'in',
  'in2',
  'result',
  'values',
  'mode',
  'operator',
  'k1',
  'k2',
  'k3',
  'k4',
  'dx',
  'dy',
  'stdDeviation',
  'flood-color',
  'flood-opacity',
  'lighting-color',
  'slope',
  'intercept',
  'amplitude',
  'exponent',
  'tableValues',
  'baseFrequency',
  'numOctaves',
  'seed',
  'stitchTiles',
  'scale',
  'xChannelSelector',
  'yChannelSelector',
  'radius',
  'order',
  'kernelMatrix',
  'divisor',
  'bias',
  'targetX',
  'targetY',
  'edgeMode',
  'preserveAlpha',
  'surfaceScale',
  'diffuseConstant',
  'specularConstant',
  'specularExponent',
  'azimuth',
  'elevation',
  'z',
  'pointsAtX',
  'pointsAtY',
  'pointsAtZ',
  'limitingConeAngle',
]);

/** At-rules a `<style>` may use. Every other one is refused: `@import` and `@font-face` load files. */
const ALLOWED_AT_RULES: ReadonlySet<string> = new Set(['media', 'supports']);

/** A reference to an element of the same file. */
const SAME_FILE = /^#[^\s'"()]+$/;

const tag = (element: Element): string => `<${element.localName}>`;

/** The target of a CSS `url()`, without its quotes. */
function urlTarget(raw: string): string {
  const trimmed = raw.trim();
  const quoted = /^(['"])(.*)\1$/s.exec(trimmed);
  return (quoted?.[2] ?? trimmed).trim();
}

/**
 * Problems in a piece of CSS: a `<style>` sheet, a `style` attribute or a
 * presentation attribute's value. `where` names it in the message.
 */
function checkCss(css: string, where: string, isSheet: boolean): string[] {
  const problems: string[] = [];

  // An escape can spell `url` or `@import` so that no pattern below sees it.
  if (css.includes('\\')) {
    problems.push(`CSS escape in ${where}: write the characters plainly`);
  }

  for (const match of css.matchAll(/url\(([^)]*)\)?/gi)) {
    const target = urlTarget(match[1] ?? '');
    if (!SAME_FILE.test(target)) {
      problems.push(`url() in ${where} does not point inside the file: "${target}"`);
    }
  }

  // Functions that load a file from a bare string, without url().
  for (const match of css.matchAll(/(?<![a-z])(image-set|image|src|cross-fade)\(/gi)) {
    problems.push(`${(match[1] ?? '').toLowerCase()}() in ${where} can load an external file`);
  }

  if (isSheet) {
    for (const match of css.matchAll(/@([a-z-]+)/gi)) {
      const name = (match[1] ?? '').toLowerCase();
      if (!ALLOWED_AT_RULES.has(name)) {
        problems.push(`${where} uses @${name}`);
      }
    }
  }

  return problems;
}

function checkAttribute(element: Element, attribute: Attr): string[] {
  const { name, localName, namespaceURI, value } = attribute;
  const on = `${name} on ${tag(element)}`;

  // Namespace declarations, and xml:space / xml:lang.
  if (namespaceURI === XMLNS_NS) return [];
  if (namespaceURI === XML_NS && (localName === 'space' || localName === 'lang')) return [];

  const isHref = localName === 'href' && (namespaceURI === null || namespaceURI === XLINK_NS);
  if (isHref) {
    return SAME_FILE.test(value.trim())
      ? []
      : [`href "${value}" on ${tag(element)} does not point inside the file`];
  }

  if (namespaceURI !== null) return [`attribute ${on} is not on the allow-list`];
  if (/^on/i.test(localName)) return [`event attribute ${on}`];
  if (!ALLOWED_ATTRIBUTES.has(localName)) return [`attribute ${on} is not on the allow-list`];

  return checkCss(value, on, false);
}

function checkElement(element: Element): string[] {
  const name = element.localName;
  if (element.namespaceURI !== SVG_NS) {
    return [
      `element ${tag(element)} (namespace ${element.namespaceURI ?? 'none'}) is not on the allow-list`,
    ];
  }
  if (FORBIDDEN_ELEMENTS.has(name)) return [`forbidden element ${tag(element)}`];
  if (!ALLOWED_ELEMENTS.has(name)) return [`element ${tag(element)} is not on the allow-list`];

  const problems = Array.from(element.attributes).flatMap((attribute) =>
    checkAttribute(element, attribute),
  );

  if (name === 'style') {
    // A browser builds the sheet from the element's own text nodes. An
    // element child would split the CSS the check reads from the CSS the
    // browser reads, so it is refused, and only the own text is checked.
    const children = Array.from(element.childNodes);
    for (const child of children) {
      if (child.nodeType === child.ELEMENT_NODE) {
        problems.push(`element ${tag(child as Element)} inside <style>`);
      } else if (child.nodeType === child.PROCESSING_INSTRUCTION_NODE) {
        problems.push(`processing instruction <?${child.nodeName}?>`);
      }
    }
    const ownText = children
      .filter(
        (child) =>
          child.nodeType === child.TEXT_NODE || child.nodeType === child.CDATA_SECTION_NODE,
      )
      .map((child) => child.nodeValue ?? '')
      .join('');
    problems.push(...checkCss(ownText, '<style>', true));
    return problems;
  }

  for (const child of Array.from(element.childNodes)) {
    if (child.nodeType === child.ELEMENT_NODE) {
      problems.push(...checkElement(child as Element));
    } else if (child.nodeType === child.PROCESSING_INSTRUCTION_NODE) {
      problems.push(`processing instruction <?${child.nodeName}?>`);
    }
  }

  return problems;
}

/** A decimal number as SVG writes one: no hex, no `Infinity`. */
const NUMBER = /^[+-]?(\d+(\.\d*)?|\.\d+)(e[+-]?\d+)?$/i;

function isViewBox(value: string | null): boolean {
  if (value === null) return false;
  // Numbers are separated by whitespace, a single comma, or both.
  const parts = value.trim().split(/\s*,\s*|\s+/);
  if (parts.length !== 4 || !parts.every((part) => NUMBER.test(part))) return false;
  const [, , width, height] = parts.map(Number);
  return (width ?? 0) > 0 && (height ?? 0) > 0;
}

/**
 * Checks the source of an SVG skin file. Returns a list of problems; empty
 * when the file is safe to ship as card art.
 *
 * A refused or unlisted element is reported once: its attributes and
 * children are not read.
 */
export function checkSkinSvg(source: string): string[] {
  if (typeof DOMParser === 'undefined') {
    throw new Error('checkSkinSvg needs a DOMParser: run it under the jsdom test environment');
  }
  const document = new DOMParser().parseFromString(source, 'image/svg+xml');
  const root = document.documentElement;

  // A parse failure comes back as a <parsererror> document, not an exception.
  if (root.localName === 'parsererror' && root.namespaceURI !== SVG_NS) {
    const detail = (root.textContent ?? '').trim().split('\n')[0] ?? '';
    return [`not well-formed XML: ${detail}`];
  }

  const problems: string[] = [];
  for (const node of Array.from(document.childNodes)) {
    if (node.nodeType === node.DOCUMENT_TYPE_NODE) {
      // A DOCTYPE can declare entities that stand for any text in the file.
      problems.push('DOCTYPE declaration');
    } else if (node.nodeType === node.PROCESSING_INSTRUCTION_NODE) {
      problems.push(`processing instruction <?${node.nodeName}?>`);
    }
  }

  if (root.namespaceURI !== SVG_NS || root.localName !== 'svg') {
    return [...problems, `root element ${tag(root)} is not an SVG <svg> element`];
  }
  if (!isViewBox(root.getAttribute('viewBox'))) {
    problems.push('missing viewBox: the root needs viewBox="min-x min-y width height"');
  }

  return [...problems, ...checkElement(root)];
}
