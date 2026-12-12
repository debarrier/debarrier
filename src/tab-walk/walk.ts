import type { Page } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { compareFocus, type FocusDiff } from './focus-diff.js';
import { describeActive, findUnreachable, type Candidate, type StopInfo } from './page-scripts.js';

export interface Stop extends StopInfo {
  index: number;
  focus: FocusDiff | null;
  screenshot?: string;
}

export type IssueKind = 'no-name' | 'focus-not-visible' | 'focus-weak' | 'focus-off-screen' | 'keyboard-trap' | 'not-reachable';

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

  for (let i = 0; i < opts.maxStops; i++) {
    await page.keyboard.press('Tab');
    await page.waitForTimeout(150);
    const info = await page.evaluate(describeActive);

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

    if (!info.inViewport) {
      issues.push({ kind: 'focus-off-screen', level: 'error', wcag: '2.4.7', message: `Focused element is off screen: ${info.role || info.tag} "${info.name}"`, stop: stop.index, selector: info.selector });
    } else {
      const focused = await shotAround(page, info.rect);
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await page.waitForTimeout(150);
      const unfocused = await shotAround(page, info.rect);
      await page.evaluate((sel) => (document.querySelector(sel) as HTMLElement | null)?.focus(), info.selector);
      await page.waitForTimeout(100);
      if (focused && unfocused) {
        stop.focus = compareFocus(focused, unfocused, info.rect.width, info.rect.height, scale);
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
