import type { Page } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { compareFocus, type FocusDiff } from './focus-diff.js';
import { describeActive, findUnreachable, focusGroupEntry, focusMovedInGroup, type Candidate, type StopInfo } from './page-scripts.js';

export interface Stop extends StopInfo {
  index: number;
  focus: FocusDiff | null;
  screenshot?: string;
  note?: string;
}

export type IssueKind = 'no-name' | 'focus-not-visible' | 'focus-weak' | 'focus-off-screen' | 'focus-obscured' | 'keyboard-trap' | 'not-reachable';

export interface Issue {
  kind: IssueKind;
  level: 'error' | 'warning';
  wcag: string;
  message: string;
  stop?: number;
  selector?: string;
  screenshot?: string;
  /** For focus findings: the same area without focus, to compare with `screenshot`. */
  screenshotUnfocused?: string;
}

export interface WalkResult {
  url: string;
  viewport?: { width: number; height: number };
  stops: Stop[];
  issues: Issue[];
  endedBy: 'wrapped' | 'max-stops' | 'trap';
  /** The walk back with Shift+Tab. Only done when the walk forward came back to the start. */
  backward?: { stops: number; endedBy: 'wrapped' | 'max-stops' | 'trap' };
}

const PAD = 8;

export async function evaluateSafe<T>(page: Page, fn: () => T): Promise<T> {
  try {
    return await page.evaluate(fn);
  } catch (err) {
    if (!String(err).includes('Execution context was destroyed')) throw err;
    await page.waitForLoadState('load');
    return await page.evaluate(fn);
  }
}
/**
 * Waits until the page has stopped scrolling to the focused element. With
 * `scroll-behavior: smooth`, the element is still on its way into view 150ms after Tab,
 * and measuring then reports it as off screen.
 */
export async function waitForScroll(page: Page, maxMs = 2000): Promise<void> {
  const where = () =>
    evaluateSafe(page, () => {
      const r = document.activeElement?.getBoundingClientRect();
      return `${scrollX},${scrollY},${r ? Math.round(r.x) + ',' + Math.round(r.y) : ''}`;
    });
  let last = await where();
  for (let waited = 0; waited < maxMs; waited += 50) {
    await page.waitForTimeout(50);
    const now = await where();
    if (now === last) return;
    last = now;
  }
}

const NAMED_ROLES = new Set(['link', 'button', 'checkbox', 'radio', 'combobox', 'textbox', 'searchbox', 'slider', 'switch', 'tab', 'menuitem']);

async function shotAround(page: Page, rect: StopInfo['rect']): Promise<Buffer | null> {
  const vp = page.viewportSize();
  if (!vp) return null;
  const x = Math.max(0, rect.x - PAD);
  const y = Math.max(0, rect.y - PAD);
  const width = Math.min(vp.width - x, rect.width + PAD * 2);
  const height = Math.min(vp.height - y, rect.height + PAD * 2);
  if (width < 2 || height < 2) return null;
  return page.screenshot({ clip: { x, y, width, height }, animations: 'disabled', caret: 'hide' });
}

export async function tabWalk(page: Page, opts: { maxStops: number; outDir: string }): Promise<WalkResult> {
  await mkdir(opts.outDir, { recursive: true });
  const scale = await page.evaluate(() => devicePixelRatio);
  const stops: Stop[] = [];
  const issues: Issue[] = [];
  let endedBy: WalkResult['endedBy'] = 'max-stops';
  const firstSeen = new Map<number, number>();

  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

  let pressTab = true;
  for (let i = 0; i < opts.maxStops; i++) {
    if (pressTab) {
      await page.keyboard.press('Tab');
      await page.waitForTimeout(150);
    }
    pressTab = true;
    await waitForScroll(page);
    const info = await evaluateSafe(page, describeActive);

    if (info.tag === 'iframe') {
      // Tab moves through the frame's own content while the iframe stays the active
      // element of this page. Skip through it; its content is not checked.
      stops.push({ ...info, index: stops.length, focus: null, note: 'embedded frame, content not checked' });
      for (let k = 0; k < 200; k++) {
        await page.keyboard.press('Tab');
        await page.waitForTimeout(50);
        if ((await evaluateSafe(page, () => document.activeElement?.tagName)) !== 'IFRAME') break;
      }
      await page.waitForTimeout(100);
      pressTab = false;
      continue;
    }

    if (info.isBody || (stops.length > 0 && info.id === stops[0].id)) {
      endedBy = 'wrapped';
      break;
    }

    const prev = firstSeen.get(info.id);
    if (prev !== undefined) {
      if (stops.length - prev <= 5) {
        const cycle = new Set([...stops.slice(prev).map((s) => s.id), info.id]);
        if (await escapes(page, 'Tab', cycle)) {
          // Some pages hold focus for a press or two and then let it go. Not a trap.
          pressTab = false;
          continue;
        }
        endedBy = 'trap';
        issues.push({
          kind: 'keyboard-trap',
          level: 'error',
          wcag: '2.1.2',
          message: `Focus cycles between ${stops.length - prev} element(s) and never moves on.`,
          stop: prev,
          selector: info.selector,
        });
        break;
      }
    } else {
      firstSeen.set(info.id, stops.length);
    }

    const { stop, issues: found } = await checkStop(page, info, stops.length, opts.outDir, scale);
    issues.push(...found);

    stops.push(stop);
  }

  let backward: WalkResult['backward'];
  if (endedBy === 'wrapped') {
    const back = await walkBackward(page, opts.maxStops, stops[0].id, stops[stops.length - 1].id);
    backward = { stops: back.stops, endedBy: back.endedBy };
    if (back.trap) issues.push(back.trap);
  }

  const unreachable: Candidate[] = await page.evaluate(findUnreachable);
  const arrowsWork = new Map<number, boolean>();
  for (const c of unreachable) {
    if (c.group !== undefined) {
      if (!arrowsWork.has(c.group)) arrowsWork.set(c.group, await arrowKeysMove(page, c.group));
      if (arrowsWork.get(c.group)) continue;
      issues.push({ kind: 'not-reachable', level: 'error', wcag: '2.1.1', message: `${c.tag}[role=${c.role}] "${c.name}": Tab reaches another ${c.role} in its group, but the arrow keys do not move focus to this one.` , selector: c.selector });
      continue;
    }
    issues.push({ kind: 'not-reachable', level: 'error', wcag: '2.1.1', message: `${c.tag}${c.role ? `[role=${c.role}]` : ''} "${c.name}": ${c.reason}.` , selector: c.selector });
  }

  return { url: page.url(), viewport: page.viewportSize() ?? undefined, stops, issues, endedBy, backward };
}

/** Whether an arrow key moves focus from the item Tab reaches in a group to another item of it. */
async function arrowKeysMove(page: Page, group: number): Promise<boolean> {
  for (const key of ['ArrowRight', 'ArrowDown']) {
    await page.evaluate(focusGroupEntry, group);
    await page.keyboard.press(key);
    if (await page.evaluate(focusMovedInGroup, group)) return true;
  }
  return false;
}

/** Checks the focused element: position, size, cover, focus indicator and name. */
export async function checkStop(page: Page, info: StopInfo, index: number, outDir: string, scale: number, prefix = 'stop-') {
  const stop: Stop = { ...info, index, focus: null };
  const issues: Issue[] = [];
  if (info.tag === 'area') {
    stop.note = 'image map area, focus appearance not checked';
  } else if (!info.inViewport) {
    issues.push({ kind: 'focus-off-screen', level: 'error', wcag: '2.4.7', message: `Focused element is off screen: ${info.role || info.tag} "${info.name}"`, stop: stop.index, selector: info.selector });
  } else if (info.rect.width < 4 || info.rect.height < 4) {
    issues.push({
      kind: 'focus-off-screen',
      level: 'error',
      wcag: '2.4.7',
      message: `Focused element is too small to see (${Math.round(info.rect.width)}×${Math.round(info.rect.height)}px): ${info.role || info.tag} "${info.name}"`,
      stop: stop.index,
      selector: info.selector,
    });
  } else if (info.obscuredBy) {
    const file = `${prefix}${String(index).padStart(3, '0')}.png`;
    const shot = await shotAround(page, info.rect);
    if (shot) {
      await writeFile(join(outDir, file), shot);
      stop.screenshot = file;
    }
    issues.push({
      kind: 'focus-obscured',
      level: 'error',
      wcag: '2.4.11',
      message: `Focused ${info.role || info.tag} "${info.name}" is covered by ${info.obscuredBy}.`,
      stop: stop.index,
      selector: info.selector,
      screenshot: stop.screenshot,
    });
  } else {
    const focused = await shotAround(page, info.rect);
    await page.evaluate(() => ((window as unknown as { __dbLast?: HTMLElement }).__dbLast)?.blur());
    await page.waitForTimeout(150);
    const unfocused = await shotAround(page, info.rect);
    await page.evaluate(() => ((window as unknown as { __dbLast?: HTMLElement }).__dbLast)?.focus());
    await page.waitForTimeout(100);
    if (focused && unfocused) {
      stop.focus = compareFocus(focused, unfocused, info.perimeter, scale, info.rect);
      if (stop.focus.visibility !== 'visible') {
        const file = `${prefix}${String(index).padStart(3, '0')}.png`;
        const without = `${prefix}${String(index).padStart(3, '0')}-unfocused.png`;
        await writeFile(join(outDir, file), focused);
        await writeFile(join(outDir, without), unfocused);
        stop.screenshot = file;
        issues.push({
          kind: stop.focus.visibility === 'none' ? 'focus-not-visible' : 'focus-weak',
          level: stop.focus.visibility === 'none' ? 'error' : 'warning',
          wcag: stop.focus.visibility === 'none' ? '2.4.7' : '2.4.13',
          message:
            stop.focus.visibility === 'none'
              ? `No visible focus indicator on ${info.role || info.tag} "${info.name}".`
              : `Focus indicator on ${info.role || info.tag} "${info.name}" has little contrast.`,
          stop: stop.index,
          selector: info.selector,
          screenshot: file,
          screenshotUnfocused: without,
        });
      }
    }
  }

  if (NAMED_ROLES.has(info.role) && !info.name) {
    issues.push({ kind: 'no-name', level: 'error', wcag: '4.1.2', message: `${info.role} has no accessible name.`, stop: stop.index, selector: info.selector, screenshot: stop.screenshot });
  }
  return { stop, issues };
}

/**
 * After focus came back to an element it just left: presses the key a few more times and
 * says whether focus reaches anything outside the cycle. A real trap never lets go.
 */
export async function escapes(page: Page, key: 'Tab' | 'Shift+Tab', cycle: Set<number>): Promise<boolean> {
  for (let k = 0; k < 6; k++) {
    await page.keyboard.press(key);
    await page.waitForTimeout(100);
    const next = await evaluateSafe(page, describeActive);
    if (next.isBody || !cycle.has(next.id)) return true;
  }
  return false;
}

/**
 * Presses Shift+Tab from the end of the page until focus is back where it started.
 * Finds traps that only hold focus in one direction. Focus appearance is not checked
 * again; the walk forward has done that for every element.
 */
async function walkBackward(page: Page, maxStops: number, firstId: number, lastId: number) {
  // Start on the last element the walk forward reached. Pressing Shift+Tab from nowhere
  // lands in the browser's own controls when the window is visible.
  const started = await page.evaluate((id) => {
    const el = (window as unknown as { __dbEls?: Map<number, HTMLElement> }).__dbEls?.get(id);
    el?.focus();
    return !!el && document.activeElement === el;
  }, lastId);
  if (!started) return { stops: 0, endedBy: 'max-stops' as const };
  const seen: number[] = [lastId];
  const firstSeen = new Map<number, number>();
  let press = true;
  for (let i = 0; i < maxStops; i++) {
    if (press) {
      await page.keyboard.press('Shift+Tab');
      await page.waitForTimeout(100);
    }
    press = true;
    const info = await evaluateSafe(page, describeActive);
    if (info.tag === 'iframe') {
      // Counted as one stop, like the walk forward; its content is skipped.
      seen.push(info.id);
      for (let k = 0; k < 200; k++) {
        await page.keyboard.press('Shift+Tab');
        await page.waitForTimeout(50);
        if ((await evaluateSafe(page, () => document.activeElement?.tagName)) !== 'IFRAME') break;
      }
      await page.waitForTimeout(100);
      press = false;
      continue;
    }
    if (info.isBody || info.id === seen[0]) {
      return { stops: seen.length, endedBy: 'wrapped' as const };
    }
    if (info.id === firstId) {
      // Back at the first element of the walk forward: the start of the page.
      return { stops: seen.length + 1, endedBy: 'wrapped' as const };
    }
    const prev = firstSeen.get(info.id);
    if (prev !== undefined && seen.length - prev <= 5) {
      if (await escapes(page, 'Shift+Tab', new Set([...seen.slice(prev), info.id]))) {
        press = false;
        continue;
      }
      const trap: Issue = {
        kind: 'keyboard-trap',
        level: 'error',
        wcag: '2.1.2',
        message: `Going back with Shift+Tab, focus cycles between ${seen.length - prev} element(s) and never moves on.`,
        selector: info.selector,
      };
      return { stops: seen.length, endedBy: 'trap' as const, trap };
    }
    if (prev === undefined) firstSeen.set(info.id, seen.length);
    seen.push(info.id);
  }
  return { stops: seen.length, endedBy: 'max-stops' as const };
}
