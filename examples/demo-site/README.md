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
| Tab is captured | citation number field and its "?" button | [keyboard-trap](../../docs/checks/keyboard-trap.md) |

Expected result:

```sh
debarrier tab-walk examples/demo-site/index.html
# 10 tab stops, 6 errors, 3 warnings.
```
