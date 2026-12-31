import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Guards the path filters that let a PR skip the heavy CI jobs (#382).
 *
 * The filters are written twice: for hosted CI in the `detect changes`
 * job of `.github/workflows/ci.yml`, and for `pnpm ci:local` in
 * `scripts/ci-path-filter.sh`. Both are deny-lists: a job runs unless
 * every changed file is on a short list of paths the job cannot read.
 * This test fails when
 *
 *   - the two copies disagree about one of the sample paths below
 *     (every top-level entry of the repo is among them),
 *   - a directory that a job's code imports from is on its skip list
 *     (derived from the imports, not from a hand-kept list),
 *   - a config file a job reads is on its skip list, or
 *   - a job in `ci.yml` is gated by the wrong filter.
 *
 * Not seen by the import walk: files read at run time (`fs`, CSS
 * `url()`, `fetch`). `public` and `supabase` are added by hand for
 * that reason.
 *
 * It runs in the `typecheck + lint + test` job, which no filter gates.
 */

const ROOT = resolve(__dirname, '..', '..');
const WORKFLOW = join(ROOT, '.github', 'workflows', 'ci.yml');
const LOCAL_FILTER = join(ROOT, 'scripts', 'ci-path-filter.sh');

type Job = 'code' | 'integration';
type Triggers = Record<Job, (path: string) => boolean>;

/** The `filters: |` block of the `dorny/paths-filter` step, by name. */
function readHostedPatterns(): Record<string, string[]> {
  const lines = readFileSync(WORKFLOW, 'utf8').split('\n');
  const start = lines.findIndex((line) => /^\s+filters: \|$/.test(line));
  if (start === -1) throw new Error('no `filters: |` block in ci.yml');
  const indent = lines[start]!.search(/\S/);
  const filters: Record<string, string[]> = {};
  let current: string[] | undefined;
  for (const line of lines.slice(start + 1)) {
    if (line.trim() === '') continue;
    if (line.search(/\S/) <= indent) break;
    const text = line.trim();
    if (text.startsWith('#')) continue;
    const name = /^([a-z0-9_-]+):$/.exec(text);
    if (name) {
      current = filters[name[1]!] = [];
      continue;
    }
    const pattern = /^- '(.+)'$/.exec(text);
    if (!pattern || !current) throw new Error(`unreadable filter line: ${text}`);
    current.push(pattern[1]!);
  }
  return filters;
}

/**
 * One pattern as a predicate. Only the three shapes the filters use
 * are understood; anything else throws, so a new shape cannot slip in
 * without this test learning to read it.
 */
function toPredicate(pattern: string): (path: string) => boolean {
  if (pattern === '**') return () => true;
  const dir = /^!([A-Za-z0-9_.-]+)\/\*\*$/.exec(pattern);
  if (dir) return (path) => !path.startsWith(`${dir[1]}/`);
  const extension = /^!\*\*\/\*(\.[a-z0-9]+)$/.exec(pattern);
  if (extension) return (path) => !path.endsWith(extension[1]!);
  throw new Error(`pattern shape not supported by this test: ${pattern}`);
}

/** With `predicate-quantifier: 'every'` a file counts when every pattern matches it. */
function hostedTriggers(): Triggers {
  const patterns = readHostedPatterns();
  const build = (job: Job) => {
    const list = patterns[job];
    if (!list) throw new Error(`no \`${job}\` filter in ci.yml`);
    const predicates = list.map(toPredicate);
    return (path: string) => predicates.every((matches) => matches(path));
  };
  return { code: build('code'), integration: build('integration') };
}

/** The stages `scripts/ci-path-filter.sh` skips for a set of changed paths. */
function localSkips(paths: string[]): string[] {
  const out = execFileSync('bash', [LOCAL_FILTER], { input: paths.join('\n'), encoding: 'utf8' });
  return out.split('\n').filter(Boolean).sort();
}

/** The stages hosted CI skips: a job runs when any changed path counts for its filter. */
function hostedSkips(hosted: Triggers, paths: string[]): string[] {
  const skips: string[] = [];
  if (!paths.some(hosted.code)) skips.push('build', 'e2e');
  if (!paths.some(hosted.integration)) skips.push('integration');
  return skips.sort();
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : sourceFiles(path);
    return /\.(ts|tsx|mjs|js)$/.test(entry.name) ? [path] : [];
  });
}

/**
 * Top-level names reachable from `entry` through imports, `entry`
 * included: `@/name/…` in any form (`from`, side-effect `import`,
 * `import()`, `require()`), and relative paths that leave the
 * top-level directory.
 */
function importClosure(entry: string): string[] {
  const seen = new Set<string>();
  const queue = [entry];
  while (queue.length > 0) {
    const name = queue.pop()!;
    if (seen.has(name)) continue;
    seen.add(name);
    const dir = join(ROOT, name);
    if (!existsSync(dir) || !statSync(dir).isDirectory()) continue;
    for (const file of sourceFiles(dir)) {
      const specifiers = readFileSync(file, 'utf8').matchAll(
        /(?:\bfrom|\bimport|\bimport\(|\brequire\()\s*['"]([^'"]+)['"]/g,
      );
      for (const [, specifier] of specifiers) {
        if (specifier!.startsWith('@/')) {
          queue.push(specifier!.slice(2).split('/')[0]!);
        } else if (specifier!.startsWith('.')) {
          const target = relative(ROOT, resolve(dirname(file), specifier!));
          if (!target.startsWith('..')) queue.push(target.split('/')[0]!);
        }
      }
    }
  }
  return [...seen].sort();
}

/** A path under a top-level name: a file in it when it is a directory. */
function sampleOf(name: string): string {
  const path = join(ROOT, name);
  return existsSync(path) && statSync(path).isDirectory() ? `${name}/some/file.ts` : name;
}

const DOCS_ONLY = [
  'README.md',
  'CLAUDE.md',
  'docs/workflow.md',
  'docs/screenshots/home-desktop.png',
  'journal/382-audit-trim-ci.md',
  'design/mechanics.md',
  'reference/paths.md',
  '.claude/skills/ship-ticket/SKILL.md',
  'components/game/README.md',
];

describe('CI path filters', () => {
  const hosted = hostedTriggers();

  it('hosted CI evaluates the filters as deny-lists', () => {
    expect(readFileSync(WORKFLOW, 'utf8')).toMatch(/^\s+predicate-quantifier: 'every'$/m);
    const patterns = readHostedPatterns();
    expect(Object.keys(patterns).sort()).toEqual(['code', 'integration']);
    for (const list of Object.values(patterns)) expect(list[0]).toBe('**');
  });

  it('ci.yml and ci-path-filter.sh agree on every sample path', () => {
    const topLevel = readdirSync(ROOT)
      .filter((name) => !['node_modules', '.next', '.git', 'coverage'].includes(name))
      .map(sampleOf);
    const paths = [
      ...topLevel,
      ...DOCS_ONLY,
      'app/api/rooms/route.ts',
      'app/page.tsx',
      'components/game/TreeBoard.tsx',
      'e2e/visual-regression.spec.ts',
      'public/rider-waite-cards/00.jpg',
      'assets/marketing/hero.png',
      'supabase/migrations/0001_init.sql',
      'tests/integration/setup.ts',
      'scripts/e2e-container.sh',
      '.github/workflows/ci.yml',
      'a-new-directory/file.ts',
      'a-new-root-file.ts',
      'docsx/file.ts',
      'lib/notes.mdx',
      'lib/docs/file.ts',
      'path with spaces/file.ts',
    ];
    for (const path of paths) {
      expect({ path, skips: localSkips([path]) }).toEqual({
        path,
        skips: hostedSkips(hosted, [path]),
      });
    }
  });

  it('ci-path-filter.sh decides on the whole change list', () => {
    expect(localSkips([])).toEqual([]);
    expect(localSkips(['', '  '])).toEqual([]);
    expect(localSkips(DOCS_ONLY)).toEqual(['build', 'e2e', 'integration']);
    expect(localSkips([...DOCS_ONLY, 'app/page.tsx'])).toEqual(['integration']);
    expect(localSkips([...DOCS_ONLY, 'app/page.tsx', 'lib/rooms.ts'])).toEqual([]);
    expect(localSkips(['docs/a.md', 'supabase/migrations/0001_init.sql'])).toEqual([]);
  });

  it('ci-path-filter.sh gives the same answer for a long change list, every time', () => {
    // `grep -q` leaves at its first hit. Fed through a pipe under
    // `pipefail`, that killed the writer on a long list and the 141
    // read as "nothing to run".
    const many = [
      'lib/rooms.ts',
      ...Array.from({ length: 5000 }, (_, i) => `docs/notes/page-${i}-${'x'.repeat(40)}.md`),
    ];
    for (let run = 0; run < 5; run += 1) expect(localSkips(many)).toEqual([]);
  });

  it('ci-local.sh takes its skips from ci-path-filter.sh and sees both ends of a rename', () => {
    const script = readFileSync(join(ROOT, 'scripts', 'ci-local.sh'), 'utf8');
    expect(script).toContain('ci-path-filter.sh');
    const diffs = script.split('\n').filter((line) => /^\s*git diff /.test(line));
    expect(diffs.length).toBeGreaterThan(0);
    for (const line of diffs) expect(line).toContain('--no-renames');
  });

  it('each gated job in ci.yml waits for its own filter', () => {
    const workflow = readFileSync(WORKFLOW, 'utf8');
    const jobs = workflow.slice(workflow.indexOf('\njobs:\n'));
    const body = (job: string) => {
      const found = new RegExp(`\\n  ${job}:\\n([\\s\\S]*?)(?=\\n  [a-z0-9]+:\\n|$)`).exec(jobs);
      if (!found) throw new Error(`no job \`${job}\` in ci.yml`);
      return found[1]!.split('\n').filter((line) => /^ {4}(if|needs):/.test(line));
    };
    expect(body('verify')).toEqual([]);
    for (const job of ['build', 'e2e']) {
      expect({ job, gate: body(job) }).toEqual({
        job,
        gate: ['    needs: [changes]', "    if: needs.changes.outputs.code == 'true'"],
      });
    }
    expect(body('integration')).toEqual([
      '    needs: [changes]',
      "    if: needs.changes.outputs.integration == 'true'",
    ]);
  });

  it('build and e2e run for every directory the app imports from', () => {
    // `e2e` holds the specs and baselines, `public` the files pages
    // fetch at run time; neither is reached through an import.
    for (const name of [...importClosure('app'), 'e2e', 'public']) {
      expect({ name, runs: hosted.code(sampleOf(name)) }).toEqual({ name, runs: true });
    }
  });

  it('integration runs for every directory its tests import from', () => {
    // `supabase` holds the migrations the local stack applies.
    for (const name of [...importClosure('tests'), 'supabase']) {
      expect({ name, runs: hosted.integration(sampleOf(name)) }).toEqual({ name, runs: true });
    }
  });

  it('the import closures are the ones the filters were written for', () => {
    // Not a rule, a tripwire: when a closure grows, the two tests above
    // already decide whether the filters still hold. This one makes the
    // change visible in review.
    expect(importClosure('app')).toEqual([
      'app',
      'assets',
      'components',
      'data',
      'engine',
      'lib',
      'test',
    ]);
    expect(importClosure('tests')).toEqual(['data', 'engine', 'lib', 'test', 'tests']);
  });

  it('every job runs for the config files it reads', () => {
    const shared = ['package.json', 'pnpm-lock.yaml', 'tsconfig.json', '.github/workflows/ci.yml'];
    const code = [
      ...shared,
      'next.config.mjs',
      'tailwind.config.ts',
      'postcss.config.mjs',
      '.eslintrc.json',
      'next-env.d.ts',
      'playwright.config.ts',
      'scripts/e2e-container.sh',
    ];
    for (const path of code) {
      expect({ path, runs: hosted.code(path) }).toEqual({ path, runs: true });
    }
    for (const path of [...shared, 'vitest.integration.config.ts']) {
      expect({ path, runs: hosted.integration(path) }).toEqual({ path, runs: true });
    }
  });

  it('a path nobody listed runs every job', () => {
    for (const path of ['a-new-directory/file.ts', 'a-new-root-file.ts']) {
      expect({ path, code: hosted.code(path), integration: hosted.integration(path) }).toEqual({
        path,
        code: true,
        integration: true,
      });
    }
  });

  it('a docs-only change skips the gated jobs', () => {
    for (const path of DOCS_ONLY) {
      expect({ path, code: hosted.code(path), integration: hosted.integration(path) }).toEqual({
        path,
        code: false,
        integration: false,
      });
    }
  });

  it('a UI-only change runs build and e2e, not integration', () => {
    for (const path of ['app/page.tsx', 'components/game/TreeBoard.tsx', 'e2e/smoke.spec.ts']) {
      expect({ path, code: hosted.code(path), integration: hosted.integration(path) }).toEqual({
        path,
        code: true,
        integration: false,
      });
    }
  });
});
