# Focus obscured

| Level | WCAG |
| --- | --- |
| error | [2.4.11 Focus Not Obscured (Minimum)](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum) (AA) |

Focus is on an element, but something else is drawn on top of it: a sticky header, a
cookie banner, a chat button. The focus indicator may be perfectly fine, the user still
cannot see it.

## How it is detected

After each Tab, debarrier asks the browser which element is drawn at the centre of the
focused element (`document.elementFromPoint`). If that is a different element that is
neither inside the focused element, around it, nor its own `<label>`, focus is obscured.

## Example from the demo page

A cookie banner is fixed over the main content. On a real site that is usually a fixed
spot, such as `top: 160px`; the demo places it over the "Parking rules and fines" link so
the result is the same with any fonts:

```css
.cookie-bar { position: fixed; left: 0; right: 0; position-anchor: --rules; top: calc(anchor(top) - 12px); }
```

Report: `Focused link "Parking rules and fines" is covered by body > div.`

## How to fix

- Scroll focused elements clear of fixed headers and footers:
  `html { scroll-padding-top: <header height>; scroll-padding-bottom: <footer height>; }`
- Banners that cover content should take focus when they appear and be closed with the
  keyboard, or sit in the page flow instead of on top of it.

## Limits

- Only the centre point is tested. An element that is half covered passes; 2.4.11 only
  fails when it is covered completely, 2.4.12 (AAA) when it is covered at all.
- Overlays with `pointer-events: none` are not seen by `elementFromPoint` and are missed.
