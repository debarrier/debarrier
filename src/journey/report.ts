import { CHECKS, esc, STYLE } from '../tab-walk/report-html.js';
import type { JourneyResult, StepResult, StuckKind } from './run.js';

const STUCK: Record<StuckKind, { title: string; page: string }> = {
  'not-reachable': { title: 'Not reachable with Tab', page: 'checks/not-reachable' },
  'keyboard-trap': { title: 'Keyboard trap', page: 'checks/keyboard-trap' },
  'no-effect': { title: 'The key did nothing', page: 'journeys#the-key-did-nothing' },
  'not-found': { title: 'Not found', page: 'journeys#not-found' },
};

const STATUS: Record<StepResult['status'], string> = { passed: 'done', stuck: 'stuck', 'not-run': 'not run' };

export function summary(r: JourneyResult): string {
  const stuck = r.steps.find((s) => s.status === 'stuck');
  const issues = r.steps.reduce((n, s) => n + s.issues.length, 0);
  const head = stuck ? `Stuck at step ${stuck.index} of ${r.steps.length}` : `Completed all ${r.steps.length} steps`;
  return `${head}, ${issues} ${issues === 1 ? 'issue' : 'issues'} on the way`;
}

const md = (s: string) => s.replace(/\|/g, '\\|');

export function journeyMarkdown(r: JourneyResult): string {
  const lines = [`# Journey: ${r.name}`, '', `${summary(r)}.`, ''];
  if (r.viewport) lines.push(`Viewport ${r.viewport.width}×${r.viewport.height}. Last address: ${r.url}`, '');
  lines.push('| Step | | Tab presses | Result |', '| --- | --- | --- | --- |');
  for (const s of r.steps) {
    const result = s.stuck ? `**${STUCK[s.stuck.kind].title}**${s.stuck.wcag ? ` (WCAG ${s.stuck.wcag})` : ''}: ${md(s.stuck.message)}` : STATUS[s.status];
    lines.push(`| ${s.index} | ${md(s.label)} | ${s.status === 'not-run' ? '' : s.presses} | ${result} |`);
  }
  const issues = r.steps.flatMap((s) => s.issues.map((i) => ({ step: s.index, i })));
  if (issues.length) {
    lines.push('', '## Issues on the way', '', '| Step | Level | Issue | WCAG | Details |', '| --- | --- | --- | --- | --- |');
    for (const { step, i } of issues) lines.push(`| ${step} | ${i.level} | ${CHECKS[i.kind].title} | ${i.wcag} | ${md(i.message)} |`);
  }
  lines.push('');
  return lines.join('\n');
}

const JOURNEY_STYLE = `
ol.steps{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:12px}
.step{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:16px;display:flex;flex-direction:column;gap:8px;min-width:0}
.step.not-run{opacity:.7}
.step h3{margin:0;font-size:17px;display:flex;flex-wrap:wrap;align-items:baseline;gap:8px}
.step p{margin:0}
.why{border-left:4px solid var(--err);padding:4px 0 4px 12px;display:flex;flex-direction:column;gap:6px}
.step ul{margin:0;padding-left:20px}
`;

/** One self-contained HTML file; screenshots are read through `readImage` and embedded. */
export async function journeyHtml(r: JourneyResult, readImage: (name: string) => Promise<Buffer | null>, opts: { version?: string; date?: Date } = {}): Promise<string> {
  const date = (opts.date ?? new Date()).toISOString().slice(0, 16).replace('T', ' ');
  const img = async (name: string | undefined, alt: string, caption: string) => {
    if (!name) return '';
    const data = await readImage(name);
    if (!data) return '';
    return `<figure><img src="data:image/png;base64,${data.toString('base64')}" alt="${esc(alt)}"><figcaption>${esc(caption)}</figcaption></figure>`;
  };

  const items: string[] = [];
  for (const s of r.steps) {
    const pill = s.status === 'passed' ? 'ok' : s.status === 'stuck' ? 'error' : '';
    const parts = [`<h3><span class="pill ${pill}">${STATUS[s.status]}</span> ${s.index}. ${esc(s.label)}</h3>`];
    if (s.status !== 'not-run' && s.landedOn) {
      parts.push(`<p>Reached ${esc(s.landedOn.role)} "${esc(s.landedOn.name)}" after ${s.presses} Tab ${s.presses === 1 ? 'press' : 'presses'}.</p>`);
    } else if (s.status !== 'not-run' && s.presses) {
      parts.push(`<p>${s.presses} Tab presses.</p>`);
    }
    if (s.stuck) {
      const k = STUCK[s.stuck.kind];
      parts.push(`<div class="why"><p><strong>${esc(k.title)}.</strong> ${esc(s.stuck.message)}</p>
${s.stuck.selector ? `<p>Element: <code>${esc(s.stuck.selector)}</code></p>` : ''}
<p>${s.stuck.wcag ? `WCAG ${esc(s.stuck.wcag)}. ` : ''}<a href="https://debarrier.dev/${k.page}">More about this: ${esc(k.title)}</a></p>
${await img(s.stuck.screenshot, 'The page when the journey got stuck', 'The page when the journey got stuck.')}</div>`);
    }
    if (s.issues.length) {
      const li: string[] = [];
      for (const i of s.issues) {
        li.push(`<li><span class="pill ${i.level}">${i.level}</span> ${esc(i.message)} WCAG ${esc(i.wcag)}. <a href="https://debarrier.dev/checks/${CHECKS[i.kind].page}">How to fix: ${esc(CHECKS[i.kind].title)}</a>${await img(i.screenshot, 'Screenshot of the element with focus', 'The element with focus, with 8px around it.')}</li>`);
      }
      parts.push(`<ul>${li.join('')}</ul>`);
    }
    items.push(`<li class="step ${s.status}" id="step-${s.index}">${parts.join('\n')}</li>`);
  }

  const done = r.steps.every((s) => s.status === 'passed');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Journey report: ${esc(r.name)}</title>
<style>${STYLE}${JOURNEY_STYLE}</style>
</head>
<body>
<main>
<h1>Journey: ${esc(r.name)}</h1>
<p class="url">${esc(r.url)}</p>
<ul class="counts" aria-label="Summary"><li><span class="pill ${done ? 'ok' : 'error'}">${esc(summary(r))}</span></li></ul>
<p class="meta">Played with the keyboard only.${r.viewport ? ` Viewport ${r.viewport.width}×${r.viewport.height}.` : ''} ${date} UTC.</p>
<h2>Steps</h2>
<ol class="steps">
${items.join('\n')}
</ol>
<footer>Made with <a href="https://debarrier.dev">debarrier</a>${opts.version ? ` ${esc(opts.version)}` : ''}. A journey checks one way through a task; other ways through it are not checked.</footer>
</main>
</body>
</html>
`;
}
