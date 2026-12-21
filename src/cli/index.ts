#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { readFile, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium, type Browser } from 'playwright';
import { tabWalk } from '../tab-walk/walk.js';
import { toMarkdown } from '../tab-walk/report.js';
import { readFrom, toHtml } from '../tab-walk/report-html.js';
import { JourneyError, parseJourney } from '../journey/format.js';
import { runJourney } from '../journey/run.js';
import { journeyHtml, journeyMarkdown, summary } from '../journey/report.js';

const usage = `Usage: debarrier tab-walk <url> [options]
       debarrier journey <file.yml> [<file.yml> ...] [options]

tab-walk presses Tab through a page and reports elements without an accessible
name, missing or weak focus indicators, keyboard traps and controls Tab cannot reach.

journey plays a task written in a journey file with the keyboard only, and reports
the step where a keyboard user gets stuck. See https://debarrier.dev/journeys

Options:
  --out <dir>      where to write report.html, report.md, report.json and screenshots
                   (default: debarrier-report)
  --max <n>        maximum tab stops, or Tab presses per journey step (default: 200)
  --width <px>     viewport width (default: 1280)
  --height <px>    viewport height (default: 900)
  --phone          run again at 390x844, report in <out>/phone
  --user-agent <s> the user agent string pages see (not with --cdp)
  --cdp <url>      connect to a running Chrome instead of launching one
  --headed         show the browser window`;

async function version(): Promise<string> {
  const pkg = fileURLToPath(new URL('../../package.json', import.meta.url));
  return JSON.parse(await readFile(pkg, 'utf8')).version;
}

const installCommand = `npx playwright install${process.platform === 'linux' ? ' --with-deps' : ''} chromium`;

// The first run on a machine has no Chromium yet: download it once, then launch.
async function launchChromium(headless: boolean): Promise<Browser> {
  try {
    return await chromium.launch({ headless });
  } catch (err) {
    if (!/executable doesn't exist/i.test(String(err instanceof Error ? err.message : err))) throw err;
  }
  // Without --headed only the headless shell is needed, which is half the size.
  console.error(`debarrier runs pages in Chromium, which is not installed yet. Downloading it once (about ${headless ? 200 : 600} MB)...`);
  const cli = join(dirname(createRequire(import.meta.url).resolve('playwright/package.json')), 'cli.js');
  const args = headless ? ['install', '--only-shell', 'chromium'] : ['install', 'chromium'];
  const install = spawnSync(process.execPath, [cli, ...args], { stdio: 'inherit' });
  try {
    if (install.status !== 0) throw new Error('download failed');
    return await chromium.launch({ headless });
  } catch {
    throw new Error(`Could not install Chromium. Install it with:\n  ${installCommand}\nthen run debarrier again, or use --cdp to connect to a Chrome that is already running.`);
  }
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
      'user-agent': { type: 'string' },
      headed: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });

  const [command, ...args] = positionals;
  if (values.help || !['tab-walk', 'journey'].includes(command) || args.length === 0 || (command === 'tab-walk' && args.length > 1)) {
    console.log(usage);
    process.exit(values.help ? 0 : 1);
  }

  const toUrl = (u: string, base = process.cwd()) => (/^[a-z]+:\/\//i.test(u) ? u : pathToFileURL(resolve(base, u)).href);

  // Read every journey first, so a mistake in a file is reported before a browser starts.
  const journeys: { file: string; journey: ReturnType<typeof parseJourney> }[] = [];
  if (command === 'journey') {
    for (const file of args) {
      try {
        journeys.push({ file, journey: parseJourney(await readFile(file, 'utf8')) });
      } catch (err) {
        if (err instanceof JourneyError) throw new Error(`${file}: ${err.message}`);
        throw err;
      }
    }
  }

  if (values.cdp && values['user-agent']) throw new Error('--user-agent cannot be used with --cdp: the running Chrome keeps its own.');

  let browser: Browser;
  if (values.cdp) browser = await chromium.connectOverCDP(values.cdp);
  else browser = await launchChromium(!values.headed);

  const ver = await version();
  const sizes = [{ width: Number(values.width), height: Number(values.height), sub: '' }];
  if (values.phone) sizes.push({ width: 390, height: 844, sub: 'phone' });

  const jobs =
    command === 'tab-walk'
      ? [{ target: toUrl(args[0]), out: values.out!, journey: undefined }]
      : journeys.map(({ file, journey }) => ({
          target: toUrl(journey.url, dirname(resolve(file))),
          out: journeys.length > 1 ? join(values.out!, basename(file, extname(file))) : values.out!,
          journey,
        }));

  let failed = false;
  try {
    for (const job of jobs) {
      for (const size of sizes) {
        const out = size.sub ? join(job.out, size.sub) : job.out;
        // A fresh session for every run, so cookies from one journey or size never carry
        // over to the next. With --cdp the running Chrome's own session is used on purpose.
        const context = values.cdp ? browser.contexts()[0] : await browser.newContext({ userAgent: values['user-agent'] });
        const page = await context.newPage();
        try {
          await page.setViewportSize({ width: size.width, height: size.height });
          await page.goto(job.target, { waitUntil: 'load' });
          await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
          await page.waitForTimeout(1000);
          if (job.journey) {
            const result = await runJourney(page, job.journey, { outDir: out, maxPresses: Number(values.max) });
            await writeFile(join(out, 'journey.json'), JSON.stringify(result, null, 2));
            await writeFile(join(out, 'journey.md'), journeyMarkdown(result));
            await writeFile(join(out, 'journey.html'), await journeyHtml(result, readFrom(out), { version: ver }));
            const errors = result.steps.some((s) => s.issues.some((i) => i.level === 'error'));
            if (!result.completed || errors) failed = true;
            console.log(`${job.journey.name}, ${size.width}x${size.height}: ${summary(result)}. Report: ${join(out, 'journey.html')}`);
          } else {
            const result = await tabWalk(page, { maxStops: Number(values.max), outDir: out });
            await writeFile(join(out, 'report.json'), JSON.stringify(result, null, 2));
            await writeFile(join(out, 'report.md'), toMarkdown(result));
            await writeFile(join(out, 'report.html'), await toHtml(result, readFrom(out), { version: ver }));
            const errors = result.issues.filter((i) => i.level === 'error').length;
            if (errors) failed = true;
            console.log(`${size.width}x${size.height}: ${result.stops.length} tab stops, ${errors} errors, ${result.issues.length - errors} warnings. Report: ${join(out, 'report.html')}`);
          }
        } finally {
          await page.close();
          if (!values.cdp) await context.close();
        }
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
