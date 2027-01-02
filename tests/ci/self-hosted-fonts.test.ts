import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Guards the self-hosted web fonts (#438).
 *
 * The app's three families are font files in `app/fonts/`, loaded with
 * `next/font/local`. `next/font/google` downloads them when the dev
 * server or the build starts instead; one failed request then renders
 * a fallback font and fails every visual-regression baseline with
 * text in that family.
 */

const ROOT = resolve(__dirname, '..', '..');
const FONTS_MODULE = join(ROOT, 'app', 'fonts', 'index.ts');

describe('self-hosted web fonts', () => {
  it('no tracked source file loads a font from Google at run time', () => {
    const tracked = execFileSync(
      'git',
      ['ls-files', '--', 'app', 'components', 'lib', '*.css', '*.config.*'],
      { cwd: ROOT, encoding: 'utf8' },
    )
      .split('\n')
      .filter((path) => /\.(ts|tsx|css|mjs|js)$/.test(path));
    expect(tracked).toContain('app/layout.tsx');

    const offenders = tracked.filter((path) =>
      /next\/font\/google|fonts\.googleapis\.com|fonts\.gstatic\.com/.test(
        readFileSync(join(ROOT, path), 'utf8'),
      ),
    );
    expect(offenders).toEqual([]);
  });

  it('every font file the app loads is in the repo, beside its licence', () => {
    expect(existsSync(FONTS_MODULE), 'app/fonts/index.ts').toBe(true);
    const source = readFileSync(FONTS_MODULE, 'utf8');
    const paths = [...source.matchAll(/'(\.\/[^']+\.woff2)'/g)].map((match) => match[1]);
    expect(paths.length).toBeGreaterThan(0);

    for (const path of paths) {
      const file = join(dirname(FONTS_MODULE), path);
      expect(existsSync(file), path).toBe(true);
      expect(existsSync(join(dirname(file), 'OFL.txt')), `licence beside ${path}`).toBe(true);
    }
  });
});
