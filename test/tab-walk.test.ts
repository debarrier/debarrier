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

async function walk(file: string, outDir?: string): Promise<WalkResult> {
  const page = await context.newPage();
  try {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(pathToFileURL(resolve(file)).href);
    return await tabWalk(page, { maxStops: 50, outDir: outDir ?? (await mkdtemp(join(tmpdir(), 'debarrier-'))) });
  } finally {
    await page.close();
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

test('clean page with a frame and an image map: no issues, focus wraps back to the start', async () => {
  const r = await walk('test/fixtures/clean.html');
  assert.deepEqual(summary(r), []);
  assert.equal(r.endedBy, 'wrapped');
  assert.deepEqual(
    r.stops.map((s) => s.name),
    ['Skip to main content', 'Services', 'Contact', 'Help', 'Show fees', 'frequently asked questions about parking tickets', 'Citation number', 'Continue to payment', 'Payment help', 'North zone'],
  );
});

test('HTML report: lists every issue with its screenshot, and passes tab-walk itself', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'debarrier-'));
  const r = await walk('examples/demo-site/index.html', dir);
  const html = await toHtml(r, readFrom(dir), { version: 'test' });
  assert.equal(html.match(/<li class="issue"/g)?.length, r.issues.length);
  assert.equal(html.match(/<img src="data:image\/png;base64,/g)?.length, r.issues.filter((i) => i.screenshot).length);
  assert.ok(!html.includes('<script'));
  const file = join(dir, 'report.html');
  await writeFile(file, html);
  const self = await walk(file);
  assert.deepEqual(summary(self), []);
});
