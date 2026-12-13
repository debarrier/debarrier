import type { Page } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describeActive, type StopInfo } from '../tab-walk/page-scripts.js';
import { checkStop, escapes, evaluateSafe, waitForScroll, type Issue } from '../tab-walk/walk.js';
import { describeStep, type Expectation, type Journey, type Step, type Target } from './format.js';

export type StuckKind = 'not-reachable' | 'keyboard-trap' | 'no-effect' | 'not-found';

export interface StepResult {
  /** Counted from 1, as in the journey file. */
  index: number;
  label: string;
  status: 'passed' | 'stuck' | 'not-run';
  /** Tab presses it took to reach the element. */
  presses: number;
  landedOn?: { role: string; name: string; selector: string };
  stuck?: { kind: StuckKind; wcag?: string; message: string; selector?: string; screenshot?: string };
  /** Tab-walk checks on the element the step reached. They do not stop the journey. */
  issues: Issue[];
}

export interface JourneyResult {
  name: string;
  url: string;
  viewport?: { width: number; height: number };
  completed: boolean;
  steps: StepResult[];
}

const ARROW_ROLES = new Set(['radio', 'tab', 'menuitem', 'menuitemradio', 'menuitemcheckbox', 'option', 'treeitem', 'gridcell']);

const norm = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase();

/** Same rule as a screen reader search: the role is equal and the name contains the text. */
export function matches(info: Pick<StopInfo, 'role' | 'name'>, t: Target): boolean {
  return info.role === t.role && norm(info.name).includes(norm(t.name));
}

const label = (i: Pick<StopInfo, 'role' | 'tag' | 'name'>) => `${i.role || i.tag} "${i.name}"`;

type TabResult =
  | { ok: true; info: StopInfo; presses: number }
  | { ok: false; why: 'trap'; presses: number; cycle: StopInfo[] }
  | { ok: false; why: 'wrapped' | 'max'; presses: number };

/** Presses Tab until the target has focus, focus comes back round, or a trap holds it. */
async function tabTo(page: Page, t: Target, max: number): Promise<TabResult> {
  let info = await evaluateSafe(page, describeActive);
  if (matches(info, t)) return { ok: true, info, presses: 0 };
  const seen: StopInfo[] = info.isBody ? [] : [info];
  const firstSeen = new Map<number, number>(seen.map((s, i) => [s.id, i]));
  let presses = 0;
  let press = true;
  while (presses < max) {
    if (press) {
      await page.keyboard.press('Tab');
      await page.waitForTimeout(100);
      presses++;
    }
    press = true;
    info = await evaluateSafe(page, describeActive);
    if (matches(info, t)) return { ok: true, info, presses };

    if (info.tag === 'iframe') {
      // The frame's content is not searched; Tab through it, as tab-walk does.
      for (let k = 0; k < 200 && presses < max; k++) {
        await page.keyboard.press('Tab');
        await page.waitForTimeout(50);
        presses++;
        if ((await evaluateSafe(page, () => document.activeElement?.tagName)) !== 'IFRAME') break;
      }
      press = false;
      continue;
    }

    const prev = firstSeen.get(info.id);
    if (prev !== undefined) {
      if (!info.isBody && seen.length - prev <= 5) {
        const cycle = seen.slice(prev);
        if (await escapes(page, 'Tab', new Set(cycle.map((s) => s.id)))) {
          press = false;
          continue;
        }
        return { ok: false, why: 'trap', presses, cycle };
      }
      return { ok: false, why: 'wrapped', presses };
    }
    firstSeen.set(info.id, seen.length);
    seen.push(info);
  }
  return { ok: false, why: 'max', presses };
}

async function expectationMet(page: Page, e: Expectation): Promise<boolean> {
  if (e.url && !page.url().includes(e.url)) return false;
  if (e.text && !(await page.getByText(e.text).first().isVisible().catch(() => false))) return false;
  if (e.role && e.name) {
    const loc = page.getByRole(e.role as Parameters<Page['getByRole']>[0], { name: e.name });
    if (!(await loc.first().isVisible().catch(() => false))) return false;
  }
  return true;
}

async function waitFor(page: Page, e: Expectation, ms: number): Promise<boolean> {
  const end = Date.now() + ms;
  for (;;) {
    if (await expectationMet(page, e).catch(() => false)) return true;
    if (Date.now() > end) return false;
    await page.waitForTimeout(200);
  }
}

function describeExpectation(e: Expectation): string {
  return [e.text && `the text "${e.text}"`, e.role && `${e.role} "${e.name}"`, e.url && `an address with "${e.url}"`].filter(Boolean).join(' and ');
}

/** Plays a journey with the keyboard only and stops at the first step a keyboard user cannot finish. */
export async function runJourney(page: Page, journey: Journey, opts: { outDir: string; maxPresses?: number; expectTimeout?: number }): Promise<JourneyResult> {
  await mkdir(opts.outDir, { recursive: true });
  const scale = await page.evaluate(() => devicePixelRatio);
  const steps: StepResult[] = journey.steps.map((s, i) => ({ index: i + 1, label: describeStep(s), status: 'not-run', presses: 0, issues: [] }));

  const screenshot = async (r: StepResult) => {
    const file = `stuck-${String(r.index).padStart(2, '0')}.png`;
    // The part of the page around the element that has focus, or the whole window.
    const vp = page.viewportSize();
    const at = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const r = el.getBoundingClientRect();
      return r.bottom > 0 && r.top < innerHeight ? { top: r.top, bottom: r.bottom } : null;
    });
    const clip = vp && at ? { x: 0, y: Math.max(0, at.top - 240), width: vp.width, height: 0 } : undefined;
    if (clip && vp && at) clip.height = Math.min(vp.height, at.bottom + 240) - clip.y;
    await writeFile(join(opts.outDir, file), await page.screenshot({ animations: 'disabled', caret: 'hide', clip }));
    return file;
  };

  for (const [i, step] of journey.steps.entries()) {
    const r = steps[i];
    const stuck = await runStep(page, step, r, opts, scale);
    if (stuck) {
      r.status = 'stuck';
      r.stuck = { ...stuck, screenshot: await screenshot(r) };
      return { name: journey.name, url: page.url(), viewport: page.viewportSize() ?? undefined, completed: false, steps };
    }
    r.status = 'passed';
  }
  return { name: journey.name, url: page.url(), viewport: page.viewportSize() ?? undefined, completed: true, steps };
}

async function runStep(page: Page, step: Step, r: StepResult, opts: { outDir: string; maxPresses?: number; expectTimeout?: number }, scale: number): Promise<StepResult['stuck'] | undefined> {
  if (step.focus) {
    const t = step.focus;
    const res = await tabTo(page, t, opts.maxPresses ?? 200);
    r.presses = res.presses;
    if (!res.ok) {
      const el = page.getByRole(t.role as Parameters<Page['getByRole']>[0], { name: t.name }).first();
      const onPage = await el.isVisible().catch(() => false);
      // An element that can never take focus is the real reason, even when a trap comes first.
      const focusable = onPage && (await el.evaluate((e) => (e as HTMLElement).tabIndex >= 0 && !(e as HTMLButtonElement).disabled).catch(() => true));
      if (onPage && !focusable) {
        return {
          kind: 'not-reachable',
          wcag: '2.1.1',
          message: `${t.role} "${t.name}" is on the page, but it cannot take keyboard focus at all. A mouse user can use it; a keyboard user cannot.`,
        };
      }
      if (res.why === 'trap') {
        return {
          kind: 'keyboard-trap',
          wcag: '2.1.2',
          message: `Focus is stuck between ${res.cycle.map(label).join(' and ')} and never reaches ${t.role} "${t.name}".`,
          selector: res.cycle[0]?.selector,
        };
      }
      if (onPage && ARROW_ROLES.has(t.role)) {
        // In a radio group, tab list or menu, Tab reaches one item and the arrow keys the rest.
        return {
          kind: 'not-found',
          message: `${t.role} "${t.name}" is not in the Tab order. In a group, Tab reaches one ${t.role} and the arrow keys reach the others: Tab to the group, then add a step with press: ArrowDown or ArrowRight.`,
        };
      }
      if (onPage) {
        return {
          kind: 'not-reachable',
          wcag: '2.1.1',
          message: `${t.role} "${t.name}" is on the page, but Tab never reaches it${res.why === 'max' ? ` within ${res.presses} presses` : ''}.`,
        };
      }
      return { kind: 'not-found', message: `There is no visible ${t.role} "${t.name}" on the page. The page may have changed, or an earlier step did not do what it should.` };
    }
    r.landedOn = { role: res.info.role, name: res.info.name, selector: res.info.selector };
    await waitForScroll(page);
    const settled = await evaluateSafe(page, describeActive);
    const { issues } = await checkStop(page, settled, r.index, opts.outDir, scale, 'step-');
    r.issues = issues;
  }

  const on = r.landedOn ? ` on ${r.landedOn.role} "${r.landedOn.name}"` : '';

  if (step.type) {
    const before = await page.evaluate(() => (document.activeElement as HTMLInputElement | null)?.value);
    await page.keyboard.type(step.type, { delay: 20 });
    await page.waitForTimeout(100);
    const after = await page.evaluate(() => (document.activeElement as HTMLInputElement | null)?.value);
    if (typeof after === 'string' && after === before) {
      return { kind: 'no-effect', wcag: '2.1.1', message: `Typing "${step.type}"${on} did not change its value.`, selector: r.landedOn?.selector };
    }
  }

  // Whether the key changed anything: a new address, a new document, or a change in this one.
  let changed: () => Promise<{ any: boolean; url: string }> = async () => ({ any: false, url: page.url() });
  if (step.press) {
    const before = page.url();
    await page
      .evaluate(() => {
        const w = window as unknown as { __dbMut?: number };
        w.__dbMut = 0;
        new MutationObserver((m) => (w.__dbMut! += m.length)).observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
      })
      .catch(() => {});
    await page.keyboard.press(step.press);
    await page.waitForTimeout(300);
    await page.waitForLoadState('load').catch(() => {});
    changed = async () => {
      const url = page.url();
      const mutations = await page.evaluate(() => (window as unknown as { __dbMut?: number }).__dbMut).catch(() => undefined);
      // A new document has no counter: the key loaded a page.
      return { any: url !== before || mutations === undefined || mutations > 0, url };
    };
  }

  if (step.expect) {
    if (!(await waitFor(page, step.expect, opts.expectTimeout ?? 5000))) {
      const what = describeExpectation(step.expect);
      const c = await changed();
      if (step.press && !c.any) {
        return {
          kind: 'no-effect',
          wcag: '2.1.1',
          message: `Pressing ${step.press}${on} changed nothing on the page, and ${what} did not appear. If a click does it, the control only answers the mouse.`,
          selector: r.landedOn?.selector,
        };
      }
      if (step.press) {
        return { kind: 'not-found', message: `Pressing ${step.press}${on} changed the page (now at ${c.url}), but ${what} did not appear. Check this step against the page.` };
      }
      return { kind: 'not-found', message: `Expected ${what}, but it did not appear.` };
    }
  }
  return undefined;
}
