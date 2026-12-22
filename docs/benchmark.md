# Benchmark

debarrier is being measured on public pages: how often keyboard barriers occur, how many of them
rule-based checkers miss, and how often debarrier itself is wrong. If you found
`debarrier-benchmark` in your logs, this page explains what it did.

## What a visit does

The browser loads one page, waits for it to finish loading, and presses Tab, Shift+Tab and the arrow
keys, the way a keyboard user moves through it. It takes screenshots of the focused elements and runs
[axe-core](https://github.com/dequelabs/axe-core) on the same page.

To choose a site's pages, it loads the home page once and makes one ordinary search with the site's
own search box (for the word "water"). The results page, and the first record in it, become pages to
test. Apart from that one search it does not sign in, submit forms, follow links or load more than
the page it was given. Each page is visited at desktop and phone size, and again on another day to
see how much the results vary.

## Rules

- robots.txt is respected, for `debarrier-benchmark` and for `*`; a site whose robots.txt cannot be read is skipped
- at most one page every 10 seconds per site
- the user agent is Chromium's, followed by `debarrier-benchmark (+https://debarrier.dev/benchmark)`
- a page that shows a bot check is left alone and counted as not tested

## Results

Results name the platforms (for example library catalogues or open data portals), not individual
sites. Each organisation whose pages were tested can ask for its own results.

## Opting out

Add a robots.txt rule for `debarrier-benchmark`, or open an
[issue](https://github.com/debarrier/debarrier/issues) with the site's address, and it is taken out
of every later run.
