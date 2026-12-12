# Focus off screen

| Level | WCAG |
| --- | --- |
| error | [2.4.7 Focus Visible](https://www.w3.org/WAI/WCAG22/Understanding/focus-visible) (AA) |

Focus is on an element that is outside the viewport or has no size. The user presses Tab
and nothing seems to happen.

## How it is detected

After each Tab, debarrier checks the bounding box of the focused element. If it has no
width or height, or lies completely outside the viewport (the browser normally scrolls
focused elements into view), it is reported.

## Example from the demo page

A skip link moved off screen and never brought back:

```css
.skip { position: absolute; left: -9999px; }
```

Report: `Focused element is off screen: link "Skip to main content"`

## How to fix

Bring it back when focused:

```css
.skip:focus { left: 8px; top: 8px; }
```

Or remove the element from the tab order if it is not meant to be used.

## Limits

- Elements hidden with `opacity: 0` or covered by another element are not detected.
