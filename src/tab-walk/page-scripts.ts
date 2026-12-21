// Functions run inside the page. They must be self-contained.

export interface StopInfo {
  id: number;
  tag: string;
  role: string;
  name: string;
  selector: string;
  rect: { x: number; y: number; width: number; height: number };
  perimeter: number;
  inViewport: boolean;
  obscuredBy: string;
  isBody: boolean;
}

export interface Candidate {
  tag: string;
  role: string;
  name: string;
  selector: string;
  reason: string;
  /** Set when the element is one item of a group (tab list, radio group, menu...) where another item can be reached with Tab. */
  group?: number;
}

export function describeActive(): StopInfo {
  const w = window as unknown as { __dbIds?: WeakMap<Element, number>; __dbEls?: Map<number, Element>; __dbNext?: number; __dbLast?: Element };
  w.__dbIds ??= new WeakMap();
  w.__dbEls ??= new Map();
  w.__dbNext ??= 1;
  // Inside a web component, document.activeElement is the component itself; the element
  // that has focus is in its shadow root.
  let el: Element = document.activeElement ?? document.body;
  while (el.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  w.__dbLast = el;
  let id = w.__dbIds.get(el);
  if (id === undefined) {
    id = w.__dbNext++;
    w.__dbIds.set(el, id);
    w.__dbEls.set(id, el);
  }

  const implicitRole = (e: Element): string => {
    const t = e.tagName.toLowerCase();
    if (t === 'a' || t === 'area') return e.hasAttribute('href') ? 'link' : '';
    if (t === 'button') return 'button';
    if (t === 'select') return 'combobox';
    if (t === 'textarea') return 'textbox';
    if (t === 'summary') return 'button';
    if (t === 'input') {
      const type = (e as HTMLInputElement).type;
      if (['button', 'submit', 'reset', 'image'].includes(type)) return 'button';
      if (type === 'checkbox') return 'checkbox';
      if (type === 'radio') return 'radio';
      if (type === 'range') return 'slider';
      return type === 'search' ? 'searchbox' : 'textbox';
    }
    return '';
  };

  const textOf = (e: Element): string => {
    let out = '';
    e.childNodes.forEach((n) => {
      if (n.nodeType === Node.TEXT_NODE) out += n.textContent ?? '';
      else if (n instanceof Element) {
        if (n.getAttribute('aria-hidden') === 'true') return;
        const s = getComputedStyle(n);
        if (s.display === 'none' || s.visibility === 'hidden') return;
        if (n.tagName === 'IMG') out += ' ' + (n.getAttribute('alt') ?? '') + ' ';
        else if (n.tagName === 'svg') out += ' ' + (n.querySelector('title')?.textContent ?? n.getAttribute('aria-label') ?? '') + ' ';
        else out += ' ' + (n.getAttribute('aria-label') ?? textOf(n)) + ' ';
      }
    });
    return out;
  };

  const nameOf = (e: Element): string => {
    const by = e.getAttribute('aria-labelledby');
    if (by) {
      const t = by.split(/\s+/).map((i) => document.getElementById(i)?.textContent ?? '').join(' ');
      if (t.trim()) return t;
    }
    const label = e.getAttribute('aria-label');
    if (label?.trim()) return label;
    const labels = (e as HTMLInputElement).labels;
    if (labels && labels.length) return [...labels].map((l) => l.textContent ?? '').join(' ');
    const t = e.tagName;
    if (t === 'INPUT' && ['submit', 'button', 'reset'].includes((e as HTMLInputElement).type)) {
      return (e as HTMLInputElement).value || ((e as HTMLInputElement).type === 'submit' ? 'Submit' : '');
    }
    if ((t === 'INPUT' && (e as HTMLInputElement).type === 'image') || t === 'AREA') return e.getAttribute('alt') ?? '';
    if (!['INPUT', 'SELECT', 'TEXTAREA'].includes(t)) {
      const txt = textOf(e);
      if (txt.trim()) return txt;
    }
    return e.getAttribute('title') ?? (e as HTMLInputElement).placeholder ?? '';
  };

  // Up to six steps, and longer when six do not pick out one element. Also in findUnreachable.
  const selectorOf = (e: Element): string => {
    const parts: string[] = [];
    let cur: Element | null = e;
    while (cur && cur !== document.documentElement) {
      if (cur.id) {
        parts.unshift('#' + CSS.escape(cur.id));
        break;
      }
      let part = cur.tagName.toLowerCase();
      const parent: Element | null = cur.parentElement ?? ((cur.parentNode as ShadowRoot | null)?.host ?? null);
      if (parent) {
        const same = [...parent.children].filter((c) => c.tagName === cur!.tagName);
        if (same.length > 1) part += `:nth-of-type(${same.indexOf(cur) + 1})`;
      }
      parts.unshift(part);
      cur = parent;
      if (parts.length >= 6 && document.querySelectorAll(parts.join(' > ')).length === 1) break;
    }
    return parts.join(' > ');
  };

  // <area> has no box of its own; use the image that uses its map
  let box: Element = el;
  if (el.tagName === 'AREA') {
    const map = el.closest('map');
    const img = map ? document.querySelector(`img[usemap="#${CSS.escape(map.name)}"]`) : null;
    if (img) box = img;
  }
  const r = box.getBoundingClientRect();
  const inViewport = r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;

  // A link that wraps has one box per line; the focus outline follows each of them.
  const perimeter = [...box.getClientRects()].reduce((sum, b) => sum + 2 * (b.width + b.height), 0);

  let obscuredBy = '';
  if (inViewport && box === el) {
    const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    const ownLabel = [...((el as HTMLInputElement).labels ?? [])].some((l) => l.contains(top));
    // contains() does not look into shadow roots, so climb from el through each host.
    const holds = (outer: Element, inner: Element): boolean => {
      for (let n: Node | null = inner; n; n = n.parentNode ?? (n as ShadowRoot).host ?? null) if (n === outer) return true;
      return false;
    };
    if (top && top !== el && !holds(el, top) && !holds(top, el) && !ownLabel) {
      obscuredBy = selectorOf(top);
    }
  }

  return {
    id,
    tag: el.tagName.toLowerCase(),
    role: el.getAttribute('role') ?? implicitRole(el),
    name: nameOf(el).replace(/\s+/g, ' ').trim().slice(0, 120),
    selector: selectorOf(el),
    rect: { x: r.x, y: r.y, width: r.width, height: r.height },
    perimeter,
    inViewport,
    obscuredBy,
    isBody: el === document.body || el === document.documentElement,
  };
}

// Elements that look interactive but cannot be reached with Tab.
export function findUnreachable(): Candidate[] {
  const roles = ['button', 'link', 'checkbox', 'radio', 'switch', 'tab', 'menuitem', 'option', 'combobox', 'slider', 'treeitem'];
  const focusable = (e: Element): boolean => {
    const h = e as HTMLElement;
    if (h.tabIndex >= 0 && !(h as HTMLButtonElement).disabled) return true;
    return false;
  };
  const visible = (e: Element): boolean => {
    const r = e.getBoundingClientRect();
    const s = getComputedStyle(e);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
  };
  // In these groups Tab reaches one item and the arrow keys the others. walk.ts tests the keys.
  const groupRoles: Record<string, string> = {
    tab: '[role="tablist"]', radio: '[role="radiogroup"]', menuitem: '[role="menu"], [role="menubar"]',
    option: '[role="listbox"]', treeitem: '[role="tree"]',
  };
  const w = window as unknown as { __dbGroups?: { entry: HTMLElement; items: Element[] }[] };
  w.__dbGroups = [];
  const groupOf = (e: Element, role: string): number | undefined => {
    const container = groupRoles[role] ? e.closest(groupRoles[role]) : null;
    if (!container) return undefined;
    const items = [...container.querySelectorAll(`[role="${role}"]`)].filter(visible);
    const entry = items.find(focusable) as HTMLElement | undefined;
    if (!entry) return undefined;
    let i = w.__dbGroups!.findIndex((g) => g.entry === entry);
    if (i < 0) i = w.__dbGroups!.push({ entry, items }) - 1;
    return i;
  };
  // The same as in describeActive: page functions are sent to the page one by one and cannot share helpers.
  const selectorOf = (e: Element): string => {
    const parts: string[] = [];
    let cur: Element | null = e;
    while (cur && cur !== document.documentElement) {
      if (cur.id) {
        parts.unshift('#' + CSS.escape(cur.id));
        break;
      }
      let part = cur.tagName.toLowerCase();
      const parent: Element | null = cur.parentElement ?? ((cur.parentNode as ShadowRoot | null)?.host ?? null);
      if (parent) {
        const same = [...parent.children].filter((c) => c.tagName === cur!.tagName);
        if (same.length > 1) part += `:nth-of-type(${same.indexOf(cur) + 1})`;
      }
      parts.unshift(part);
      cur = parent;
      if (parts.length >= 6 && document.querySelectorAll(parts.join(' > ')).length === 1) break;
    }
    return parts.join(' > ');
  };
  const out: Candidate[] = [];
  const seen = new Set<Element>();
  const consider = (e: Element, reason: string) => {
    if (seen.has(e) || !visible(e) || focusable(e)) return;
    if (e.closest('[aria-hidden="true"], [inert]')) return;
    if ((e as HTMLButtonElement).disabled || e.getAttribute('aria-disabled') === 'true') return;
    // a focusable descendant or ancestor handles the interaction
    if (e.querySelector('a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])')) return;
    if (e.parentElement?.closest('a[href], button, [tabindex]:not([tabindex="-1"])')) return;
    seen.add(e);
    out.push({
      tag: e.tagName.toLowerCase(),
      role: e.getAttribute('role') ?? '',
      name: (e.getAttribute('aria-label') ?? (e as HTMLElement).innerText ?? '').replace(/\s+/g, ' ').trim().slice(0, 80),
      selector: selectorOf(e),
      reason,
      group: groupOf(e, e.getAttribute('role') ?? ''),
    });
  };
  for (const role of roles) document.querySelectorAll(`[role="${role}"]`).forEach((e) => consider(e, `role="${role}" but not focusable`));
  document.querySelectorAll('[onclick]').forEach((e) => consider(e, 'onclick handler but not focusable'));
  document.querySelectorAll('a:not([href])').forEach((e) => {
    if (getComputedStyle(e).cursor === 'pointer') consider(e, '<a> without href used as a control');
  });
  return out;
}

/** Focuses the item of group `i` that Tab reaches (see findUnreachable). */
export function focusGroupEntry(i: number): void {
  const w = window as unknown as { __dbGroups?: { entry: HTMLElement; items: Element[] }[] };
  w.__dbGroups?.[i]?.entry.focus();
}

/** Whether focus has moved from the entry of group `i` to another of its items. */
export function focusMovedInGroup(i: number): boolean {
  const w = window as unknown as { __dbGroups?: { entry: HTMLElement; items: Element[] }[] };
  const g = w.__dbGroups?.[i];
  const a = document.activeElement;
  return !!g && !!a && a !== g.entry && g.items.some((e) => e === a || e.contains(a));
}
