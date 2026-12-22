// Builds the labelling page for one benchmark run: one card per debarrier finding.
//
//   npx tsx benchmark/cards.ts --run benchmark-runs/2027-01-11 [--seed 1]
//
// Writes label.html into the run folder. Open it in a browser, pick real / false / unsure for each
// card and give a reason; answers are kept in the browser as you go and saved with "Download labels"
// as labels-<name>.csv. Cards do not show what axe-core found, so it cannot sway the label.

import { parseArgs } from 'node:util';
import { readFile, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type { WalkResult } from '../dist/tab-walk/walk.js';
import { parseCsv } from './csv.ts';
import type { Evidence } from './match.ts';

export const TITLES: Record<string, string> = {
  'no-name': 'No accessible name',
  'focus-not-visible': 'Focus not visible',
  'focus-weak': 'Weak focus indicator',
  'focus-off-screen': 'Focus off screen',
  'focus-obscured': 'Focus obscured',
  'keyboard-trap': 'Keyboard trap',
  'not-reachable': 'Not reachable with Tab',
};

export interface Card {
  id: string;
  sample: string;
  platform: string;
  site: string;
  page: string;
  viewport: string;
  url: string;
  title: string;
  level: string;
  wcag: string;
  message: string;
  selector: string;
  html: string;
  images: { src: string; caption: string }[];
  saved: string;
}

/** A small seeded shuffle (mulberry32), so every rater sees the same order. */
export function shuffle<T>(list: T[], seed: number): T[] {
  let a = seed >>> 0;
  const rand = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function cardsFor(row: Record<string, string>, walk: WalkResult, evidence: Evidence[]): Card[] {
  return walk.issues.map((issue, i) => {
    const ev = evidence.find((e) => e.issue === i);
    const at = (f: string) => `${row.dir}/${f}`;
    const images: Card['images'] = [];
    if (issue.screenshot && issue.screenshotUnfocused) {
      images.push({ src: at(issue.screenshot), caption: 'With focus' }, { src: at(issue.screenshotUnfocused), caption: 'Without focus' });
    } else if (issue.screenshot) {
      images.push({ src: at(issue.screenshot), caption: 'With focus' });
    } else if (ev?.shot) {
      images.push({ src: at(ev.shot), caption: 'The element, outlined in magenta' });
    }
    if (ev?.view) images.push({ src: at(ev.view), caption: 'The screen while it has focus' });
    return {
      id: `${row.dir}#${i}`,
      sample: row.sample, platform: row.platform, site: row.site, page: row.kind, viewport: row.viewport, url: row.url,
      title: TITLES[issue.kind] ?? issue.kind, level: issue.level, wcag: issue.wcag, message: issue.message,
      selector: issue.selector ?? '', html: ev?.html ?? '', images, saved: at('page.html'),
    };
  });
}

/** Cards of one page stay together; the pages are shuffled with the seed. */
export function orderCards(pages: Card[][], seed: number): Card[] {
  return shuffle(pages, seed).flat();
}

// Data goes into a script tag as JSON; "<" is escaped so page text cannot close the tag.
const json = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c');

export function labelPage(run: string, cards: Card[]): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Label findings: ${run.replace(/[<&]/g, '')}</title>
<style>
:root{--ink:#1a1a1a;--muted:#555;--line:#d6d6d6;--bg:#f6f6f4;--accent:#0b57d0;--real:#1e7d32;--false:#b3261e;--unsure:#8a5a00}
*{box-sizing:border-box}
body{margin:0;font:16px/1.5 system-ui,sans-serif;color:var(--ink);background:var(--bg)}
header{position:sticky;top:0;z-index:2;background:#fff;border-bottom:1px solid var(--line);padding:10px 16px}
header .row{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;max-width:960px;margin:0 auto}
h1{font-size:18px;margin:0}
main{max-width:960px;margin:0 auto;padding:16px}
.guide{background:#fff;border:1px solid var(--line);border-radius:8px;padding:12px 16px;margin-bottom:16px}
.guide dt{font-weight:600}.guide dd{margin:0 0 6px}
article{background:#fff;border:1px solid var(--line);border-radius:8px;padding:16px;margin-bottom:16px}
article.done{border-left:6px solid var(--real)}
article[data-label=false].done{border-left-color:var(--false)}
article[data-label=unsure].done{border-left-color:var(--unsure)}
article h2{font-size:18px;margin:0 0 4px}
.meta{color:var(--muted);font-size:14px;margin:0 0 8px;overflow-wrap:anywhere}
.pics{display:flex;flex-wrap:wrap;gap:12px;margin:8px 0}
figure{margin:0;min-width:0}
figure img{max-width:100%;height:auto;border:1px solid var(--line);border-radius:4px;background:#fff}
figcaption{font-size:13px;color:var(--muted)}
pre{background:#f3f3f3;border-radius:4px;padding:8px;overflow-x:auto;font-size:13px;white-space:pre-wrap;overflow-wrap:anywhere;max-height:12em}
code{overflow-wrap:anywhere}
fieldset{border:1px solid var(--line);border-radius:6px;margin:12px 0 8px;padding:8px 12px}
legend{font-weight:600;padding:0 4px}
fieldset label{display:inline-flex;align-items:center;gap:6px;margin:4px 16px 4px 0;min-height:32px}
textarea{width:100%;min-height:3.5em;font:inherit;padding:6px;border:1px solid #888;border-radius:4px}
button,input[type=text]{font:inherit;padding:6px 10px;border:1px solid #888;border-radius:4px;background:#fff}
button{cursor:pointer}
:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
.hidden{display:none}
.warn{color:var(--false);font-size:14px}
@media (max-width:600px){header{position:static}}
</style>
</head>
<body>
<header>
  <div class="row">
    <h1>Label findings: <span id="run"></span></h1>
    <label>Your name <input type="text" id="rater" autocomplete="name" size="14"></label>
    <span id="progress" role="status"></span>
    <label><input type="checkbox" id="todo"> Only unlabelled</label>
    <button type="button" id="save">Download labels</button>
    <label>Load labels <input type="file" id="load" accept=".csv,text/csv"></label>
  </div>
</header>
<main>
  <section class="guide" aria-labelledby="guide-title">
    <h2 id="guide-title">How to label</h2>
    <p>Each card is one barrier debarrier reported. Decide from the pictures, the HTML and, if needed,
    the saved copy of the page whether a keyboard or screen reader user would meet this barrier as described.</p>
    <dl>
      <dt>Real</dt><dd>The barrier is there, as described.</dd>
      <dt>False</dt><dd>It is not there: say why (for example, the focus can be seen, the element has a name,
      or it can be reached another way).</dd>
      <dt>Unsure</dt><dd>The evidence is not enough to tell: say what is missing.</dd>
    </dl>
    <p>A reason is needed for False and Unsure. If you check the live page, say so in the reason: it may
    have changed since the run. Answers are kept in this browser as you go; download them when you stop,
    and before you change browsers. Label on your own; do not compare with the other rater until both are done.</p>
  </section>
  <div id="cards"></div>
</main>
<script type="application/json" id="data">${json({ run, cards })}</script>
<script>
(function () {
  var data = JSON.parse(document.getElementById('data').textContent);
  var cards = data.cards;
  var $ = function (id) { return document.getElementById(id); };
  $('run').textContent = data.run;
  var raterBox = $('rater');
  raterBox.value = localStorage.getItem('debarrier-rater') || '';
  var key = function () { return 'debarrier-labels:' + data.run + ':' + (raterBox.value.trim() || 'anonymous'); };
  var labels = {};
  function loadStored() { try { labels = JSON.parse(localStorage.getItem(key()) || '{}'); } catch (e) { labels = {}; } }
  function store() { localStorage.setItem(key(), JSON.stringify(labels)); }
  function el(tag, attrs, text) {
    var e = document.createElement(tag);
    for (var k in attrs || {}) e.setAttribute(k, attrs[k]);
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function complete(l) { return l && l.label && (l.label === 'real' || (l.reason || '').trim()); }
  function progress() {
    var n = cards.filter(function (c) { return complete(labels[c.id]); }).length;
    $('progress').textContent = n + ' of ' + cards.length + ' labelled';
  }
  function paint(card, art) {
    var l = labels[card.id] || {};
    art.dataset.label = l.label || '';
    art.classList.toggle('done', !!complete(l));
    art.querySelectorAll('input[type=radio]').forEach(function (r) { r.checked = r.value === l.label; });
    art.querySelector('textarea').value = l.reason || '';
    art.querySelector('.warn').classList.toggle('hidden', !(l.label && !complete(l)));
    art.classList.toggle('hidden', $('todo').checked && !!complete(l));
  }
  var list = $('cards');
  cards.forEach(function (card, n) {
    var art = el('article', { id: 'card-' + n, 'aria-labelledby': 'h-' + n });
    art.appendChild(el('h2', { id: 'h-' + n }, (n + 1) + '. ' + card.title + ' (' + card.level + ', WCAG ' + card.wcag + ')'));
    art.appendChild(el('p', { class: 'meta' }, [card.platform, card.site, card.page, card.viewport].join(' · ')));
    var links = el('p', { class: 'meta' });
    var live = el('a', { href: card.url, target: '_blank', rel: 'noopener noreferrer' }, card.url);
    var saved = el('a', { href: card.saved, target: '_blank' }, 'saved copy');
    links.append(live, ' (', saved, ')');
    art.appendChild(links);
    art.appendChild(el('p', {}, card.message));
    if (card.images.length) {
      var pics = el('div', { class: 'pics' });
      card.images.forEach(function (im) {
        var f = el('figure');
        f.appendChild(el('img', { src: im.src, alt: im.caption + ': ' + card.title, loading: 'lazy' }));
        f.appendChild(el('figcaption', {}, im.caption));
        pics.appendChild(f);
      });
      art.appendChild(pics);
    } else {
      art.appendChild(el('p', { class: 'meta' }, 'No picture: none could be taken of this element after the walk.'));
    }
    if (card.selector) { var s = el('p', { class: 'meta' }, 'Element: '); s.appendChild(el('code', {}, card.selector)); art.appendChild(s); }
    if (card.html) art.appendChild(el('pre', {}, card.html));
    var fs = el('fieldset');
    fs.appendChild(el('legend', {}, 'Is this a real barrier?'));
    [['real', 'Real'], ['false', 'False'], ['unsure', 'Unsure']].forEach(function (o) {
      var lab = el('label');
      var r = el('input', { type: 'radio', name: 'l-' + n, value: o[0] });
      r.addEventListener('change', function () { save(card, art, { label: o[0] }); });
      lab.append(r, o[1]);
      fs.appendChild(lab);
    });
    art.appendChild(fs);
    var tl = el('label', { for: 'r-' + n }, 'Reason');
    var ta = el('textarea', { id: 'r-' + n });
    ta.addEventListener('input', function () { save(card, art, { reason: ta.value }, true); });
    art.append(tl, ta, el('p', { class: 'warn hidden' }, 'Add a reason for False or Unsure.'));
    list.appendChild(art);
  });
  function save(card, art, change, typing) {
    var l = labels[card.id] || {};
    for (var k in change) l[k] = change[k];
    l.at = new Date().toISOString();
    labels[card.id] = l;
    store();
    if (typing) { art.classList.toggle('done', !!complete(l)); art.dataset.label = l.label || ''; art.querySelector('.warn').classList.toggle('hidden', !(l.label && !complete(l))); }
    else paint(card, art);
    progress();
  }
  function paintAll() { cards.forEach(function (c, n) { paint(c, $('card-' + n)); }); progress(); }
  raterBox.addEventListener('change', function () { localStorage.setItem('debarrier-rater', raterBox.value.trim()); loadStored(); paintAll(); });
  $('todo').addEventListener('change', paintAll);
  function cell(v) { v = String(v == null ? '' : v); return /[",\\n\\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
  $('save').addEventListener('click', function () {
    var rater = raterBox.value.trim();
    if (!rater) { raterBox.focus(); alert('Enter your name first.'); return; }
    var lines = ['card_id,rater,label,reason,labelled_at,platform,site,page,viewport,finding,wcag'];
    cards.forEach(function (c) {
      var l = labels[c.id];
      if (!l || !l.label) return;
      lines.push([c.id, rater, l.label, l.reason || '', l.at || '', c.platform, c.site, c.page, c.viewport, c.title, c.wcag].map(cell).join(','));
    });
    var a = el('a', { href: URL.createObjectURL(new Blob([lines.join('\\n') + '\\n'], { type: 'text/csv' })), download: 'labels-' + rater.replace(/[^\\w-]+/g, '_') + '.csv' });
    document.body.appendChild(a); a.click(); a.remove();
  });
  function parse(text) {
    var rows = [], row = [], c = '', q = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (q) { if (ch === '"' && text[i + 1] === '"') { c += '"'; i++; } else if (ch === '"') q = false; else c += ch; }
      else if (ch === '"') q = true;
      else if (ch === ',') { row.push(c); c = ''; }
      else if (ch === '\\n' || ch === '\\r') { if (ch === '\\r' && text[i + 1] === '\\n') i++; row.push(c); c = ''; if (row.join('')) rows.push(row); row = []; }
      else c += ch;
    }
    row.push(c); if (row.join('')) rows.push(row);
    var head = rows.shift() || [];
    return rows.map(function (r) { var o = {}; head.forEach(function (h, j) { o[h] = r[j] || ''; }); return o; });
  }
  $('load').addEventListener('change', function () {
    var f = this.files[0];
    if (!f) return;
    f.text().then(function (text) {
      var rows = parse(text);
      if (rows[0] && rows[0].rater && !raterBox.value.trim()) { raterBox.value = rows[0].rater; localStorage.setItem('debarrier-rater', rows[0].rater); loadStored(); }
      rows.forEach(function (r) { if (r.card_id && r.label) labels[r.card_id] = { label: r.label, reason: r.reason, at: r.labelled_at }; });
      store(); paintAll();
    });
  });
  loadStored(); paintAll();
})();
</script>
</body>
</html>
`;
}

async function main() {
  const { values } = parseArgs({ options: { run: { type: 'string' }, seed: { type: 'string', default: '1' } } });
  if (!values.run) throw new Error('usage: tsx benchmark/cards.ts --run <out>/<run> [--seed 1]');
  const rows = parseCsv(await readFile(join(values.run, 'results.csv'), 'utf8')).filter((r) => r.status === 'ok');
  const pages: Card[][] = [];
  for (const row of rows) {
    const walk: WalkResult = JSON.parse(await readFile(join(values.run, row.dir, 'report.json'), 'utf8'));
    const evidence: Evidence[] = JSON.parse(await readFile(join(values.run, row.dir, 'evidence.json'), 'utf8').catch(() => '[]'));
    const cards = cardsFor(row, walk, evidence);
    if (cards.length) pages.push(cards);
  }
  const cards = orderCards(pages, Number(values.seed));
  const out = join(values.run, 'label.html');
  await writeFile(out, labelPage(basename(values.run), cards));
  console.log(`${cards.length} cards from ${pages.length} pages: ${out}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().then(() => process.exit(0)).catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(2);
  });
}
