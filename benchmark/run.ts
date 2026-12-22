// Runs debarrier and axe-core on a list of public pages, politely, and keeps everything.
//
//   npx tsx benchmark/run.ts --pages benchmark/pages.csv --out benchmark-runs --run 2027-01-11
//
// pages.csv: one page per line, `sample,platform,site,url,kind` with a header row; no commas in values.
// Every page is checked at desktop and phone size. See benchmark/README.md for the rules it keeps.
// Uses the build in dist/ (run `npm run build` first): functions sent into the page must not pass through tsx.

import { parseArgs } from 'node:util';
import { mkdir, readFile, writeFile, appendFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, type Browser } from 'playwright';
import { AxeBuilder } from '@axe-core/playwright';
import { tabWalk, type WalkResult } from '../dist/tab-walk/walk.js';
import { allowed, robotsFromResponse } from './robots.ts';
import { csvCell } from './csv.ts';
import { collectEvidence, countVerdicts, keepAxeElements, matchIssues, relate, type AxeNode } from './match.ts';

export const AGENT = 'debarrier-benchmark (+https://debarrier.dev/benchmark)';
const VIEWPORTS = { desktop: { width: 1280, height: 900 }, phone: { width: 390, height: 844 } } as const;
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
// Page titles that mean a bot check or an error page answered instead of the site.
const BLOCK_TITLES = /just a moment|attention required|access denied|verifying|are you a robot|captcha|request rejected|forbidden/i;

export interface PageRow {
  sample: string;
  platform: string;
  site: string;
  url: string;
  kind: string;
}

export function readPages(csv: string): PageRow[] {
  const [head, ...lines] = csv.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#'));
  const cols = head.split(',').map((c) => c.trim());
  for (const c of ['sample', 'platform', 'site', 'url', 'kind']) if (!cols.includes(c)) throw new Error(`pages file has no "${c}" column`);
  return lines.map((l, i) => {
    const v = l.split(',').map((s) => s.trim());
    if (v.length !== cols.length) throw new Error(`pages file line ${i + 2}: ${v.length} values, expected ${cols.length}`);
    return Object.fromEntries(cols.map((c, j) => [c, v[j]])) as unknown as PageRow;
  });
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'page';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const robotsCache = new Map<string, ReturnType<typeof robotsFromResponse>>();
/** Whether robots.txt lets us load this page; a reason when it does not. */
async function robotsCheck(url: string): Promise<{ ok: boolean; note: string }> {
  const u = new URL(url);
  if (!/^https?:$/.test(u.protocol)) return { ok: true, note: '' };
  if (!robotsCache.has(u.origin)) {
    let status: number | null = null;
    let text = '';
    try {
      const r = await fetch(`${u.origin}/robots.txt`, { headers: { 'user-agent': AGENT }, signal: AbortSignal.timeout(15000) });
      status = r.status;
      text = await r.text();
    } catch {
      status = null;
    }
    robotsCache.set(u.origin, robotsFromResponse(status, text, AGENT));
  }
  const rules = robotsCache.get(u.origin)!;
  if (rules === 'none') return { ok: true, note: '' };
  if (rules === 'unreadable') return { ok: false, note: 'robots.txt could not be read, so the site is skipped' };
  return allowed(rules, u.pathname + u.search) ? { ok: true, note: '' } : { ok: false, note: 'robots.txt disallows this page' };
}

const lastVisit = new Map<string, number>();
async function politeWait(url: string, gapMs: number) {
  const host = new URL(url).host;
  const wait = (lastVisit.get(host) ?? 0) + gapMs - Date.now();
  if (wait > 0) await sleep(wait);
  lastVisit.set(host, Date.now());
}

type Status = 'ok' | 'robots' | 'blocked' | 'error';
interface ResultRow {
  sample: string; platform: string; site: string; kind: string; url: string; viewport: string;
  status: Status; http: number | ''; stops: number | ''; ended_by: string; errors: number | ''; warnings: number | '';
  by_kind: string; axe_violations: number | ''; axe_nodes: number | '';
  caught: number | ''; caught_nearby: number | ''; review: number | ''; missed: number | ''; unresolved: number | '';
  seconds: number; dir: string; note: string;
}
const COLUMNS: (keyof ResultRow)[] = ['sample', 'platform', 'site', 'kind', 'url', 'viewport', 'status', 'http', 'stops', 'ended_by', 'errors', 'warnings', 'by_kind', 'axe_violations', 'axe_nodes', 'caught', 'caught_nearby', 'review', 'missed', 'unresolved', 'seconds', 'dir', 'note'];

async function runOne(browser: Browser, row: PageRow, viewport: keyof typeof VIEWPORTS, dir: string, opts: { gapMs: number; maxStops: number; ua: string }): Promise<ResultRow> {
  const started = Date.now();
  const base = { sample: row.sample, platform: row.platform, site: row.site, kind: row.kind, url: row.url, viewport, http: '' as const, stops: '' as const, ended_by: '', errors: '' as const, warnings: '' as const, by_kind: '', axe_violations: '' as const, axe_nodes: '' as const, caught: '' as const, caught_nearby: '' as const, review: '' as const, missed: '' as const, unresolved: '' as const, dir, note: '' };
  const done = (r: Partial<ResultRow> & { status: Status }): ResultRow => ({ ...base, ...r, seconds: Math.round((Date.now() - started) / 100) / 10 });

  const robots = await robotsCheck(row.url);
  if (!robots.ok) return done({ status: 'robots', note: robots.note });
  await politeWait(row.url, opts.gapMs);
  await mkdir(dir, { recursive: true });

  // deviceScaleFactor 1 on every machine, so screenshots and focus ratings compare.
  const ctx = await browser.newContext({ viewport: VIEWPORTS[viewport], deviceScaleFactor: 1, userAgent: opts.ua });
  const page = await ctx.newPage();
  try {
    const response = await page.goto(row.url, { waitUntil: 'load', timeout: 45000 });
    await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(1000);
    const http = response?.status() ?? 0;
    await writeFile(join(dir, 'page.html'), await page.content());
    const title = await page.title();
    if (http === 401 || http === 403 || http === 429 || http === 503 || BLOCK_TITLES.test(title)) {
      await page.screenshot({ path: join(dir, 'blocked.png') });
      return done({ status: 'blocked', http, note: `title: ${title.slice(0, 80)}` });
    }

    // axe first: it only reads the page. The tab walk moves focus and opens things.
    const axe = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
    const short = (list: typeof axe.violations) => list.map((v) => ({ id: v.id, impact: v.impact, tags: v.tags, help: v.help, nodes: v.nodes.map((n) => ({ target: n.target, html: n.html.slice(0, 300) })) }));
    const violations = short(axe.violations);
    await writeFile(join(dir, 'axe.json'), JSON.stringify({ version: axe.testEngine.version, url: axe.url, violations, incomplete: short(axe.incomplete) }, null, 2));
    const axeNodes: AxeNode[] = [
      ...axe.violations.flatMap((v) => v.nodes.map((n) => ({ rule: v.id, result: 'violation' as const, tags: v.tags, target: n.target as unknown[] }))),
      ...axe.incomplete.flatMap((v) => v.nodes.map((n) => ({ rule: v.id, result: 'incomplete' as const, tags: v.tags, target: n.target as unknown[] }))),
    ];
    // Before the walk opens menus and moves things: keep the elements axe named.
    await keepAxeElements(page, axeNodes);

    const walk: WalkResult = await tabWalk(page, { maxStops: opts.maxStops, outDir: dir });
    await writeFile(join(dir, 'report.json'), JSON.stringify(walk, null, 2));
    const rel = await relate(page, walk.issues);
    const matches = matchIssues(walk.issues, axeNodes, rel);
    const verdicts = countVerdicts(matches);
    // The page navigated during the walk if the kept elements are gone; then nothing can be compared.
    const axeLost = axeNodes.length > 0 && rel.axeFound.length === 0;
    await writeFile(join(dir, 'matches.json'), JSON.stringify({ axeNodes: axeNodes.length, axeFound: rel.axeFound.filter(Boolean).length, axeLost, verdicts, matches }, null, 2));
    // Last: it scrolls the page and draws an outline into it.
    await writeFile(join(dir, 'evidence.json'), JSON.stringify(await collectEvidence(page, walk.issues, dir), null, 2));
    const errors = walk.issues.filter((i) => i.level === 'error').length;
    const kinds = new Map<string, number>();
    for (const i of walk.issues) kinds.set(i.kind, (kinds.get(i.kind) ?? 0) + 1);
    return done({
      status: 'ok', http, stops: walk.stops.length, ended_by: walk.endedBy, errors, warnings: walk.issues.length - errors,
      by_kind: [...kinds].map(([k, n]) => `${k}:${n}`).join(' '),
      axe_violations: violations.length, axe_nodes: violations.reduce((s, v) => s + v.nodes.length, 0),
      caught: verdicts.caught, caught_nearby: verdicts['caught-nearby'], review: verdicts.review, missed: verdicts.missed, unresolved: verdicts.unresolved,
      note: axeLost ? 'the page navigated during the walk; findings not compared with axe' : '',
    });
  } catch (err) {
    return done({ status: 'error', note: String(err instanceof Error ? err.message : err).split('\n')[0].slice(0, 200) });
  } finally {
    await ctx.close();
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      pages: { type: 'string' },
      out: { type: 'string', default: 'benchmark-runs' },
      run: { type: 'string', default: new Date().toISOString().slice(0, 10) },
      viewports: { type: 'string', default: 'desktop,phone' },
      gap: { type: 'string', default: '10' },
      max: { type: 'string', default: '200' },
      wayback: { type: 'boolean', default: false },
      headless: { type: 'boolean', default: false },
    },
  });
  if (!values.pages) throw new Error('usage: tsx benchmark/run.ts --pages <pages.csv> [--out dir] [--run label] [--viewports desktop,phone] [--gap seconds] [--wayback] [--headless]');
  // A url that is a plain path is read from the pages file's folder.
  const rows = readPages(await readFile(values.pages, 'utf8')).map((r) =>
    /^[a-z]+:/i.test(r.url) ? r : { ...r, url: pathToFileURL(resolve(dirname(values.pages!), r.url)).href });
  const viewports = values.viewports!.split(',') as (keyof typeof VIEWPORTS)[];
  for (const v of viewports) if (!(v in VIEWPORTS)) throw new Error(`unknown viewport "${v}"`);
  const root = join(values.out!, values.run!);
  await mkdir(root, { recursive: true });

  // Full Chromium in a visible window by default. Text and thin lines are drawn differently headless
  // (in software) and in a window (on the GPU), which can move a focus rating across a threshold, so
  // every run of one benchmark uses the same mode; run.json records which.
  const browser = await chromium.launch({ channel: 'chromium', headless: values.headless });
  // The browser's own user agent with ours added, so sites see a normal Chrome that says who runs it.
  const probe = await browser.newPage();
  const ua = `${await probe.evaluate(() => navigator.userAgent)} ${AGENT}`;
  await probe.close();
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  await writeFile(join(root, 'run.json'), JSON.stringify({
    started: new Date().toISOString(), debarrier: pkg.version, chromium: browser.version(), channel: 'chromium', headless: values.headless, platform: process.platform, agent: ua,
    pages: values.pages, viewports, gapSeconds: Number(values.gap), maxStops: Number(values.max), node: process.version,
  }, null, 2));
  const results = join(root, 'results.csv');
  await writeFile(results, COLUMNS.join(',') + '\n');

  try {
    for (const [n, row] of rows.entries()) {
      for (const v of viewports) {
        const dir = join(root, slug(row.sample), slug(row.site), `${slug(row.kind)}-${v}`);
        const r = await runOne(browser, row, v, dir, { gapMs: Number(values.gap) * 1000, maxStops: Number(values.max), ua });
        r.dir = relative(root, dir); // so the run folder can be moved
        await appendFile(results, COLUMNS.map((c) => csvCell(r[c])).join(',') + '\n');
        console.log(`${n + 1}/${rows.length} ${v.padEnd(7)} ${r.status.padEnd(7)} ${r.errors === '' ? '' : `${Number(r.errors) + Number(r.warnings)} findings, axe also caught ${Number(r.caught) + Number(r.caught_nearby)}, missed ${r.missed}`} ${row.url}${r.note ? ` (${r.note})` : ''}`);
      }
      if (values.wayback && /^https?:/.test(row.url)) {
        const w = await fetch(`https://web.archive.org/save/${row.url}`, { headers: { 'user-agent': AGENT }, signal: AbortSignal.timeout(90000) }).catch(() => null);
        await appendFile(join(root, 'wayback.csv'), `${csvCell(row.url)},${w?.status ?? 'failed'},${new Date().toISOString()}\n`);
      }
    }
  } finally {
    await browser.close();
  }
  console.log(`Results: ${results}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().then(() => process.exit(0)).catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(2);
  });
}
