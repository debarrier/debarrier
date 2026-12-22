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
  errors and warnings by check, axe-core violations, how many findings axe-core also caught, seconds
- one folder per page and size: `page.html` as loaded, `axe.json`, debarrier's `report.json` and
  screenshots, `matches.json`, and `evidence.json` with each finding's element HTML and pictures for
  the labelling cards

## Matching with axe-core

Each debarrier finding is compared with axe-core's results on the same page load, by element and
WCAG success criterion. axe runs first; the elements it names are looked up straight away and kept
in the page, before the tab walk opens menus or moves anything. After the walk, each finding's
element is looked up and compared with them by identity, so the two tools' selector styles do not
matter. Shadow roots are followed; iframes are not compared.

Each finding gets one verdict in `matches.json`:

| Verdict | Meaning |
| --- | --- |
| `caught` | an axe violation on the same element, under the same success criterion |
| `caught-nearby` | the same, on an element up to 3 levels above or below it |
| `review` | axe only listed it as needing a manual check (incomplete), under the same criterion |
| `missed` | the element was found, and axe reported nothing for that criterion on or near it |
| `unresolved` | the element could not be picked out after the walk, so there is no comparison |

Each verdict also lists the axe rules behind it, axe violations on or near the element under other
criteria, and how many violations under the same criterion are elsewhere on the page. A person
checks these when labelling; the verdict is where they start, not the result.

## Labelling the findings

```sh
npx tsx benchmark/cards.ts --run benchmark-runs/2027-01-11 [--seed 1]
```

writes `label.html` into the run folder: one card per finding, with what debarrier reported, the
element's HTML, a link to the page and its saved copy, and pictures:

- focus findings: the element with focus and the same area without it, side by side
- focus off screen: the whole screen while the element has focus
- the others: the element outlined in magenta, with the area around it

Open it in a browser, enter your name, and pick Real, False or Unsure for each card, with a reason
for False and Unsure. Answers are kept in the browser as you go; "Download labels" saves them as
`labels-<name>.csv`, and "Load labels" reads such a file back. Cards from one page stay together,
and the pages come in an order shuffled with the seed, the same for every rater. Cards do not show
what axe-core found, so it cannot sway the label.

When two people have labelled the same run:

```sh
npx tsx benchmark/agreement.ts labels-a.csv labels-b.csv
```

prints how often they agree, Cohen's kappa, and every card where they differ, to settle together.

## Rules the runner keeps

- It reads robots.txt and skips pages it disallows for `debarrier-benchmark` or `*`. If robots.txt
  cannot be read (anything but a file or 404/410), the whole site is skipped.
- At most one visit per site every 10 seconds.
- Its user agent is Chromium's own, followed by `debarrier-benchmark (+https://debarrier.dev/benchmark)`.
- A page answered by a bot check or an error is recorded as `blocked`, with a screenshot. The runner
  does not try to get past it.
- It only loads pages and presses Tab, Shift+Tab and arrow keys. It does not sign in, submit forms or
  follow links.
