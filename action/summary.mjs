// Turns report.json files into the job summary (Markdown) or into step outputs (--counts).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const counts = args[0] === '--counts';
const dirs = counts ? args.slice(1) : args;

const reports = dirs
  .filter((d) => existsSync(join(d, 'report.json')))
  .map((d) => JSON.parse(readFileSync(join(d, 'report.json'), 'utf8')));

const errors = reports.reduce((n, r) => n + r.issues.filter((i) => i.level === 'error').length, 0);
const warnings = reports.reduce((n, r) => n + r.issues.filter((i) => i.level === 'warning').length, 0);

if (counts) {
  console.log(`errors=${errors}\nwarnings=${warnings}`);
  process.exit(0);
}

const cell = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
const lines = ['## debarrier tab-walk', '', `${errors} errors, ${warnings} warnings on ${reports.length} ${reports.length === 1 ? 'page' : 'pages'}.`, ''];
for (const r of reports) {
  const e = r.issues.filter((i) => i.level === 'error').length;
  const size = r.viewport ? ` (${r.viewport.width}×${r.viewport.height})` : '';
  lines.push(`### ${cell(r.url)}${size}`, '', `${r.stops.length} tab stops, ${e} errors, ${r.issues.length - e} warnings.`, '');
  if (r.issues.length) {
    lines.push('| Level | WCAG | Issue | Element |', '| --- | --- | --- | --- |');
    for (const i of r.issues) lines.push(`| ${i.level} | ${i.wcag} | ${cell(i.message)} | ${i.selector ? '`' + cell(i.selector) + '`' : ''} |`);
    lines.push('');
  }
}
lines.push('The full reports, with screenshots, are in this run\'s artifacts. Open `report.html`.', '');
console.log(lines.join('\n'));
