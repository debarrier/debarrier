# Getting started

## Run it on a page

```sh
debarrier tab-walk https://example.org --out report
```

debarrier opens the page in Chromium, presses Tab until focus returns to the start, gets
stuck, or reaches 200 stops, and writes to `report/`:

- `report.html` — one file with the issues, their screenshots and the tab order, to open in
  a browser or send to someone
- `report.md` — the same, readable on GitHub
- `report.json` — the same data for scripts
- `stop-NNN.png` — the element as it looked when focused, for every focus issue

## Read the report

The issues on the demo page, as listed in `report.md`:

| # | Level | Issue | WCAG | Details |
| --- | --- | --- | --- | --- |
| 1 | error | Focus off screen | 2.4.7 | Focused element is off screen: link "Skip to main content" |
| 2 | warning | Weak focus indicator | 2.4.13 | Focus indicator on link "Services" has little contrast. |
| 5 | error | Focus not visible | 2.4.7 | No visible focus indicator on searchbox "Search the site". |
| 7 | error | No accessible name | 4.1.2 | button has no accessible name. |
| 9 | error | Focus obscured | 2.4.11 | Focused link "Parking rules and fines" is covered by body > div. |
| 10 | error | Keyboard trap | 2.1.2 | Focus cycles between 2 element(s) and never moves on. |
| 11 | error | Not reachable with Tab | 2.1.1 | div[role=button] "Show fees ▸": role="button" but not focusable. |

- **error**: fails a WCAG 2.2 level A or AA criterion.
- **warning**: likely to be a problem for users, or fails a AAA criterion.

Each issue type has its own page under [checks](checks/) with the cause and the usual fix.

Below the issues, the tab order lists every stop with its role, name and focus result.
Reading it top to bottom is often the fastest way to spot an order that makes no sense.

## Pages behind a login

Log in in a normal Chrome started with `--remote-debugging-port=9222`, open nothing else,
then:

```sh
debarrier tab-walk https://example.org/account --cdp http://127.0.0.1:9222
```

debarrier opens a new tab in that browser and uses its session.

## In CI

```sh
debarrier tab-walk http://localhost:3000 --out report || exit 1
```

Upload `report/` as a build artifact so people can see the screenshots.

## What it does not do

tab-walk checks one page, with the keyboard only. It does not fill forms, follow links or
open menus, and it does not run a screen reader. A clean report means none of these
problems were found on the stops it reached, not that the page is accessible.
