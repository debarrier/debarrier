import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, type Browser, type BrowserContext } from 'playwright';
import { tabWalk, type WalkResult } from '../dist/tab-walk/walk.js';
import { readFrom, toHtml } from '../dist/tab-walk/report-html.js';

let browser: Browser;
let context: BrowserContext;

before(async () => {
  // DEBARRIER_CDP runs the tests in an already open Chrome, e.g. http://127.0.0.1:9222
  const cdp = process.env.DEBARRIER_CDP;
  browser = cdp ? await chromium.connectOverCDP(cdp) : await chromium.launch();
  context = cdp ? browser.contexts()[0] : await browser.newContext();
});

after(async () => {
  await browser.close();
});

async function walk(file: string, outDir?: string, size = { width: 1280, height: 900 }, scale = 1): Promise<WalkResult> {
  const ctx = scale === 1 ? context : await browser.newContext({ deviceScaleFactor: scale });
  const page = await ctx.newPage();
  try {
    await page.setViewportSize(size);
    await page.goto(pathToFileURL(resolve(file)).href);
    return await tabWalk(page, { maxStops: 50, outDir: outDir ?? (await mkdtemp(join(tmpdir(), 'debarrier-'))) });
  } finally {
    await page.close();
    if (ctx !== context) await ctx.close();
  }
}

const summary = (r: WalkResult) =>
  r.issues.map((i) => `${i.level} ${i.kind} ${i.message.match(/"([^"]*)"/)?.[1] ?? ''}`.trim()).sort();

test('demo site: finds every planted barrier and nothing else', async () => {
  const r = await walk('examples/demo-site/index.html');
  assert.equal(r.endedBy, 'trap');
  assert.deepEqual(summary(r), [
    'error focus-not-visible Search',
    'error focus-not-visible Search the site',
    'error focus-obscured Parking rules and fines',
    'error focus-off-screen OK',
    'error focus-off-screen Skip to main content',
    'error keyboard-trap',
    'error no-name',
    'error not-reachable Show fees ▸',
    'warning focus-weak Contact',
    'warning focus-weak Payments',
    'warning focus-weak Services',
  ]);
});

test('demo site on a phone: the menu that slides off screen is reported too', async () => {
  const r = await walk('examples/demo-site/index.html', undefined, { width: 390, height: 844 });
  assert.deepEqual(summary(r), [
    'error focus-not-visible Search',
    'error focus-not-visible Search the site',
    'error focus-obscured Parking rules and fines',
    'error focus-off-screen Contact',
    'error focus-off-screen OK',
    'error focus-off-screen Payments',
    'error focus-off-screen Services',
    'error focus-off-screen Skip to main content',
    'error keyboard-trap',
    'error no-name',
    'error not-reachable Show fees ▸',
  ]);
});

test('tab lists: arrow keys that reach the other tabs pass, arrow keys that do nothing are reported', async () => {
  const r = await walk('test/fixtures/arrow-groups.html');
  assert.deepEqual(summary(r), ['error not-reachable Details']);
  assert.match(r.issues[0].message, /arrow keys do not move focus/);
});

test('clean page with a frame and an image map: no issues, focus wraps back to the start', async () => {
  const r = await walk('test/fixtures/clean.html');
  assert.deepEqual(summary(r), []);
  assert.equal(r.endedBy, 'wrapped');
  assert.deepEqual(
    r.stops.map((s) => s.name),
    ['Skip to main content', 'Services', 'Contact', 'Help', 'Show fees', 'frequently asked questions about parking tickets', 'Citation number', 'Continue to payment', 'Payment help', 'North zone'],
  );
});

test('trap that only holds Shift+Tab: forward walk is clean, the walk back finds it', async () => {
  const r = await walk('test/fixtures/backward-trap.html');
  assert.equal(r.endedBy, 'wrapped');
  assert.deepEqual(r.backward?.endedBy, 'trap');
  assert.deepEqual(summary(r), ['error keyboard-trap']);
  assert.match(r.issues[0].message, /Shift\+Tab/);
});

test('clean page: the walk back with Shift+Tab also comes back to the start', async () => {
  const r = await walk('test/fixtures/clean.html');
  assert.equal(r.backward?.endedBy, 'wrapped');
  assert.equal(r.backward?.stops, r.stops.length);
});

test('smooth scrolling: elements far down the page are not reported as off screen', async () => {
  const r = await walk('test/fixtures/smooth-scroll.html', undefined, { width: 390, height: 844 });
  assert.deepEqual(summary(r), []);
  assert.equal(r.stops.length, 3);
});

test('HTML report: lists every issue with its screenshot, and passes tab-walk itself', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'debarrier-'));
  const r = await walk('examples/demo-site/index.html', dir);
  const html = await toHtml(r, readFrom(dir), { version: 'test' });
  assert.equal(html.match(/<li class="issue"/g)?.length, r.issues.length);
  // focus findings show the element with and without focus
  assert.equal(html.match(/<img src="data:image\/png;base64,/g)?.length, r.issues.filter((i) => i.screenshot).length + r.issues.filter((i) => i.screenshotUnfocused).length);
  assert.ok(!html.includes('<script'));
  const file = join(dir, 'report.html');
  await writeFile(file, html);
  const self = await walk(file);
  assert.deepEqual(summary(self), []);
});

test('focus styles: an underline or side bar is weak, a web component skip link is on screen', async () => {
  const r = await walk('test/fixtures/focus-styles.html');
  assert.equal(r.stops[0]?.name, 'Skip to content');
  assert.deepEqual(summary(r), [
    'error focus-not-visible Contact the library',
    'warning focus-weak Catalogue',
    'warning focus-weak Opening hours and holidays',
  ]);
});

test('high-density screens: the same focus styles get the same rating at device pixel ratio 2', { skip: !!process.env.DEBARRIER_CDP }, async () => {
  const one = summary(await walk('test/fixtures/focus-styles.html'));
  const two = summary(await walk('test/fixtures/focus-styles.html', undefined, undefined, 2));
  assert.deepEqual(two, one);
  const demo = summary(await walk('examples/demo-site/index.html', undefined, undefined, 2));
  assert.ok(demo.includes('warning focus-weak Contact'), 'the faint glow on the demo navigation stays weak');
});
