# Benchmark

Scripts for measuring how often keyboard barriers occur on public pages, and how accurate
debarrier is. Method and rules for visitors: [debarrier.dev/benchmark](https://debarrier.dev/benchmark).

## Run

```sh
npm run build                     # the runner uses the build in dist/
npx tsx benchmark/run.ts --pages benchmark/pages.example.csv --run smoke
```

| Option | Default | What it does |
| --- | --- | --- |
| `--pages <file>` | | The pages to run: `sample,platform,site,url,kind`, with a header row |
| `--out <dir>` | `benchmark-runs` | Where runs are kept |
| `--run <label>` | today's date | Name of this run's folder |
| `--viewports <list>` | `desktop,phone` | 1280×900 and 390×844 |
| `--gap <seconds>` | `10` | Least time between two visits to the same site |
| `--wayback` | | Ask the Wayback Machine to keep a copy of each page |
| `--headless` | | Run without a window. Text is drawn differently headless, so keep one mode for all runs of a benchmark |

## What a run keeps

`<out>/<run>/`:

- `run.json`: debarrier, Chromium and Node versions, the mode, the user agent, the options
- `results.csv`: one row per page and size: status (`ok`, `robots`, `blocked`, `error`), tab stops,
  errors and warnings by check, axe-core violations, seconds
- one folder per page and size: `page.html` as loaded, `axe.json`, debarrier's `report.json` and screenshots

## Rules the runner keeps

- It reads robots.txt and skips pages it disallows for `debarrier-benchmark` or `*`. If robots.txt
  cannot be read (anything but a file or 404/410), the whole site is skipped.
- At most one visit per site every 10 seconds.
- Its user agent is Chromium's own, followed by `debarrier-benchmark (+https://debarrier.dev/benchmark)`.
- A page answered by a bot check or an error is recorded as `blocked`, with a screenshot. The runner
  does not try to get past it.
- It only loads pages and presses Tab, Shift+Tab and arrow keys. It does not sign in, submit forms or
  follow links.
