// Links each debarrier finding to axe-core's results for the same element and success criterion.
//
// Both tools run on one page load: axe first, then the tab walk. Right after axe, the elements it
// names are looked up and kept in the page; after the walk, each finding's element is looked up and
// compared with them by identity, so selector syntax does not matter.
import type { Page } from 'playwright';
import type { Issue } from '../dist/tab-walk/walk.js';

/** One element axe-core reported, as a violation or as "needs review" (incomplete). */
export interface AxeNode {
  rule: string;
  result: 'violation' | 'incomplete';
  tags: string[];
  /** axe-core's target: one entry per frame; an entry that is an array is a path into shadow roots. */
  target: unknown[];
}

/** How an axe element sits relative to the finding's element: the same, or up to 3 levels around it. */
export type Relation = 'same' | 'inside' | 'around';

export interface Relations {
  /** For each finding, how many elements its selector picks out now (only exactly 1 can be matched). */
  found: number[];
  /** For each axe node, whether its element was found right after axe ran. */
  axeFound: boolean[];
  /** [finding index, axe node index, relation]: `inside` = the finding's element is inside axe's. */
  pairs: [number, number, Relation][];
}

export type Verdict =
  | 'caught' // an axe violation on the same element, under the same success criterion
  | 'caught-nearby' // the same, on an element up to 3 levels above or below
  | 'review' // axe only asked for a manual check there, under the same success criterion
  | 'missed' // the element was found and axe reported nothing for that criterion on or near it
  | 'unresolved'; // the element could not be picked out after the walk, so no comparison

export interface IssueMatch {
  issue: number;
  kind: string;
  wcag: string;
  selector: string;
  verdict: Verdict;
  /** Rules of axe violations on the same element under the same criterion. */
  same: string[];
  /** The same, on an element up to 3 levels around it. */
  nearby: string[];
  /** Rules where axe asked for review on or near the element under the same criterion. */
  review: string[];
  /** Rules of axe violations on or near the element under other criteria (context for a person). */
  other: string[];
  /** Violations under the same criterion anywhere else on the page (context for unresolved ones). */
  elsewhere: number;
}

/** '2.4.7' → 'wcag247', the tag axe-core gives its rules. */
export const scTag = (wcag: string) => 'wcag' + wcag.replace(/\./g, '');

export function matchIssues(issues: Issue[], axe: AxeNode[], rel: Relations): IssueMatch[] {
  return issues.map((issue, i) => {
    const tag = scTag(issue.wcag);
    const hits = rel.pairs.filter(([d]) => d === i);
    const rules = (keep: (n: AxeNode, r: Relation) => boolean) =>
      [...new Set(hits.filter(([, j, r]) => keep(axe[j], r)).map(([, j]) => axe[j].rule))].sort();
    const same = rules((n, r) => n.result === 'violation' && r === 'same' && n.tags.includes(tag));
    const nearby = rules((n, r) => n.result === 'violation' && r !== 'same' && n.tags.includes(tag));
    const review = rules((n) => n.result === 'incomplete' && n.tags.includes(tag));
    const other = rules((n) => n.result === 'violation' && !n.tags.includes(tag));
    const near = new Set(hits.map(([, j]) => j));
    const elsewhere = axe.filter((n, j) => n.result === 'violation' && n.tags.includes(tag) && !near.has(j)).length;
    const verdict: Verdict = rel.found[i] !== 1 ? 'unresolved'
      : same.length ? 'caught'
      : nearby.length ? 'caught-nearby'
      : review.length ? 'review'
      : 'missed';
    return { issue: i, kind: issue.kind, wcag: issue.wcag, selector: issue.selector ?? '', verdict, same, nearby, review, other, elsewhere };
  });
}

export function countVerdicts(matches: IssueMatch[]): Record<Verdict, number> {
  const out: Record<Verdict, number> = { caught: 0, 'caught-nearby': 0, review: 0, missed: 0, unresolved: 0 };
  for (const m of matches) out[m.verdict]++;
  return out;
}

// Sent to the page as text, not as a function: tsx adds helper calls to compiled functions that do
// not exist in the page.
const PAGE_JS = String.raw`(function (arg) {
  var w = window;
  function all(root, sel) {
    try { return Array.prototype.slice.call(root.querySelectorAll(sel)); } catch (e) { return []; }
  }
  function uniq(list) { return list.filter(function (e, i) { return list.indexOf(e) === i; }); }
  // axe-core target: one entry per frame (more than one = inside an iframe, not compared);
  // an entry that is an array is a path through shadow roots.
  function axeElement(target) {
    if (!Array.isArray(target) || target.length !== 1) return null;
    var path = Array.isArray(target[0]) ? target[0] : [target[0]];
    var root = document, el = null;
    for (var i = 0; i < path.length; i++) {
      var hits = all(root, path[i]);
      if (hits.length !== 1) return null;
      el = hits[0];
      if (i < path.length - 1) { root = el.shadowRoot; if (!root) return null; }
    }
    return el;
  }
  // debarrier selectors are steps joined by " > " that may pass through shadow hosts.
  function dbElements(root, parts) {
    var found = [];
    for (var k = parts.length; k >= 1; k--) {
      var hits = all(root, parts.slice(0, k).join(' > '));
      if (k === parts.length) { found = found.concat(hits); continue; }
      hits.forEach(function (h) { if (h.shadowRoot) found = found.concat(dbElements(h.shadowRoot, parts.slice(k))); });
    }
    return uniq(found);
  }
  function depth(inner, outer) {
    var n = 0, cur = inner;
    while (cur && cur !== outer) { cur = cur.parentElement || (cur.parentNode && cur.parentNode.host) || null; n++; }
    return cur ? n : -1;
  }
  if (arg.step === 'html') {
    return arg.selectors.map(function (sel) {
      var els = sel ? dbElements(document, sel.split(' > ')) : [];
      return { found: els.length, html: els.length === 1 ? els[0].outerHTML.slice(0, 600) : '' };
    });
  }
  if (arg.step === 'hide') {
    var old = document.getElementById('__dbMark');
    if (old) old.remove();
    return null;
  }
  if (arg.step === 'focus') {
    var fe = dbElements(document, arg.selector.split(' > '));
    if (fe.length !== 1 || typeof fe[0].focus !== 'function') return false;
    fe[0].focus();
    return document.activeElement === fe[0] || (fe[0].shadowRoot && fe[0].shadowRoot.activeElement === fe[0]) || fe[0].contains(document.activeElement);
  }
  if (arg.step === 'show') {
    var els = dbElements(document, arg.selector.split(' > '));
    if (els.length !== 1) return null;
    els[0].scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    var r = els[0].getBoundingClientRect();
    if (r.width < 1 || r.height < 1 || r.right < 0 || r.bottom < 0 || r.left > innerWidth || r.top > innerHeight) return null;
    var mark = document.createElement('div');
    mark.id = '__dbMark';
    mark.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483647;box-sizing:border-box;border:3px solid #e0008a;border-radius:3px;'
      + 'left:' + (r.left - 5) + 'px;top:' + (r.top - 5) + 'px;width:' + (r.width + 10) + 'px;height:' + (r.height + 10) + 'px';
    document.body.appendChild(mark);
    return { x: r.left, y: r.top, width: r.width, height: r.height };
  }
  if (arg.step === 'axe') {
    w.__dbAxe = arg.targets.map(axeElement);
    return w.__dbAxe.map(function (e) { return !!e; });
  }
  var axe = w.__dbAxe || [];
  var found = [], pairs = [];
  arg.selectors.forEach(function (sel, i) {
    var els = sel ? dbElements(document, sel.split(' > ')) : [];
    found.push(els.length);
    if (els.length !== 1) return;
    var d = els[0];
    axe.forEach(function (a, j) {
      if (!a) return;
      if (a === d) { pairs.push([i, j, 'same']); return; }
      var up = depth(d, a);
      if (up > 0 && up <= 3) { pairs.push([i, j, 'inside']); return; }
      var down = depth(a, d);
      if (down > 0 && down <= 3) pairs.push([i, j, 'around']);
    });
  });
  return { found: found, axeFound: axe.map(function (e) { return !!e; }), pairs: pairs };
})`;

/** Right after axe ran: find and keep its elements in the page. Returns which were found. */
export async function keepAxeElements(page: Page, axe: AxeNode[]): Promise<boolean[]> {
  return page.evaluate(`${PAGE_JS}(${JSON.stringify({ step: 'axe', targets: axe.map((n) => n.target) })})`);
}

/** After the walk: compare each finding's element with the kept axe elements. */
export async function relate(page: Page, issues: Issue[]): Promise<Relations> {
  return page.evaluate(`${PAGE_JS}(${JSON.stringify({ step: 'relate', selectors: issues.map((i) => i.selector ?? '') })})`);
}

export interface Evidence {
  issue: number;
  /** The element's HTML, cut at 600 characters; empty when its selector does not pick out one element. */
  html: string;
  /** For findings without a screenshot of their own: the element outlined, with the area around it. */
  shot?: string;
  /** For focus off screen: the screen as it looks while the element has focus. */
  view?: string;
}

/**
 * After matching (it changes the page): the HTML of each finding's element, and for findings without a
 * screenshot, a picture of the element outlined in magenta. Elements off the page get no picture.
 */
export async function collectEvidence(page: Page, issues: Issue[], dir: string): Promise<Evidence[]> {
  const run = (arg: object) => page.evaluate(`${PAGE_JS}(${JSON.stringify(arg)})`);
  const html = (await run({ step: 'html', selectors: issues.map((i) => i.selector ?? '') })) as { found: number; html: string }[];
  const out: Evidence[] = [];
  for (const [i, issue] of issues.entries()) {
    const ev: Evidence = { issue: i, html: html[i].html };
    if (issue.kind === 'focus-off-screen' && issue.selector && html[i].found === 1) {
      await page.evaluate('window.scrollTo(0, 0)');
      if (await run({ step: 'focus', selector: issue.selector })) {
        await page.waitForTimeout(300);
        ev.view = `card-${String(i).padStart(3, '0')}-view.png`;
        await page.screenshot({ path: `${dir}/${ev.view}`, animations: 'disabled', caret: 'hide' });
      }
      out.push(ev);
      continue;
    }
    if (!issue.screenshot && issue.selector && html[i].found === 1) {
      const r = (await run({ step: 'show', selector: issue.selector })) as { x: number; y: number; width: number; height: number } | null;
      const vp = page.viewportSize();
      if (r && vp) {
        const pad = 48;
        const x = Math.max(0, Math.floor(r.x - pad));
        const y = Math.max(0, Math.floor(r.y - pad));
        const width = Math.min(vp.width - x, Math.ceil(r.width + pad * 2));
        const height = Math.min(vp.height - y, Math.ceil(r.height + pad * 2));
        if (width > 2 && height > 2) {
          ev.shot = `card-${String(i).padStart(3, '0')}.png`;
          await page.screenshot({ path: `${dir}/${ev.shot}`, clip: { x, y, width, height }, animations: 'disabled', caret: 'hide' });
        }
      }
      await run({ step: 'hide' });
    }
    out.push(ev);
  }
  return out;
}
