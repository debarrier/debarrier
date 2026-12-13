# Roadmap

The order changed on 2026-12-12: keyboard checks without AI first, repair later.
See [decision 0001](decisions/0001-checks-without-ai.md).

## Done

- [x] `tab-walk` on a single page: names, focus visibility, off-screen focus, traps,
      unreachable controls
- [x] Demo page with planted barriers
- [x] Docs: getting started, CLI, one page per check

## Next: tab-walk in real use

- [x] Tests that run tab-walk on the demo page and expect the planted barriers
- [x] Shift+Tab walk, to find traps that only work in one direction
- [x] Phone viewport in the same run
- [x] HTML report with the screenshots inline
- [x] GitHub Action that runs tab-walk and uploads the report
- [x] First release `0.1.0` on npm
- [ ] Zenodo DOI for releases

## Then: journeys

A journey is a task a person must be able to finish, for example "search for a dataset and
download it". Recorded once, replayed with the keyboard on every change.

- [x] Journey format (YAML): steps by role and name, not CSS selectors
- [ ] Recorder: do the task once in a browser, save the steps
- [x] Replay with the keyboard only; tab-walk checks on every element a step reaches
- [ ] Run the full tab-walk checks on what a step changed (a dialog that opened, the next page)
- [x] Report the exact step where a keyboard user gets stuck
- [x] Journeys for the demo site: pay a ticket, see the fees
- [ ] Journeys in the GitHub Action
- [ ] Compare the accessibility tree between runs to catch regressions

## Later

- [ ] Checks against real screen readers (NVDA, VoiceOver) to validate the accessibility-tree results
- [ ] Optional repair: suggest a source change for a failing check and verify it by re-running the
      journey. Separate from the checks, never applied without review.
- [ ] Benchmark on open-source projects: barriers found, false positives, time per page

## Not planned

- Overlays or scripts that change a site at runtime. Fixes belong in the source code.
- Claiming a page is "compliant". debarrier reports what it found and what it did not check.
