# Focus off screen

| Level | WCAG |
| --- | --- |
| error | [2.4.7 Focus Visible](https://www.w3.org/WAI/WCAG22/Understanding/focus-visible) (AA) |

Focus is on an element that is outside the viewport, or so small that it cannot be seen.
The user presses Tab and nothing seems to happen.

## How it is detected

After each Tab, debarrier checks the bounding box of the focused element. It is reported
when it lies completely outside the viewport (the browser normally scrolls focused
elements into view), or when it is smaller than 4px in either direction, which is how
"visually hidden" CSS looks.

## Example from the demo page

A skip link moved off screen and never brought back:

```css
.skip { position: absolute; left: -9999px; }
```

Report: `Focused element is off screen: link "Skip to main content"`

The cookie banner's only button uses a visually-hidden pattern, but it is still in the tab
order:

```css
.sr-only-button { position: absolute; width: 1px; height: 1px; clip: rect(0 0 0 0); }
```

Report: `Focused element is too small to see (1×1px): button "OK"`

## How to fix

Bring it back when focused:

```css
.skip:focus { left: 8px; top: 8px; }
```

Or remove the element from the tab order if it is not meant to be used. A visually
hidden control that keyboard users can reach must become visible when it has focus.

## Limits

- Elements hidden with `opacity: 0` are not detected. Covered elements are reported as
  [focus obscured](focus-obscured.md).
- `<area>` elements of image maps are measured by their image, not checked further.
