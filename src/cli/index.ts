#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium, type Browser } from 'playwright';
import { tabWalk } from '../tab-walk/walk.js';
import { toMarkdown } from '../tab-walk/report.js';
import { readFrom, toHtml } from '../tab-walk/report-html.js';

const usage = `Usage: debarrier tab-walk <url> [options]

Presses Tab through a page and reports elements without an accessible name,
missing or weak focus indicators, keyboard traps and controls Tab cannot reach.

Options:
  --out <dir>      where to write report.html, report.md, report.json and screenshots
                   (default: debarrier-report)
  --max <n>        maximum tab stops (default: 200)
  --width <px>     viewport width (default: 1280)
  --height <px>    viewport height (default: 900)
  --phone          walk the page again at 390x844, report in <out>/phone
  --cdp <url>      connect to a running Chrome instead of launching one
  --headed         show the browser window`;

async function version(): Promise<string> {
  const pkg = fileURLToPath(new URL('../../package.json', import.meta.url));
  return JSON.parse(await readFile(pkg, 'utf8')).version;
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: 'string', default: 'debarrier-report' },
      max: { type: 'string', default: '200' },
      width: { type: 'string', default: '1280' },
      height: { type: 'string', default: '900' },
      phone: { type: 'boolean', default: false },
      cdp: { type: 'string' },
      headed: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });

  const [command, url] = positionals;
  if (values.help || command !== 'tab-walk' || !url) {
    console.log(usage);
    process.exit(values.help ? 0 : 1);
  }

  let browser: Browser;
  if (values.cdp) browser = await chromium.connectOverCDP(values.cdp);
  else browser = await chromium.launch({ headless: !values.headed });

  const context = values.cdp ? browser.contexts()[0] : await browser.newContext();
  const target = /^[a-z]+:\/\//i.test(url) ? url : pathToFileURL(resolve(url)).href;
  const ver = await version();
  const runs: { width: number; height: number; out: string }[] = [
    { width: Number(values.width), height: Number(values.height), out: values.out! },
  ];
  if (values.phone) runs.push({ width: 390, height: 844, out: join(values.out!, 'phone') });

  let failed = false;
  try {
    for (const run of runs) {
      const page = await context.newPage();
      try {
        await page.setViewportSize({ width: run.width, height: run.height });
        await page.goto(target, { waitUntil: 'load' });
        await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
        await page.waitForTimeout(1000);
        const result = await tabWalk(page, { maxStops: Number(values.max), outDir: run.out });
        await writeFile(join(run.out, 'report.json'), JSON.stringify(result, null, 2));
        await writeFile(join(run.out, 'report.md'), toMarkdown(result));
        await writeFile(join(run.out, 'report.html'), await toHtml(result, readFrom(run.out), { version: ver }));
        const errors = result.issues.filter((i) => i.level === 'error').length;
        if (errors) failed = true;
        console.log(`${run.width}x${run.height}: ${result.stops.length} tab stops, ${errors} errors, ${result.issues.length - errors} warnings. Report: ${join(run.out, 'report.html')}`);
      } finally {
        await page.close();
      }
    }
    process.exitCode = failed ? 1 : 0;
  } finally {
    if (!values.cdp) await browser.close();
  }
}

main().then(() => process.exit()).catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(2);
});
