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
}

export function describeActive(): StopInfo {
  const w = window as unknown as { __dbIds?: WeakMap<Element, number>; __dbEls?: Map<number, Element>; __dbNext?: number; __dbLast?: Element };
  w.__dbIds ??= new WeakMap();
  w.__dbEls ??= new Map();
  w.__dbNext ??= 1;
  const el = document.activeElement ?? document.body;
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

  const selectorOf = (e: Element): string => {
    const parts: string[] = [];
    let cur: Element | null = e;
    while (cur && cur !== document.documentElement && parts.length < 6) {
      if (cur.id) {
        parts.unshift('#' + CSS.escape(cur.id));
        break;
      }
      let part = cur.tagName.toLowerCase();
      const parent: Element | null = cur.parentElement;
      if (parent) {
        const same = [...parent.children].filter((c) => c.tagName === cur!.tagName);
        if (same.length > 1) part += `:nth-of-type(${same.indexOf(cur) + 1})`;
      }
      parts.unshift(part);
      cur = parent;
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
    if (top && top !== el && !el.contains(top) && !top.contains(el) && !ownLabel) {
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
      selector: '',
      reason,
    });
  };
  for (const role of roles) document.querySelectorAll(`[role="${role}"]`).forEach((e) => consider(e, `role="${role}" but not focusable`));
  document.querySelectorAll('[onclick]').forEach((e) => consider(e, 'onclick handler but not focusable'));
  document.querySelectorAll('a:not([href])').forEach((e) => {
    if (getComputedStyle(e).cursor === 'pointer') consider(e, '<a> without href used as a control');
  });
  return out;
}
