# Benchmark

Scripts for measuring how often keyboard barriers occur on public pages, and how accurate
debarrier is. Method and rules for visitors: [debarrier.dev/benchmark](https://debarrier.dev/benchmark).

## Choosing the sites

The sites come from public lists, drawn at random with a recorded seed. `sources.ts` turns each list
into the same CSV (`platform,name,url,detail,source,read_on`):

| Platform | List | How it is read |
| --- | --- | --- |
| `vufind` | [VuFind installations](https://vufind.org/wiki/community:installations), US rows | save the page from a browser, then `sources.ts vufind page.html` |
| `dspace` | [DSpace registry](https://dspace.org/registry/) searched for "United States", public sites | save each results page from a browser, then `sources.ts dspace p1.html p2.html …` |
| `ojs` | the PKP Beacon data on Harvard Dataverse | not built yet |
| `uswds` | [GSA Site Scanning](https://digital.gov/guides/site-scanning/), live filtered snapshot: a USWDS score of 50 or more, a version it could read, and 10,000 or more visits | `sources.ts uswds site-scanning-live-filtered-latest.csv` |
| `state` | each state's "State government website" on [USA.gov](https://www.usa.gov/state-governments) | `sources.ts state` reads USA.gov itself |
| `ckan` | US public portals confirmed on 2026-12-21 | `sources.ts ckan` keeps those whose home page still carries CKAN's generator tag |

VuFind's wiki and the DSpace registry answer only a browser. Keep every saved page and downloaded
file with the dataset, so the lists can be checked.

```sh
npx tsx benchmark/sample.ts --sources benchmark-sources --seed 2027 --out benchmark-samples/2027
```

For each platform the list is shuffled with the seed and read in order until the platform has its
number of sites (`TAKE` in `sample.ts`). A site is taken when robots.txt lets us in, its home page
answers an ordinary browser, and the page still shows signs of the platform; otherwise it is skipped,
with the reason, and the next one is tried. On each site taken it uses the site's own search box once,
like a visitor (for `--query`, default "water"), and keeps the results page and, for catalogues,
repositories and portals, the first record in them. A search that robots.txt disallows, that answers
with an error or a bot check, or that finds no record, gives no results page; the record is then the
first one linked from the home page, and `draw.csv` says so. A site in `<sources>/exclude.txt` (one host name
per line) is skipped but keeps its place, so an opt-out does not change which other sites are drawn.

It writes `pages.csv` for the runner, `draw.csv` with every site tried and why it was taken or
skipped, and `draw.json` with the seed, the query, the counts and a SHA-256 hash of each list.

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

- It reads robots.txt, asking for it with the same user agent as the pages, and skips pages it
  disallows for `debarrier-benchmark` or `*`. If robots.txt cannot be read (anything but a file or
  404/410), the whole site is skipped.
- At most one visit per site every 10 seconds.
- Its user agent is Chromium's own, followed by `debarrier-benchmark (+https://debarrier.dev/benchmark)`.
- A page answered by a bot check or an error is recorded as `blocked`, with a screenshot. The runner
  does not try to get past it.
- It only loads pages and presses Tab, Shift+Tab and arrow keys. It does not sign in, submit forms or
  follow links. The one form used is each site's search box, once, by `sample.ts` when the sites are
  drawn; a search that would load a page robots.txt disallows is stopped before the request goes out.
