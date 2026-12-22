// Turns the public lists the benchmark draws from into one CSV shape, so sample.ts can draw from any
// of them the same way:
//
//   npx tsx benchmark/sources.ts vufind <installations.html>        --out benchmark-sources
//   npx tsx benchmark/sources.ts dspace <registry-page.html> [...]  --out benchmark-sources
//   npx tsx benchmark/sources.ts uswds  <site-scanning.csv>         --out benchmark-sources
//   npx tsx benchmark/sources.ts state                              --out benchmark-sources
//   npx tsx benchmark/sources.ts ckan                               --out benchmark-sources
//
// VuFind's wiki and the DSpace registry answer only a browser, so their pages are saved from one and
// passed in; keep the saved files with the dataset. `state` reads USA.gov itself, one page every 10
// seconds as its robots.txt asks. `ckan` checks a fixed list of portals for CKAN's generator tag.
// Each writes <out>/<source>.csv: platform,name,url,detail,source,read_on.

import { parseArgs } from 'node:util';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { csvCell, parseCsv } from './csv.ts';
import { AGENT, politeWait, robotsCheck } from './polite.ts';

export interface Source {
  platform: string;
  name: string;
  url: string;
  /** What the list says about the site: institution type, version, visits. */
  detail: string;
  source: string;
  read_on: string;
}
const COLUMNS: (keyof Source)[] = ['platform', 'name', 'url', 'detail', 'source', 'read_on'];

const text = (html: string) =>
  html.replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ').trim();

/** The same address written the same way, so one site is not listed twice. */
export function normalUrl(raw: string): string {
  const s = raw.trim();
  const u = new URL(/^[a-z]+:\/\//i.test(s) ? s : `https://${s}`);
  if (!/^https?:$/.test(u.protocol) || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(u.hostname)) throw new Error(`not a web address: ${raw}`);
  u.hash = '';
  if (!u.pathname.endsWith('/') && !/\.[a-z0-9]+$/i.test(u.pathname)) u.pathname += '/';
  return u.href;
}

function dedupe(list: Source[]): Source[] {
  const seen = new Set<string>();
  return list.filter((s) => {
    const key = s.url.replace(/^https?:\/\/(www\.)?/, '').toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const today = () => new Date().toISOString().slice(0, 10);

/** VuFind's installations page: the US rows of its "Live Sites" table. */
export function parseVufind(html: string, readOn = today()): Source[] {
  const start = html.indexOf('<table', html.indexOf('id="live_sites"'));
  const table = html.slice(start, html.indexOf('</table>', start));
  const heads = [...table.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((m) => text(m[1]));
  const col = (name: string) => heads.findIndex((h) => h.startsWith(name));
  const [nameCol, typeCol, countryCol] = [col('Institution'), col('Institution Type'), col('Country')];
  if (nameCol < 0 || countryCol < 0) throw new Error('VuFind installations: the Live Sites table has changed');
  const out: Source[] = [];
  for (const tr of table.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    const cells = [...tr[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1]);
    if (cells.length <= countryCol || text(cells[countryCol]) !== 'US') continue;
    const href = cells[nameCol].match(/href="([^"]+)"/)?.[1];
    if (!href) continue;
    let url: string;
    try { url = normalUrl(href.replace(/&amp;/g, '&')); } catch { continue; }
    out.push({ platform: 'vufind', name: text(cells[nameCol]), url, detail: text(cells[typeCol] ?? ''), source: 'https://vufind.org/wiki/community:installations', read_on: readOn });
  }
  return dedupe(out);
}

/** DSpace registry pages (searched for "United States"): public US sites, with the version they report. */
export function parseDspace(pages: string[], readOn = today()): Source[] {
  const out: Source[] = [];
  for (const html of pages) {
    for (const block of html.split('class="gv-diy-view"').slice(1)) {
      const field = (name: string) =>
        [...block.matchAll(new RegExp(`<div class="${name} gv-field[^"]*">([\\s\\S]*?)</div>`, 'g'))].map((m) => text(m[1]));
      const [org] = field('orgname');
      const [country] = field('country');
      if (country !== 'United States') continue;
      const [names, urls, versions, uis, access] = ['sitename', 'siteurl', 'dspaceversion', 'dspaceuserinterface', 'access'].map(field);
      urls.forEach((url, i) => {
        if (!url || access[i] === 'Non-Public / Staff') return;
        let href: string;
        try { href = normalUrl(url); } catch { return; }
        out.push({ platform: 'dspace', name: names[i] && names[i] !== org ? `${org}: ${names[i]}` : org ?? '', url: href, detail: [versions[i], uis[i]].filter(Boolean).join(', '), source: 'https://dspace.org/registry/', read_on: readOn });
      });
    }
  }
  return dedupe(out);
}

/**
 * GSA Site Scanning's live, filtered snapshot: federal sites that use USWDS, by the scanner's own
 * signals (a USWDS score of 50 or more and a version it could read), and that had at least 10,000
 * visits in the analytics.usa.gov data it joins, so the sample is of sites people actually use.
 */
export function parseUswds(csv: string, readOn = today(), minVisits = 10000): Source[] {
  const out: Source[] = [];
  for (const r of parseCsv(csv)) {
    if (r.live !== 'true' || r.filter === 'true') continue;
    if (Number(r.uswds_count) < 50 || !/^v\d/.test(r.uswds_semantic_version ?? '')) continue;
    if (!(Number(r.visits) >= minVisits) || !r.url) continue;
    let url: string;
    try { url = normalUrl(r.url); } catch { continue; }
    out.push({ platform: 'uswds', name: [r.agency, r.bureau].filter((v, i, a) => v && a.indexOf(v) === i).join(': '), url, detail: `USWDS ${r.uswds_semantic_version}, ${r.visits} visits`, source: 'https://api.gsa.gov/technology/site-scanning/data/site-scanning-live-filtered-latest.csv', read_on: readOn });
  }
  return dedupe(out);
}

export const STATES = ['Alabama', 'Alaska', 'Arizona', 'Arkansas', 'California', 'Colorado', 'Connecticut', 'Delaware', 'Florida', 'Georgia', 'Hawaii', 'Idaho', 'Illinois', 'Indiana', 'Iowa', 'Kansas', 'Kentucky', 'Louisiana', 'Maine', 'Maryland', 'Massachusetts', 'Michigan', 'Minnesota', 'Mississippi', 'Missouri', 'Montana', 'Nebraska', 'Nevada', 'New Hampshire', 'New Jersey', 'New Mexico', 'New York', 'North Carolina', 'North Dakota', 'Ohio', 'Oklahoma', 'Oregon', 'Pennsylvania', 'Rhode Island', 'South Carolina', 'South Dakota', 'Tennessee', 'Texas', 'Utah', 'Vermont', 'Virginia', 'Washington', 'West Virginia', 'Wisconsin', 'Wyoming'];

/** A state's page on USA.gov: the link under "State government website". */
export function stateWebsite(html: string): string | null {
  const at = html.search(/<h2[^>]*>\s*State government website\s*<\/h2>/i);
  if (at < 0) return null;
  const href = html.slice(at, at + 3000).match(/<a[^>]*href="(https?:\/\/[^"]+)"/)?.[1];
  return href ? normalUrl(href.replace(/&amp;/g, '&')) : null;
}

// The US CKAN portals of public bodies, each confirmed to run CKAN on 2026-12-21.
// catalog.data.gov is not here: it no longer runs CKAN.
const CKAN = [
  ['California Open Data', 'https://data.ca.gov/'],
  ['Virginia Open Data Portal', 'https://data.virginia.gov/'],
  ['Analyze Boston', 'https://data.boston.gov/'],
  ['City of Houston Open Data', 'https://data.houstontx.gov/'],
  ['San José Open Data', 'https://data.sanjoseca.gov/'],
  ['Western Pennsylvania Regional Data Center', 'https://data.wprdc.org/'],
  ['GSA Enterprise Data Inventory', 'https://inventory.data.gov/'],
];

async function get(url: string): Promise<{ status: number; body: string }> {
  const robots = await robotsCheck(url);
  if (!robots.ok) throw new Error(`${url}: ${robots.note}`);
  await politeWait(url, 10000);
  const r = await fetch(url, { headers: { 'user-agent': AGENT }, signal: AbortSignal.timeout(30000) });
  return { status: r.status, body: await r.text() };
}

async function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { out: { type: 'string', default: 'benchmark-sources' } } });
  const [kind, ...files] = positionals;
  let list: Source[];
  if (kind === 'vufind') list = parseVufind(await readFile(files[0], 'utf8'));
  else if (kind === 'dspace') list = parseDspace(await Promise.all(files.map((f) => readFile(f, 'utf8'))));
  else if (kind === 'uswds') list = parseUswds(await readFile(files[0], 'utf8'));
  else if (kind === 'state') {
    list = [];
    for (const state of STATES) {
      const page = `https://www.usa.gov/states/${state.toLowerCase().replace(/ /g, '-')}`;
      const { status, body } = await get(page);
      const url = status === 200 ? stateWebsite(body) : null;
      if (!url) console.log(`${state}: no website found on ${page} (HTTP ${status})`);
      else list.push({ platform: 'state', name: state, url, detail: '', source: page, read_on: today() });
    }
  } else if (kind === 'ckan') {
    list = [];
    for (const [name, url] of CKAN) {
      // The API is often closed to crawlers by robots.txt, so the home page's generator tag is read.
      const { status, body } = await get(url).catch((e) => ({ status: 0, body: String(e) }));
      const version = body.match(/<meta[^>]*name="generator"[^>]*content="ckan ([^"]+)"/i)?.[1];
      if (!version) console.log(`${name}: no CKAN generator tag on ${url} (${status ? `HTTP ${status}` : body.slice(0, 120)})`);
      else list.push({ platform: 'ckan', name, url, detail: `CKAN ${version}`, source: 'https://ckan.org/showcase and each portal\'s home page', read_on: today() });
    }
  } else throw new Error('usage: tsx benchmark/sources.ts <vufind|dspace|uswds|state|ckan> [saved files] [--out dir]');
  await mkdir(values.out!, { recursive: true });
  const file = join(values.out!, `${kind}.csv`);
  await writeFile(file, [COLUMNS.join(','), ...list.map((s) => COLUMNS.map((c) => csvCell(s[c])).join(','))].join('\n') + '\n');
  console.log(`${list.length} sites in ${file}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().then(() => process.exit(0)).catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(2);
  });
}
