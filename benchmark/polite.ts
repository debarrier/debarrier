// The rules every benchmark script keeps when it visits a site: who it says it is, robots.txt, and
// at most one visit per site in each gap. Shared by run.ts and sample.ts.

import { allowed, robotsFromResponse } from './robots.ts';

export const AGENT = 'debarrier-benchmark (+https://debarrier.dev/benchmark)';

// Page titles that mean a bot check or an error page answered instead of the site.
export const BLOCK_TITLES = /just a moment|attention required|access denied|verifying|checking your browser|security check|are you a robot|captcha|request rejected|forbidden|not allowed/i;

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// robots.txt is asked for with the same user agent the pages are loaded with: some sites answer a
// bare crawler name with 403 but serve the file to a browser that names itself. useAgent sets it.
let fetchAgent = AGENT;
export function useAgent(ua: string) {
  fetchAgent = ua;
}

const robotsCache = new Map<string, { rules: ReturnType<typeof robotsFromResponse>; status: number | null }>();
/** Whether robots.txt lets us load this page; a reason when it does not. */
export async function robotsCheck(url: string): Promise<{ ok: boolean; note: string }> {
  const u = new URL(url);
  if (!/^https?:$/.test(u.protocol)) return { ok: true, note: '' };
  if (!robotsCache.has(u.origin)) {
    let status: number | null = null;
    let text = '';
    try {
      const r = await fetch(`${u.origin}/robots.txt`, { headers: { 'user-agent': fetchAgent }, signal: AbortSignal.timeout(15000) });
      status = r.status;
      text = await r.text();
    } catch {
      status = null;
    }
    robotsCache.set(u.origin, { rules: robotsFromResponse(status, text, AGENT), status });
  }
  const { rules, status } = robotsCache.get(u.origin)!;
  if (rules === 'none') return { ok: true, note: '' };
  if (rules === 'unreadable') {
    return { ok: false, note: status === null ? 'the site did not answer, so it is skipped' : `robots.txt answered HTTP ${status}, so the site is skipped` };
  }
  return allowed(rules, u.pathname + u.search) ? { ok: true, note: '' } : { ok: false, note: 'robots.txt disallows this page' };
}

const lastVisit = new Map<string, number>();
/** Waits until the gap since the last visit to this site has passed. */
export async function politeWait(url: string, gapMs: number) {
  const host = new URL(url).host;
  const wait = (lastVisit.get(host) ?? 0) + gapMs - Date.now();
  if (wait > 0) await sleep(wait);
  lastVisit.set(host, Date.now());
}
