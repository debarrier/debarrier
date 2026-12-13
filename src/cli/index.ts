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
  const page = await context.newPage();
  try {
    await page.setViewportSize({ width: Number(values.width), height: Number(values.height) });
    const target = /^[a-z]+:\/\//i.test(url) ? url : pathToFileURL(resolve(url)).href;
    await page.goto(target, { waitUntil: 'load' });
    await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(1000);
    const result = await tabWalk(page, { maxStops: Number(values.max), outDir: values.out! });
    await writeFile(join(values.out!, 'report.json'), JSON.stringify(result, null, 2));
    await writeFile(join(values.out!, 'report.md'), toMarkdown(result));
    await writeFile(join(values.out!, 'report.html'), await toHtml(result, readFrom(values.out!), { version: await version() }));
    const errors = result.issues.filter((i) => i.level === 'error').length;
    console.log(`${result.stops.length} tab stops, ${errors} errors, ${result.issues.length - errors} warnings. Report: ${join(values.out!, 'report.html')}`);
    process.exitCode = errors ? 1 : 0;
  } finally {
    await page.close();
    if (!values.cdp) await browser.close();
  }
}

main().then(() => process.exit()).catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(2);
});
