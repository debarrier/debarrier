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
