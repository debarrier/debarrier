import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { normalUrl, parseDspace, parseUswds, parseVufind, stateWebsite } from '../benchmark/sources.ts';
import { carriesQuery, firstRecord, tryOne } from '../benchmark/sample.ts';
import { csvCell } from '../benchmark/csv.ts';

test('sources: VuFind installations, US rows only, one entry per site', () => {
  const html = `<h2 id="live_sites">Live Sites:</h2><table><thead><tr><th>Institution/Consortium Name</th><th>Institution Type</th><th>Country</th></tr></thead>
    <tr><td><a href="https://catalog.example.edu/vufind">Example University</a></td><td>Academic</td><td>US</td></tr>
    <tr><td><a href="https://katalog.example.de/">Beispiel</a></td><td>Academic</td><td>Germany</td></tr>
    <tr><td><a href="https://catalog.example.edu/vufind/">Example University again</a></td><td>Academic</td><td>US</td></tr></table>`;
  const list = parseVufind(html, '2026-12-22');
  assert.deepEqual(list.map((s) => [s.name, s.url, s.detail]), [['Example University', 'https://catalog.example.edu/vufind/', 'Academic']]);
});

test('sources: DSpace registry, public US sites, broken addresses left out', () => {
  const entry = (country: string, url: string, access: string) => `<div class="gv-diy-view"><div class="orgname gv-field-5-1">Org</div><div class="country gv-field-5-46">${country}</div>
    <div class="sitename gv-field-5-24"><a href="#">Repo</a></div><div class="siteurl gv-field-5-68">${url}</div>
    <div class="dspaceversion gv-field-5-12">8.x</div><div class="dspaceuserinterface gv-field-5-11">DSpace Angular UI (7 or above)</div><div class="access gv-field-5-20">${access}</div></div>`;
  const list = parseDspace([entry('United States', 'https://repo.example.edu', 'Public') + entry('United States', 'https://"https//bad', 'Public')
    + entry('United States', 'https://staff.example.edu', 'Non-Public / Staff') + entry('Canada', 'https://repo.example.ca', 'Public')], '2026-12-22');
  assert.deepEqual(list.map((s) => [s.name, s.url, s.detail]), [['Org: Repo', 'https://repo.example.edu/', '8.x, DSpace Angular UI (7 or above)']]);
});

test('sources: USWDS sites need the scanner\'s signals and real visits', () => {
  const head = 'url,live,filter,agency,bureau,visits,uswds_count,uswds_semantic_version';
  const row = (url: string, visits: number, count: number, version: string) => [url, 'true', 'false', 'Agency', 'Bureau', visits, count, version].map(csvCell).join(',');
  const csv = [head, row('https://a.gov/', 50000, 120, 'v3.8.0'), row('https://b.gov/', 500, 120, 'v3.8.0'), row('https://c.gov/', 50000, 20, 'v3.8.0'), row('https://d.gov/', 50000, 120, '')].join('\n');
  assert.deepEqual(parseUswds(csv, '2026-12-22').map((s) => s.url), ['https://a.gov/']);
});

test('sources: a state\'s website from its USA.gov page', () => {
  assert.equal(stateWebsite('<h2 class="usa-prose">State government website</h2>\n<span><a href="https://www.alabama.gov/">Alabama</a></span>'), 'https://www.alabama.gov/');
  assert.equal(stateWebsite('<h2>Governor</h2><a href="https://governor.example.gov/">x</a>'), null);
  assert.equal(normalUrl('example.org/catalog'), 'https://example.org/catalog/');
  assert.throws(() => normalUrl('https://"https//bad'));
});

test('sample: record links and search addresses', () => {
  const origin = 'https://catalog.example.edu';
  const links = ['https://other.example.org/Record/1', `${origin}/Search/Results?lookfor=water`, `${origin}/Record/abc/Export`, `${origin}/Record/abc#holdings`];
  assert.equal(firstRecord('vufind', links, origin), `${origin}/Record/abc`);
  assert.equal(firstRecord('ckan', [`${origin}/dataset/new`, `${origin}/dataset/?q=water`, `${origin}/dataset/water-quality`], origin), `${origin}/dataset/water-quality`);
  assert.equal(firstRecord('dspace', [`${origin}/items/0b7e2a4c-1d2e-4f3a-9b8c-7d6e5f4a3b2c`], origin), `${origin}/items/0b7e2a4c-1d2e-4f3a-9b8c-7d6e5f4a3b2c`);
  assert.equal(firstRecord('state', links, origin), null);
  assert.equal(carriesQuery(`${origin}/search?q=Water+rights`, 'water rights'), true);
  assert.equal(carriesQuery(`${origin}/search#gsc.q=water`, 'water'), true);
  assert.equal(carriesQuery(`${origin}/results`, 'water'), false);
});

test('sample: a site is taken through its own search box, and the first record in the results is kept', async () => {
  const browser = await chromium.launch({ channel: 'chromium', headless: true });
  try {
    const home = pathToFileURL(resolve('test/fixtures/sample/home.html')).href;
    const source = { platform: 'vufind', name: 'Fixture', url: home, detail: '', source: '', read_on: '' };
    const r = await tryOne(browser, 'test', source, 'vufind', 'water', 0);
    assert.equal(r.outcome, 'taken', r.reason);
    assert.match(r.signs, /VuFind 10\.1\.1/);
    assert.match(r.search, /results\.html\?lookfor=water&type=AllFields$/);
    assert.match(r.record, /\/Record\/abc123$/); // in the results, not the menu, and not the export link
    const wrong = await tryOne(browser, 'test', { ...source, platform: 'ckan' }, 'ckan', 'water', 0);
    assert.equal(wrong.outcome, 'skipped');
    assert.match(wrong.reason, /signs of ckan/);
    // No search box: the record comes from the home page's links, and the draw says so.
    const repo = pathToFileURL(resolve('test/fixtures/sample/repository.html')).href;
    const fromHome = await tryOne(browser, 'test', { ...source, platform: 'dspace', url: repo }, 'dspace', 'water', 0);
    assert.equal(fromHome.outcome, 'taken');
    assert.equal(fromHome.search, '');
    assert.match(fromHome.record, /\/items\/0b7e2a4c-1d2e-4f3a-9b8c-7d6e5f4a3b2c$/);
    assert.match(fromHome.reason, /no search box found; record taken from the home page/);
  } finally {
    await browser.close();
  }
});
