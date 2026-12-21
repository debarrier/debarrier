import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allowed, parseRobots, robotsFromResponse } from '../benchmark/robots.ts';
import { readPages } from '../benchmark/run.ts';

const AGENT = 'debarrier-benchmark (+https://debarrier.dev/benchmark)';

test('robots.txt: the * group applies when no group names us', () => {
  const rules = parseRobots('User-agent: *\nDisallow: /search\nAllow: /search/help\n', AGENT);
  assert.equal(allowed(rules, '/'), true);
  assert.equal(allowed(rules, '/search?q=x'), false);
  assert.equal(allowed(rules, '/search/help'), true);
});

test('robots.txt: a group that names us wins over *, and wildcards work', () => {
  const text = 'User-agent: *\nDisallow: /\n\nUser-agent: debarrier-benchmark\nDisallow: /*.pdf$\n';
  const rules = parseRobots(text, AGENT);
  assert.equal(allowed(rules, '/catalog'), true);
  assert.equal(allowed(rules, '/files/report.pdf'), false);
  assert.equal(allowed(rules, '/files/report.pdf?x=1'), true);
});

test('robots.txt: several user-agent lines share one group; empty Disallow allows all', () => {
  const rules = parseRobots('User-agent: a\nUser-agent: *\nDisallow:\n', AGENT);
  assert.equal(allowed(rules, '/anything'), true);
});

test('pages file: rows by column name, and a missing column is an error', () => {
  const rows = readPages('sample,platform,site,url,kind\n# comment\nA,vufind,demo,https://example.org/,home\n');
  assert.deepEqual(rows, [{ sample: 'A', platform: 'vufind', site: 'demo', url: 'https://example.org/', kind: 'home' }]);
  assert.throws(() => readPages('sample,site,url\nA,b,c\n'), /no "platform" column/);
});

test('robots.txt that cannot be read means stay out; only "not found" means no rules', () => {
  assert.equal(robotsFromResponse(404, '', AGENT), 'none');
  assert.equal(robotsFromResponse(410, '', AGENT), 'none');
  for (const status of [403, 429, 500, 503, 999, null]) assert.equal(robotsFromResponse(status, '<html>blocked</html>', AGENT), 'unreadable');
  const rules = robotsFromResponse(200, 'User-agent: *\nDisallow: /vufind/\n', AGENT);
  assert.ok(Array.isArray(rules) && !allowed(rules, '/vufind/'));
});
