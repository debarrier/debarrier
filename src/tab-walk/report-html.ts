import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { WalkResult } from './walk.js';

export const CHECKS: Record<string, { title: string; page: string }> = {
  'no-name': { title: 'No accessible name', page: 'no-name' },
  'focus-not-visible': { title: 'Focus not visible', page: 'focus-visible' },
  'focus-weak': { title: 'Weak focus indicator', page: 'focus-visible' },
  'focus-off-screen': { title: 'Focus off screen', page: 'focus-off-screen' },
  'focus-obscured': { title: 'Focus obscured', page: 'focus-obscured' },
  'keyboard-trap': { title: 'Keyboard trap', page: 'keyboard-trap' },
  'not-reachable': { title: 'Not reachable with Tab', page: 'not-reachable' },
};

const ENDED: Record<WalkResult['endedBy'], string> = {
  wrapped: 'focus came back to the start',
  'max-stops': 'the stop limit was reached',
  trap: 'focus got stuck',
};

export const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const STYLE = `
:root{color-scheme:light dark;--bg:#FAFAF7;--card:#fff;--ink:#17191C;--muted:#4B5058;--line:#E3E3DE;--soft:#F4F4F0;--link:#1D4ED8;--err-bg:#FDE8E8;--err:#9B1C1C;--warn-bg:#FEF3C7;--warn:#78350F;--ok-bg:#DCFCE7;--ok:#14532D}
@media (prefers-color-scheme:dark){:root{--bg:#131517;--card:#1A1D20;--ink:#EDEDEA;--muted:#B5B9BF;--line:#2C3035;--soft:#1F2226;--link:#8FB0FF;--err-bg:#4A1D1D;--err:#FFD4D4;--warn-bg:#4A3A12;--warn:#FFE7A8;--ok-bg:#153A24;--ok:#C7F5D6}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:960px;margin:0 auto;padding:32px 20px 64px;min-width:0}
a{color:var(--link)}
:focus-visible{outline:3px solid var(--link);outline-offset:2px;border-radius:4px}
h1{font-size:clamp(24px,4vw,32px);line-height:1.2;margin:0 0 4px}
h2{font-size:22px;margin:40px 0 12px}
.url{margin:0 0 16px;overflow-wrap:anywhere;color:var(--muted)}
.counts{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 8px;padding:0;list-style:none}
.pill{display:inline-block;padding:2px 10px;border-radius:999px;font-size:14px;font-weight:600;background:var(--soft)}
.pill.error{background:var(--err-bg);color:var(--err)}
.pill.warning{background:var(--warn-bg);color:var(--warn)}
.pill.ok{background:var(--ok-bg);color:var(--ok)}
.meta{color:var(--muted);font-size:14px;margin:0}
ol.issues{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:12px}
.issue{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:16px;display:flex;flex-direction:column;gap:8px;min-width:0}
.issue h3{margin:0;font-size:17px;display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.issue p{margin:0}
code{font:14px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;background:var(--soft);padding:1px 5px;border-radius:4px;overflow-wrap:anywhere}
figure{margin:4px 0 0}
figure img{max-width:100%;height:auto;border:1px solid var(--line);border-radius:6px;background:#fff}
figcaption{font-size:13px;color:var(--muted)}
.pair{display:flex;flex-wrap:wrap;gap:12px}
.pair figure{min-width:0}
.table{overflow-x:auto;border:1px solid var(--line);border-radius:10px;background:var(--card)}
table{border-collapse:collapse;width:100%;font-size:15px}
th,td{text-align:left;padding:8px 12px;border-bottom:1px solid var(--line);vertical-align:top}
thead th{background:var(--soft);font-size:13px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted)}
tbody tr:last-child td,tbody tr:last-child th{border-bottom:0}
td.name{overflow-wrap:anywhere}
.flag{color:var(--err);font-weight:600}
footer{margin-top:40px;font-size:14px;color:var(--muted)}
`;

/** Builds a single HTML file. Screenshots are read through `readImage` and embedded. */
export async function toHtml(
  r: WalkResult,
  readImage: (name: string) => Promise<Buffer | null>,
  opts: { version?: string; date?: Date } = {},
): Promise<string> {
  const errors = r.issues.filter((i) => i.level === 'error').length;
  const warnings = r.issues.length - errors;
  const flagged = new Set(r.issues.map((i) => i.stop).filter((s) => s !== undefined));
  const date = (opts.date ?? new Date()).toISOString().slice(0, 16).replace('T', ' ');

  const issues: string[] = [];
  for (const [n, i] of r.issues.entries()) {
    const check = CHECKS[i.kind];
    let figure = '';
    if (i.screenshot) {
      const img = await readImage(i.screenshot);
      if (img) {
        figure = `<figure><img src="data:image/png;base64,${img.toString('base64')}" alt="Screenshot of the element with focus"><figcaption>The element with focus, with 8px around it${i.stop !== undefined ? `, stop ${i.stop}` : ''}.</figcaption></figure>`;
      }
    }
    if (figure && i.screenshotUnfocused) {
      const img = await readImage(i.screenshotUnfocused);
      if (img) {
        figure = `<div class="pair">${figure}<figure><img src="data:image/png;base64,${img.toString('base64')}" alt="Screenshot of the same element without focus"><figcaption>The same element without focus, to compare.</figcaption></figure></div>`;
      }
    }
    issues.push(`<li class="issue" id="issue-${n + 1}">
<h3><span class="pill ${i.level}">${i.level}</span> ${esc(check.title)}</h3>
<p>${esc(i.message)}</p>
${i.selector ? `<p>Element: <code>${esc(i.selector)}</code></p>` : ''}
<p>WCAG ${esc(i.wcag)}. <a href="https://debarrier.dev/checks/${check.page}">How to fix: ${esc(check.title)}</a></p>
${figure}
</li>`);
  }

  const rows = r.stops.map((s) => {
    const focus = s.note ?? s.focus?.visibility ?? (s.inViewport ? '' : 'off screen');
    const name = s.name ? esc(s.name) : '<span class="flag">no name</span>';
    return `<tr><th scope="row">${s.index}${flagged.has(s.index) ? ' <span class="flag" aria-label="has an issue">!</span>' : ''}</th><td>${esc(s.role || s.tag)}</td><td class="name">${name}</td><td>${esc(focus)}</td></tr>`;
  });

  const summary = r.issues.length
    ? `<li><span class="pill error">${errors} ${errors === 1 ? 'error' : 'errors'}</span></li><li><span class="pill warning">${warnings} ${warnings === 1 ? 'warning' : 'warnings'}</span></li>`
    : `<li><span class="pill ok">No issues found</span></li>`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>tab-walk report: ${esc(r.url)}</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<h1>tab-walk report</h1>
<p class="url">${esc(r.url)}</p>
<ul class="counts" aria-label="Summary">${summary}<li><span class="pill">${r.stops.length} tab stops</span></li></ul>
<p class="meta">${r.viewport ? `Viewport ${r.viewport.width}×${r.viewport.height}. ` : ''}The walk ended because ${ENDED[r.endedBy]}. ${r.backward ? `Walking back with Shift+Tab: ${r.backward.stops} stops, ended because ${ENDED[r.backward.endedBy]}.` : 'No walk back with Shift+Tab, because the walk forward did not come back to the start.'} ${date} UTC.</p>
${r.issues.length ? `<h2>Issues</h2>\n<ol class="issues">\n${issues.join('\n')}\n</ol>` : ''}
<h2>Tab order</h2>
<div class="table" role="region" aria-label="Tab order" tabindex="0">
<table>
<thead><tr><th scope="col">Stop</th><th scope="col">Role</th><th scope="col">Name</th><th scope="col">Focus</th></tr></thead>
<tbody>
${rows.join('\n')}
</tbody>
</table>
</div>
<footer>Made with <a href="https://debarrier.dev">debarrier</a>${opts.version ? ` ${esc(opts.version)}` : ''}. Automated checks find some barriers, not all of them; a page without issues here can still be hard to use.</footer>
</main>
</body>
</html>
`;
}

export function readFrom(dir: string) {
  return async (name: string) => readFile(join(dir, name)).catch(() => null);
}
