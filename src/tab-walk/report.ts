import type { WalkResult } from './walk.js';

const TITLES: Record<string, string> = {
  'no-name': 'No accessible name',
  'focus-not-visible': 'Focus not visible',
  'focus-weak': 'Weak focus indicator',
  'focus-off-screen': 'Focus off screen',
  'focus-obscured': 'Focus obscured',
  'keyboard-trap': 'Keyboard trap',
  'not-reachable': 'Not reachable with Tab',
};

const esc = (s: string) => s.replace(/\|/g, '\\|');

export function toMarkdown(r: WalkResult): string {
  const lines: string[] = [];
  lines.push(`# tab-walk: ${r.url}`, '');
  const errors = r.issues.filter((i) => i.level === 'error').length;
  lines.push(`${r.stops.length} tab stops, ${errors} errors, ${r.issues.length - errors} warnings, ended by: ${r.endedBy}.`, '');
  const facts: string[] = [];
  if (r.viewport) facts.push(`Viewport ${r.viewport.width}×${r.viewport.height}.`);
  facts.push(r.backward ? `Walk back with Shift+Tab: ${r.backward.stops} stops, ended by: ${r.backward.endedBy}.` : 'No walk back with Shift+Tab: the walk forward did not come back to the start.');
  lines.push(facts.join(' '), '');
  if (r.issues.length) {
    lines.push('## Issues', '', '| # | Level | Issue | WCAG | Details | Element | Screenshot |', '| --- | --- | --- | --- | --- | --- | --- |');
    r.issues.forEach((i, n) => {
      lines.push(`| ${n + 1} | ${i.level} | ${TITLES[i.kind]} | ${i.wcag} | ${esc(i.message)} | ${i.selector ? '`' + esc(i.selector) + '`' : ''} | ${i.screenshot ? `![](${i.screenshot})` : ''} |`);
    });
    lines.push('');
  }
  lines.push('## Tab order', '', '| Stop | Role | Name | Focus |', '| --- | --- | --- | --- |');
  for (const s of r.stops) {
    lines.push(`| ${s.index} | ${s.role || s.tag} | ${esc(s.name) || '—'} | ${s.note ?? s.focus?.visibility ?? (s.inViewport ? '' : 'off screen')} |`);
  }
  lines.push('');
  return lines.join('\n');
}
