# Demo site

A made-up city page for paying a parking ticket, with barriers planted on purpose.
The docs use it for examples.

| Barrier | Where | Check |
| --- | --- | --- |
| Skip link stays off screen when focused | `.skip` in style.css | [focus-off-screen](../../docs/checks/focus-off-screen.md) |
| Faint glow instead of a focus outline | navigation links | [focus-visible](../../docs/checks/focus-visible.md) |
| No focus indicator | search field and button | [focus-visible](../../docs/checks/focus-visible.md) |
| Icon button without a name | help button in the header | [no-name](../../docs/checks/no-name.md) |
| Clickable `div` with a button role | "Show fees" | [not-reachable](../../docs/checks/not-reachable.md) |
| Fixed banner covers a link | `.cookie-bar` over "Parking rules and fines" | [focus-obscured](../../docs/checks/focus-obscured.md) |
| Button shrunk to 1×1px | "OK" in the cookie banner | [focus-off-screen](../../docs/checks/focus-off-screen.md) |
| Tab is captured | citation number field and its "?" button | [keyboard-trap](../../docs/checks/keyboard-trap.md) |
| Menu moved off screen on phones, links still in the tab order | `nav` below 600px in style.css | [focus-off-screen](../../docs/checks/focus-off-screen.md) |

Expected result:

```sh
debarrier tab-walk examples/demo-site/index.html --phone
# 1280x900: 12 tab stops, 8 errors, 3 warnings.
# 390x844: 12 tab stops, 11 errors, 0 warnings.
```

## Journeys

[`journeys/`](journeys/) has two tasks a visitor should be able to finish
([journeys](../../docs/journeys.md)):

```sh
debarrier journey examples/demo-site/journeys/*.yml
# Pay a parking ticket, 1280x900: Stuck at step 2 of 3, 0 issues on the way.
# See the fees, 1280x900: Stuck at step 1 of 1, 0 issues on the way.
```
