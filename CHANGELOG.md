# Changelog

## Unreleased

- "Not reachable" findings name the element with a CSS selector, like the other findings.
- A selector that six steps do not pin to one element is made longer until it does.
- Focus findings in the HTML report show the element without focus next to the one with focus,
  so a weak or missing indicator can be seen by comparing them. `report.json` names both files.

## 0.5.3 (2026-12-21)

- The first run on a machine downloads the Chromium that debarrier uses (about 200 MB), once.
  Before, it stopped with Playwright's "Executable doesn't exist" error and no hint what to do.
  If the download fails, debarrier prints the command to install it by hand.
- Focus indicators get the same rating on high-density screens as on ordinary ones. At a device
  pixel ratio of 2 the threshold was half as strict as it should be, so a weak indicator, such
  as an underline, could be rated visible.

## 0.5.2 (2026-12-21)

- A focus indicator that is only an underline, or a bar along one side, is rated "weak"
  instead of "not visible". It changes fewer pixels than an outline, but it can be seen.
- Inside web components, debarrier checks the element in the shadow root that has focus.
  A skip link built as a component, such as `<skip-to-content>`, was reported as off
  screen with no name, because the component itself has no box.

## 0.5.1 (2026-12-19)

- Pages with smooth scrolling no longer show false "focus off screen" errors: debarrier
  waits until the page has stopped scrolling to the focused element before measuring it.
- Tabs, radio groups, menus, list boxes and trees where Tab reaches one item and the arrow
  keys the others are no longer reported as "not reachable". debarrier presses the arrow
  keys to check, and reports the group only when they do not move focus. On the W3C's own
  example pages for tabs, radio groups and menubars this removes 10 false errors.

## 0.5.0 (2026-12-13)

- `debarrier journey`: plays a task written in a YAML file with the keyboard only, and
  reports the step where a keyboard user gets stuck: a control Tab cannot reach, a keyboard
  trap, or a key that does nothing. Steps name elements by role and accessible name.
- Two journeys for the demo page: paying a ticket and seeing the fees.
- Every run starts in a fresh browser session, so cookies from the desktop run no longer
  carry over to the `--phone` run.

## 0.4.0 (2026-12-13)

- Walk back with Shift+Tab after the walk forward, to find traps that only hold one
  direction.
- `--phone` (and `phone` in the Action): walks the page again at 390×844.
- A page that holds focus for a press or two and then lets it go is no longer reported as
  a keyboard trap.
- The demo page has a menu that slides off screen on phones but stays in the tab order.

## 0.3.0 (2026-12-13)

- `report.html`: one file with the issues, their screenshots and the tab order.
- GitHub Action: runs tab-walk on one or more pages, shows the issues on the job page,
  uploads the reports and fails the job on errors.

## 0.2.0 (2026-12-13)

- New check: focus obscured by another element, such as a fixed banner (WCAG 2.4.11).
- Focused elements smaller than 4px are reported as too small to see.
- Links that wrap over several lines no longer get a false "focus not visible".
- Embedded frames no longer look like a keyboard trap; image map areas are no longer
  reported as off screen.
- Pages that redirect while loading no longer stop the walk.
- Focus is put back on the exact element after each screenshot. Pages that repeat the same
  markup could show a false keyboard trap before.
- Docs website at https://debarrier.dev. The demo page is served at `/demo/`.
- Releases are published to npm from GitHub Actions, with provenance that links each version
  to the commit it was built from.

## 0.1.0 (2026-12-12)

- `debarrier tab-walk`: walks a page with Tab and reports missing accessible names, focus
  that is not visible, weak or off screen, keyboard traps, and controls Tab cannot reach.
- Demo page with planted barriers in `examples/demo-site`.
- Tests: the demo page must give exactly its planted barriers, a clean page none.
