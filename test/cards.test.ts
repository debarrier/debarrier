import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardsFor, labelPage, orderCards, shuffle, type Card } from '../benchmark/cards.ts';
import { agreement, readLabels } from '../benchmark/agreement.ts';
import { csvCell, parseCsv } from '../benchmark/csv.ts';
import type { WalkResult } from '../dist/tab-walk/walk.js';

test('csv: quoted commas, quotes and line breaks survive a round trip', () => {
  const values = ['plain', 'a, b', 'say "hi"', 'two\nlines'];
  const text = 'h1,h2,h3,h4\n' + values.map(csvCell).join(',') + '\n';
  assert.deepEqual(parseCsv(text), [{ h1: 'plain', h2: 'a, b', h3: 'say "hi"', h4: 'two\nlines' }]);
});

test('cards: the same seed gives the same order, and one page stays together', () => {
  assert.deepEqual(shuffle([1, 2, 3, 4, 5, 6], 7), shuffle([1, 2, 3, 4, 5, 6], 7));
  assert.notDeepEqual(shuffle([1, 2, 3, 4, 5, 6], 7), shuffle([1, 2, 3, 4, 5, 6], 8));
  const page = (p: string, n: number) => Array.from({ length: n }, (_, i) => ({ id: `${p}#${i}` }) as Card);
  const ids = orderCards([page('a', 3), page('b', 2), page('c', 2)], 3).map((c) => c.id.split('#')[0]);
  const runs = ids.filter((p, i) => p !== ids[i - 1]); // one entry per block of the same page
  assert.equal(runs.length, 3);
  assert.deepEqual([...runs].sort(), ['a', 'b', 'c']);
});

test('cards: pictures by kind of finding', () => {
  const row = { sample: 'A', platform: 'vufind', site: 'demo', kind: 'home', viewport: 'phone', url: 'https://example.org/', dir: 'a/demo/home-phone' };
  const walk = {
    url: row.url, stops: [], endedBy: 'wrapped',
    issues: [
      { kind: 'focus-weak', level: 'warning', wcag: '2.4.13', message: 'm', selector: 'a', screenshot: 'stop-002.png', screenshotUnfocused: 'stop-002-unfocused.png' },
      { kind: 'not-reachable', level: 'error', wcag: '2.1.1', message: 'm', selector: 'div' },
      { kind: 'focus-off-screen', level: 'error', wcag: '2.4.7', message: 'm', selector: 'body > a' },
    ],
  } as unknown as WalkResult;
  const cards = cardsFor(row, walk, [{ issue: 1, html: '<div>', shot: 'card-001.png' }, { issue: 2, html: '<a>', view: 'card-002-view.png' }, { issue: 0, html: '<a>' }]);
  assert.deepEqual(cards.map((c) => c.images.map((i) => i.src)), [
    ['a/demo/home-phone/stop-002.png', 'a/demo/home-phone/stop-002-unfocused.png'],
    ['a/demo/home-phone/card-001.png'],
    ['a/demo/home-phone/card-002-view.png'],
  ]);
  assert.equal(cards[1].id, 'a/demo/home-phone#1');
  assert.equal(cards[1].html, '<div>');
});

test('label page: text from a site cannot close the data script tag', () => {
  const card = { id: 'x#0', html: '</script><script>alert(1)</script>', images: [] } as unknown as Card;
  const html = labelPage('run', [card]);
  assert.equal(html.match(/<\/script>/g)?.length, 2); // the data tag and the page's own script
  assert.ok(!html.includes('<script>alert(1)'));
});

test("agreement: Cohen's kappa, and the cards to settle", () => {
  const csv = (labels: string[]) => 'card_id,rater,label,reason\n' + labels.map((l, i) => `c${i},r,${l},why`).join('\n') + '\n';
  const a = readLabels(csv(['real', 'real', 'false', 'unsure']));
  const b = readLabels(csv(['real', 'false', 'false', 'unsure']));
  const r = agreement(a, b);
  assert.equal(r.n, 4);
  assert.equal(r.same, 3);
  assert.ok(Math.abs(r.kappa - 0.6364) < 0.0001);
  assert.deepEqual(r.differ, ['c1']);
  assert.equal(agreement(a, a).kappa, 1);
});
