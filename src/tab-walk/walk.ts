import type { Page } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { compareFocus, type FocusDiff } from './focus-diff.js';
import { describeActive, findUnreachable, type Candidate, type StopInfo } from './page-scripts.js';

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
}

export interface WalkResult {
  url: string;
  stops: Stop[];
  issues: Issue[];
  endedBy: 'wrapped' | 'max-stops' | 'trap';
}

const PAD = 8;

async function evaluateSafe<T>(page: Page, fn: () => T): Promise<T> {
  try {
    return await page.evaluate(fn);
  } catch (err) {
    if (!String(err).includes('Execution context was destroyed')) throw err;
    await page.waitForLoadState('load');
    return await page.evaluate(fn);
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

    const stop: Stop = { ...info, index: stops.length, focus: null };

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
      const file = `stop-${String(stop.index).padStart(3, '0')}.png`;
      const shot = await shotAround(page, info.rect);
      if (shot) {
        await writeFile(join(opts.outDir, file), shot);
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
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await page.waitForTimeout(150);
      const unfocused = await shotAround(page, info.rect);
      await page.evaluate(() => ((window as unknown as { __dbLast?: HTMLElement }).__dbLast)?.focus());
      await page.waitForTimeout(100);
      if (focused && unfocused) {
        stop.focus = compareFocus(focused, unfocused, info.perimeter, scale);
        if (stop.focus.visibility !== 'visible') {
          const file = `stop-${String(stop.index).padStart(3, '0')}.png`;
          await writeFile(join(opts.outDir, file), focused);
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
          });
        }
      }
    }

    if (NAMED_ROLES.has(info.role) && !info.name) {
      issues.push({ kind: 'no-name', level: 'error', wcag: '4.1.2', message: `${info.role} has no accessible name.`, stop: stop.index, selector: info.selector });
    }

    stops.push(stop);
  }

  const unreachable: Candidate[] = await page.evaluate(findUnreachable);
  for (const c of unreachable) {
    issues.push({ kind: 'not-reachable', level: 'error', wcag: '2.1.1', message: `${c.tag}${c.role ? `[role=${c.role}]` : ''} "${c.name}": ${c.reason}.` });
  }

  return { url: page.url(), stops, issues, endedBy };
}
