import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, type Browser, type BrowserContext } from 'playwright';
import { parseJourney, JourneyError, type Journey } from '../dist/journey/format.js';
import { runJourney, type JourneyResult } from '../dist/journey/run.js';
import { journeyHtml } from '../dist/journey/report.js';
import { readFrom } from '../dist/tab-walk/report-html.js';
import { tabWalk } from '../dist/tab-walk/walk.js';

let browser: Browser;
let context: BrowserContext;

before(async () => {
  const cdp = process.env.DEBARRIER_CDP;
  browser = cdp ? await chromium.connectOverCDP(cdp) : await chromium.launch();
  context = cdp ? browser.contexts()[0] : await browser.newContext();
});

after(async () => {
  await browser.close();
});

async function play(file: string, outDir?: string): Promise<JourneyResult> {
  const journey = parseJourney(await readFile(file, 'utf8'));
  return playJourney(journey, resolve(dirname(file), journey.url), outDir);
}

async function playJourney(journey: Journey, path: string, outDir?: string): Promise<JourneyResult> {
  const page = await context.newPage();
  try {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(pathToFileURL(path).href);
    return await runJourney(page, journey, { outDir: outDir ?? (await mkdtemp(join(tmpdir(), 'debarrier-'))), expectTimeout: 1500 });
  } finally {
    await page.close();
  }
}

const statuses = (r: JourneyResult) => r.steps.map((s) => s.status + (s.stuck ? ` ${s.stuck.kind}` : ''));

test('journey file: a mistake is reported with its step', () => {
  assert.throws(() => parseJourney('name: x\nurl: a.html\nsteps: []'), /at least one step/);
  assert.throws(() => parseJourney('name: x\nurl: a.html\nsteps:\n  - click: Search'), /Step 1: unknown key "click"/);
  assert.throws(() => parseJourney('name: x\nurl: a.html\nsteps:\n  - focus: { role: button }'), /Step 1 focus.name must be text/);
  assert.throws(() => parseJourney('name: x\nurl: a.html\nsteps:\n  - press: Enter\n  - press: Return'), /Step 2 press: "Return" is not a key name/);
  assert.throws(() => parseJourney('name: x\nurl: a.html\nsteps:\n  - expect: { role: button }'), JourneyError);
  const j = parseJourney('name: x\nurl: a.html\nsteps:\n  - focus: { role: textbox, name: Code }\n    type: 0042');
  assert.equal(j.steps[0].type, '0042', 'every value is text, so leading zeros stay');
});

test('demo: paying a ticket gets stuck in the trap at step 2', async () => {
  const r = await play('examples/demo-site/journeys/pay-a-ticket.yml');
  assert.equal(r.completed, false);
  assert.deepEqual(statuses(r), ['passed', 'stuck keyboard-trap', 'not-run']);
  assert.match(r.steps[1].stuck!.message, /Citation number.*Where to find the citation number.*License plate/);
  assert.ok(r.steps[1].stuck!.screenshot);
});

test('demo: "Show fees" cannot take focus, which is reported before the trap that comes first', async () => {
  const r = await play('examples/demo-site/journeys/see-the-fees.yml');
  assert.deepEqual(statuses(r), ['stuck not-reachable']);
  assert.match(r.steps[0].stuck!.message, /cannot take keyboard focus/);
});

test('a form a keyboard user can finish: every step passes, with no issues', async () => {
  const r = await play('test/fixtures/journeys/book.yml');
  assert.equal(r.completed, true);
  assert.deepEqual(statuses(r), ['passed', 'passed']);
  assert.deepEqual(r.steps.flatMap((s) => s.issues), []);
  assert.deepEqual(r.steps.map((s) => s.presses), [1, 3]);
});

test('a control that only answers the mouse: Enter does nothing', async () => {
  const r = await play('test/fixtures/journeys/save-for-later.yml');
  assert.deepEqual(statuses(r), ['stuck no-effect']);
  assert.match(r.steps[0].stuck!.message, /Pressing Enter on button "Save for later" changed nothing on the page/);
});

test('a key that works but shows something else: the journey is out of date, not a barrier', async () => {
  const journey = parseJourney('name: x\nurl: x\nsteps:\n  - focus: { role: button, name: Book }\n    press: Enter\n    expect: { text: Cancelled }');
  const r = await playJourney(journey, resolve('test/fixtures/journey-form.html'));
  assert.deepEqual(statuses(r), ['stuck not-found']);
  assert.match(r.steps[0].stuck!.message, /changed the page/);
});

test('an element that is not on the page is "not found", not a barrier', async () => {
  const journey = parseJourney('name: x\nurl: x\nsteps:\n  - focus: { role: button, name: Cancel booking }');
  const r = await playJourney(journey, resolve('test/fixtures/journey-form.html'));
  assert.deepEqual(statuses(r), ['stuck not-found']);
  assert.equal(r.steps[0].stuck!.wcag, undefined);
});

test('a radio Tab skips by design is a hint about arrow keys, not a barrier', async () => {
  const skipped = parseJourney('name: x\nurl: x\nsteps:\n  - focus: { role: radio, name: Afternoon }');
  const r = await playJourney(skipped, resolve('test/fixtures/journey-form.html'));
  assert.deepEqual(statuses(r), ['stuck not-found']);
  assert.match(r.steps[0].stuck!.message, /arrow keys/);

  const arrows = parseJourney('name: x\nurl: x\nsteps:\n  - focus: { role: radio, name: Morning }\n    press: ArrowDown\n  - focus: { role: radio, name: Afternoon }');
  const r2 = await playJourney(arrows, resolve('test/fixtures/journey-form.html'));
  assert.deepEqual(statuses(r2), ['passed', 'passed']);
  assert.equal(r2.steps[1].presses, 0);
});

test('journey HTML report: shows where it got stuck, and passes tab-walk itself', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'debarrier-'));
  const r = await play('examples/demo-site/journeys/pay-a-ticket.yml', dir);
  const html = await journeyHtml(r, readFrom(dir), { version: 'test' });
  assert.equal(html.match(/<li class="step /g)?.length, 3);
  assert.match(html, /Stuck at step 2 of 3/);
  assert.ok(html.includes('data:image/png;base64,'));
  assert.ok(!html.includes('<script'));
  const file = join(dir, 'journey.html');
  await writeFile(file, html);
  const page = await context.newPage();
  try {
    await page.goto(pathToFileURL(file).href);
    const self = await tabWalk(page, { maxStops: 50, outDir: dir });
    assert.deepEqual(self.issues, []);
  } finally {
    await page.close();
  }
});
