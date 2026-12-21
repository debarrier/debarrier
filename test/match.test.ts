import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { AxeBuilder } from '@axe-core/playwright';
import { tabWalk, type Issue } from '../dist/tab-walk/walk.js';
import { countVerdicts, keepAxeElements, matchIssues, relate, scTag, type AxeNode, type Relations } from '../benchmark/match.ts';

const issue = (kind: Issue['kind'], wcag: string, selector = 'a'): Issue => ({ kind, level: 'error', wcag, message: '', selector });
const node = (rule: string, result: AxeNode['result'], ...sc: string[]): AxeNode => ({ rule, result, tags: ['wcag2a', ...sc.map(scTag)], target: [] });

test('matching: verdicts by element and success criterion', () => {
  const issues = [
    issue('no-name', '4.1.2'), // 0: violation on the same element, same criterion
    issue('no-name', '4.1.2'), // 1: the same rule, but on the element around it
    issue('focus-not-visible', '2.4.7'), // 2: only "needs review" there
    issue('not-reachable', '2.1.1'), // 3: a violation there, but under another criterion
    issue('keyboard-trap', '2.1.2'), // 4: its selector picks out two elements
  ];
  const axe = [
    node('button-name', 'violation', '4.1.2'),
    node('link-name', 'violation', '2.4.4', '4.1.2'),
    node('focus-review', 'incomplete', '2.4.7'),
    node('color-contrast', 'violation', '1.4.3'),
  ];
  const rel: Relations = {
    found: [1, 1, 1, 1, 2],
    axeFound: [true, true, true, true],
    pairs: [[0, 0, 'same'], [1, 1, 'inside'], [2, 2, 'same'], [3, 3, 'same'], [2, 3, 'around']],
  };
  const m = matchIssues(issues, axe, rel);
  assert.deepEqual(m.map((x) => x.verdict), ['caught', 'caught-nearby', 'review', 'missed', 'unresolved']);
  assert.deepEqual(m[0].same, ['button-name']);
  assert.deepEqual(m[1].nearby, ['link-name']);
  assert.deepEqual(m[2].other, ['color-contrast']);
  assert.deepEqual(m[3].other, ['color-contrast']);
  // Same-criterion violations on elements not near the finding are counted, not matched.
  assert.equal(m[0].elsewhere, 1);
  assert.deepEqual(countVerdicts(m), { caught: 1, 'caught-nearby': 1, review: 1, missed: 1, unresolved: 1 });
});

test('matching on a page: same element found by both tools, also inside a shadow root', async () => {
  const browser = await chromium.launch();
  try {
    // axe-core's Playwright package needs a page from a context of its own.
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    await page.goto(pathToFileURL(resolve('test/fixtures/match.html')).href);
    const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    const axeNodes: AxeNode[] = axe.violations.flatMap((v) =>
      v.nodes.map((n) => ({ rule: v.id, result: 'violation' as const, tags: v.tags, target: n.target as unknown[] })));
    assert.deepEqual(await keepAxeElements(page, axeNodes), axeNodes.map(() => true));
    const walk = await tabWalk(page, { maxStops: 50, outDir: await mkdtemp(join(tmpdir(), 'debarrier-')) });
    const m = matchIssues(walk.issues, axeNodes, await relate(page, walk.issues));
    const got = m.map((x) => `${x.kind} ${x.verdict}${x.same.length ? ' ' + x.same.join() : ''}`).sort();
    assert.deepEqual(got, [
      'focus-not-visible missed',
      'no-name caught button-name',
      'no-name caught button-name',
      'not-reachable missed',
    ]);
    // The shadow-root button is matched through its host.
    assert.ok(m.some((x) => x.selector.includes('icon-button > button') && x.verdict === 'caught'));
  } finally {
    await browser.close();
  }
});
