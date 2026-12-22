// Draws the benchmark's sites from the source lists that sources.ts writes, with a seed, and finds
// each site's pages: its home page, the results of a search made with its own search box, and the
// first record in those results.
//
//   npx tsx benchmark/sample.ts --sources benchmark-sources --seed 2027 --out benchmark-samples/2027
//
// For each platform the list is shuffled with the seed and read in that order. A site is taken when
// robots.txt lets us in, its home page answers an ordinary browser, and it still runs the platform
// the list says; otherwise it is skipped with the reason, and the next one is tried, until the
// platform has its number of sites. The same seed and the same lists give the same order, so the
// draw can be repeated; draw.csv records what each site answered on the day.
//
// A site named in <sources>/exclude.txt (one host name per line) is skipped: that is how an opt-out
// is kept. Writes <out>/pages.csv (the runner's input), <out>/draw.csv (every site tried, in order, and why it
// was taken or skipped) and <out>/draw.json (seed, query, counts, and a hash of each source list).

import { parseArgs } from 'node:util';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium, type Browser, type Page } from 'playwright';
import { shuffle } from './cards.ts';
import { csvCell, parseCsv } from './csv.ts';
import { AGENT, BLOCK_TITLES, politeWait, robotsCheck, sleep, useAgent } from './polite.ts';
import type { Source } from './sources.ts';

/** How many sites each platform gets, and which sample it belongs to (see the benchmark plan). */
export const TAKE: Record<string, { sample: string; take: number; record: boolean }> = {
  vufind: { sample: 'B', take: 20, record: true },
  ckan: { sample: 'B', take: 7, record: true },
  dspace: { sample: 'B', take: 12, record: true },
  ojs: { sample: 'B', take: 12, record: true },
  uswds: { sample: 'B', take: 8, record: false },
  state: { sample: 'C', take: 50, record: false },
};

/** What a link to one record looks like on each platform. */
export const RECORD: Record<string, RegExp> = {
  vufind: /\/Record\/[^/?#]+\/?$/,
  ckan: /\/dataset\/(?!new\/?$)[^/?#]+\/?$/,
  dspace: /\/items\/[0-9a-f-]{36}\/?$|\/entities\/[a-z]+\/[0-9a-f-]{36}\/?$|\/handle\/\d+(\.\d+)?\/\d+\/?$/i,
  ojs: /\/article\/view\/\d+\/?$/,
};

/** The first link that leads to a record of this platform on the same site, if any. */
export function firstRecord(platform: string, links: string[], origin: string): string | null {
  const pattern = RECORD[platform];
  if (!pattern) return null;
  for (const href of links) {
    let u: URL;
    try { u = new URL(href); } catch { continue; }
    if (u.origin !== origin) continue;
    u.hash = '';
    if (pattern.test(u.pathname)) return u.href;
  }
  return null;
}

/** Whether a search results address carries the query, so it can be loaded again on its own. */
export function carriesQuery(url: string, query: string): boolean {
  let decoded = url;
  try { decoded = decodeURIComponent(url.replace(/\+/g, ' ')); } catch { /* keep as is */ }
  return decoded.toLowerCase().includes(query.toLowerCase());
}

// Platform signs read in the page. Plain JavaScript strings: functions passed through tsx break in
// the page (see benchmark/README.md).
const SIGNS = `(() => {
  const gen = [...document.querySelectorAll('meta[name="generator" i]')].map((m) => m.content).join(' ');
  return {
    generator: gen,
    vufind: /vufind/i.test(gen) || !!document.querySelector('input[name="lookfor"]'),
    dspace: /dspace/i.test(gen) || !!document.querySelector('ds-app, ds-root'),
    ckan: /ckan/i.test(gen),
    ojs: /open journal systems/i.test(gen),
    uswds: document.querySelectorAll('[class^="usa-"], [class*=" usa-"]').length >= 10,
  };
})()`;

// Links in the page, those in the main content first, as absolute addresses.
const LINKS = `(() => {
  const main = document.querySelector('main, [role="main"], #content, #main, .main');
  const inMain = main ? [...main.querySelectorAll('a[href]')] : [];
  const rest = [...document.querySelectorAll('a[href]')].filter((a) => !inMain.includes(a));
  return [...inMain, ...rest].map((a) => a.href);
})()`;

const SEARCH_BOX = [
  'input[type="search"]', '[role="search"] input[type="text"]', '[role="search"] input:not([type])', 'form[role="search"] input[type="text"]',
  'input[name="lookfor"]', 'input[name="q"]', 'input[name="query"]', 'input[name="search"]', 'input[name="s"]', 'input[name="keys"]',
  'input[name="k"]', 'input[name="keyword"]', 'input[name="keywords"]', 'input[name="searchTerm"]', 'input[name="search_api_fulltext"]',
  'input[aria-label*="search" i]', 'input[placeholder*="search" i]', 'input[title*="search" i]',
].join(', ');

interface Drawn {
  platform: string; position: number; name: string; listed_url: string;
  outcome: 'taken' | 'skipped'; reason: string; signs: string;
  home: string; search: string; record: string; checked_at: string;
}
const DRAW_COLUMNS: (keyof Drawn)[] = ['platform', 'position', 'name', 'listed_url', 'outcome', 'reason', 'signs', 'home', 'search', 'record', 'checked_at'];

async function visit(page: Page, url: string, gapMs: number) {
  await politeWait(url, gapMs);
  const r = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
  return r?.status() ?? 0;
}

async function visibleSearchBox(page: Page) {
  const boxes = page.locator(SEARCH_BOX);
  for (let i = 0; i < Math.min(await boxes.count(), 20); i++) {
    const box = boxes.nth(i);
    if (await box.isVisible().catch(() => false) && await box.isEditable().catch(() => false)) return box;
  }
  return null;
}

/** Searches with the site's own search box, as a visitor would; opens a search toggle if the box is hidden. */
async function search(page: Page, query: string, gapMs: number): Promise<{ url: string; note: string }> {
  let box = await visibleSearchBox(page);
  if (!box) {
    const toggle = page.getByRole('button', { name: /search/i }).or(page.getByRole('link', { name: /^\s*search\s*$/i })).first();
    if (await toggle.isVisible().catch(() => false)) {
      await toggle.click({ timeout: 5000 }).catch(() => {});
      await sleep(1000);
      box = await visibleSearchBox(page);
    }
  }
  if (!box) return { url: '', note: 'no search box found' };
  const before = page.url();
  // A search that loads a new page is checked against robots.txt before the request goes out.
  let refused = '';
  await page.route('**/*', async (route) => {
    const req = route.request();
    if (req.isNavigationRequest() && req.frame() === page.mainFrame()) {
      const robots = await robotsCheck(req.url());
      if (!robots.ok) { refused = robots.note; return route.abort(); }
    }
    return route.continue();
  });
  // The answer to the search's own page load, to tell results from a bot check or an error.
  let answered = 0;
  const onResponse = (r: import('playwright').Response) => {
    if (r.request().isNavigationRequest() && r.frame() === page.mainFrame()) answered = r.status();
  };
  page.on('response', onResponse);
  try {
    await box.fill(query);
    await politeWait(before, gapMs);
    await box.press('Enter');
    await page.waitForURL((u) => u.href !== before, { timeout: 15000 }).catch(() => {});
    await page.waitForLoadState('domcontentloaded', { timeout: 30000 }).catch(() => {});
    await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
  } finally {
    page.off('response', onResponse);
    await page.unroute('**/*');
  }
  if (refused) return { url: '', note: `search: ${refused}` };
  const url = page.url();
  if (url === before) return { url: '', note: 'the search did not open a page of its own' };
  const title = await page.title().catch(() => '');
  if (answered >= 400 || BLOCK_TITLES.test(title)) return { url: '', note: `search: answered HTTP ${answered}${title ? ` "${title.slice(0, 60)}"` : ''}` };
  if (!carriesQuery(url, query)) return { url: '', note: 'the search results address does not carry the query' };
  const robots = await robotsCheck(url);
  if (!robots.ok) return { url: '', note: `search: ${robots.note}` };
  return { url, note: '' };
}

export async function tryOne(browser: Browser, ua: string, s: Source, platform: string, query: string, gapMs: number): Promise<Omit<Drawn, 'platform' | 'position' | 'name' | 'listed_url' | 'checked_at'>> {
  const skip = (reason: string, extra: Partial<Drawn> = {}) => ({ outcome: 'skipped' as const, reason, signs: '', home: '', search: '', record: '', ...extra });
  const robots = await robotsCheck(s.url);
  if (!robots.ok) return skip(robots.note);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, userAgent: ua });
  const page = await ctx.newPage();
  try {
    let status: number;
    try { status = await visit(page, s.url, gapMs); } catch (e) { return skip(`home page did not load: ${String(e).split('\n')[0].slice(0, 120)}`); }
    const title = await page.title().catch(() => '');
    if (status >= 400 || BLOCK_TITLES.test(title)) return skip(`home page answered HTTP ${status}${title ? ` "${title.slice(0, 60)}"` : ''}`);
    const home = page.url();
    const robotsHome = await robotsCheck(home);
    if (!robotsHome.ok) return skip(`after a redirect: ${robotsHome.note}`);
    const signs = (await page.evaluate(SIGNS)) as Record<string, string | boolean>;
    const signText = String(signs.generator || '').slice(0, 80);
    if (platform !== 'state' && !signs[platform]) return skip(`does not show signs of ${platform} any more`, { signs: signText, home });

    // Links on the home page, for a record when the search gives none (DSpace's own robots.txt, for
    // one, keeps crawlers out of its search, and its home page lists recent submissions).
    const homeLinks = (await page.evaluate(LINKS)) as string[];

    const found = await search(page, query, gapMs);
    const notes = found.note ? [found.note] : [];
    let record = '';
    if (TAKE[platform]?.record) {
      if (found.url) {
        // Results may be drawn after the page loads; wait up to 15 seconds for a record link.
        for (let i = 0; i < 15 && !record; i++) {
          record = firstRecord(platform, (await page.evaluate(LINKS)) as string[], new URL(found.url).origin) ?? '';
          if (!record) await sleep(1000);
        }
        if (!record) notes.push('no record link in the search results');
      }
      if (!record) {
        record = firstRecord(platform, homeLinks, new URL(home).origin) ?? '';
        notes.push(record ? 'record taken from the home page' : 'no record link on the home page either');
      }
      if (record) {
        const r = await robotsCheck(record);
        if (!r.ok) { notes.push(`record: ${r.note}`); record = ''; }
      }
    }
    return { outcome: 'taken', reason: notes.join('; '), signs: signText, home, search: found.url, record };
  } finally {
    await ctx.close();
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      sources: { type: 'string', default: 'benchmark-sources' },
      seed: { type: 'string' },
      out: { type: 'string' },
      query: { type: 'string', default: 'water' },
      only: { type: 'string' },
      gap: { type: 'string', default: '10' },
      headless: { type: 'boolean', default: false },
    },
  });
  if (!values.seed || !values.out) throw new Error('usage: tsx benchmark/sample.ts --seed <n> --out <dir> [--sources dir] [--query water] [--only vufind,ckan] [--gap seconds] [--headless]');
  const seed = Number(values.seed);
  const gapMs = Number(values.gap) * 1000;
  const platforms = values.only ? values.only.split(',') : Object.keys(TAKE);

  const lists: Record<string, Source[]> = {};
  const hashes: Record<string, string> = {};
  for (const p of platforms) {
    if (!TAKE[p]) throw new Error(`unknown platform "${p}"`);
    const file = join(values.sources!, `${p}.csv`);
    const text = await readFile(file, 'utf8').catch(() => null);
    if (text === null) { console.log(`${p}: no source list at ${file}, left out`); continue; }
    hashes[`${p}.csv`] = createHash('sha256').update(text).digest('hex');
    lists[p] = parseCsv(text) as unknown as Source[];
  }
  // Sites that asked to be left out, one host name per line. They keep their place in the shuffled
  // order, so leaving one out does not change which other sites are drawn.
  const excluded = new Set((await readFile(join(values.sources!, 'exclude.txt'), 'utf8').catch(() => ''))
    .split(/\r?\n/).map((l) => l.replace(/#.*/, '').trim().toLowerCase().replace(/^www\./, '')).filter(Boolean));

  const browser = await chromium.launch({ channel: 'chromium', headless: values.headless });
  const probe = await browser.newPage();
  const ua = `${await probe.evaluate('navigator.userAgent')} ${AGENT}`;
  await probe.close();
  useAgent(ua);

  const drawn: Drawn[] = [];
  // Platforms are drawn side by side (they are different sites); within one platform, strictly in order.
  await Promise.all(Object.entries(lists).map(async ([p, list]) => {
    const order = shuffle(list, seed);
    let taken = 0;
    for (const [i, s] of order.entries()) {
      if (taken >= TAKE[p].take) break;
      const host = new URL(s.url).hostname.toLowerCase().replace(/^www\./, '');
      const r = excluded.has(host)
        ? { outcome: 'skipped' as const, reason: 'the site asked to be left out', signs: '', home: '', search: '', record: '' }
        : await tryOne(browser, ua, s, p, values.query!, gapMs).catch((e) => ({ outcome: 'skipped' as const, reason: `error: ${String(e).split('\n')[0].slice(0, 120)}`, signs: '', home: '', search: '', record: '' }));
      if (r.outcome === 'taken') taken++;
      drawn.push({ platform: p, position: i + 1, name: s.name, listed_url: s.url, checked_at: new Date().toISOString(), ...r });
      console.log(`${p} ${String(i + 1).padStart(3)} ${r.outcome.padEnd(7)} ${s.url}${r.reason ? ` (${r.reason})` : ''}`);
    }
    if (taken < TAKE[p].take) console.log(`${p}: only ${taken} of ${TAKE[p].take} sites could be taken`);
  }));
  await browser.close();

  drawn.sort((a, b) => a.platform.localeCompare(b.platform) || a.position - b.position);
  // A comma would break the runner's simple pages file, so it is written percent-encoded.
  const cell = (u: string) => u.replace(/,/g, '%2C');
  const pages = ['sample,platform,site,url,kind'];
  for (const d of drawn.filter((d) => d.outcome === 'taken')) {
    const site = new URL(d.home).hostname;
    for (const [kind, url] of [['home', d.home], ['search', d.search], ['record', d.record]] as const) {
      if (url) pages.push([TAKE[d.platform].sample, d.platform, site, cell(url), kind].join(','));
    }
  }
  await mkdir(values.out!, { recursive: true });
  await writeFile(join(values.out!, 'pages.csv'), pages.join('\n') + '\n');
  await writeFile(join(values.out!, 'draw.csv'), [DRAW_COLUMNS.join(','), ...drawn.map((d) => DRAW_COLUMNS.map((c) => csvCell(d[c])).join(','))].join('\n') + '\n');
  const counts = Object.fromEntries(Object.keys(lists).map((p) => [p, {
    listed: lists[p].length, wanted: TAKE[p].take, tried: drawn.filter((d) => d.platform === p).length,
    taken: drawn.filter((d) => d.platform === p && d.outcome === 'taken').length,
  }]));
  await writeFile(join(values.out!, 'draw.json'), JSON.stringify({ drawn: new Date().toISOString(), seed, query: values.query, agent: ua, gapSeconds: Number(values.gap), sources: hashes, counts }, null, 2));
  console.log(`${pages.length - 1} pages in ${join(values.out!, 'pages.csv')}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().then(() => process.exit(0)).catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(2);
  });
}
