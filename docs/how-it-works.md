# How it works

`tab-walk` drives Chromium with [Playwright](https://playwright.dev). It uses the page only
through the keyboard, the way someone without a mouse would.

```
open page ─► press Tab ─► read focused element ─► screenshot focused
                ▲                                        │
                │                                  remove focus,
                │                               screenshot unfocused,
                │                                  restore focus
                │                                        │
                └──── next stop ◄── record issues ◄──────┘

stop when focus is back at the start, a trap is found, or --max is reached
then: look for clickable elements Tab never reached
```

## Per stop

1. **Press Tab** and wait 150ms for focus styles to apply. If the page scrolls to the
   element, for example with `scroll-behavior: smooth`, wait until it has stopped (up to 2
   seconds), so the element is measured where it ends up.
2. **Read the focused element** in the page: tag, role, accessible name, a CSS selector, and
   its position. Elements get a numeric id the first time they are focused, which is how
   loops are recognised.
3. **Compare focus.** Screenshot the element with 8px around it, call `blur()`, screenshot the
   same area again, then put focus back. The two images are compared pixel by pixel (see
   [focus-visible](checks/focus-visible.md)).
4. **Record issues** for the stop: missing name, focus not visible or weak, off screen,
   too small, covered by another element.

Two kinds of stops are handled differently:

- **Embedded frames** (`<iframe>`): Tab moves through the frame's own content while the
  frame stays the focused element of the page. debarrier presses Tab until focus leaves the
  frame and notes the frame in the tab order. The frame's content is not checked.
- **Image map areas** (`<area>`): they have no box of their own, so their image is used for
  position. Their focus appearance is not checked.

## After the walk

If focus came back to the start, walk back with Shift+Tab from the last element to look for
traps that only hold one direction (see [keyboard-trap](checks/keyboard-trap.md)).

Search the DOM for elements that look interactive but were never focusable
(see [not-reachable](checks/not-reachable.md)).

## Output

`report.json` holds every stop and issue. `report.md` and `report.html` are generated from
it; `report.html` has the screenshots embedded, so it is a single file. Screenshots are
saved only for stops with a focus issue.

## Code

| File | What it does |
| --- | --- |
| `src/cli/index.ts` | Arguments, browser start, writing the report |
| `src/tab-walk/walk.ts` | The loop above |
| `src/tab-walk/page-scripts.ts` | Functions that run inside the page |
| `src/tab-walk/focus-diff.ts` | Screenshot comparison |
| `src/journey/format.ts` | Reading and checking journey files |
| `src/journey/run.ts` | Playing a journey with the keyboard |
| `src/journey/report.ts` | Journey reports |
| `src/tab-walk/report.ts` | Markdown report |
| `src/tab-walk/report-html.ts` | HTML report |
| `action.yml`, `action/` | The GitHub Action |
