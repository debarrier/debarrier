# Focus not visible / weak focus indicator

| Issue | Level | WCAG |
| --- | --- | --- |
| Focus not visible | error | [2.4.7 Focus Visible](https://www.w3.org/WAI/WCAG22/Understanding/focus-visible) (AA) |
| Weak focus indicator | warning | [2.4.13 Focus Appearance](https://www.w3.org/WAI/WCAG22/Understanding/focus-appearance) (AAA) |

A keyboard user has to see where focus is. Removing the browser outline without a
replacement, or replacing it with something faint, leaves them guessing.

## How it is detected

At each tab stop debarrier takes a screenshot of the element plus 8px around it, removes
focus, takes a second screenshot of the same area, and compares the two.

- **not visible**: almost no pixels change (fewer than half a 1px outline around the element;
  for a link that wraps over several lines, around each line), and none of the change runs
  along at least half the element's width or height
- **weak**: pixels change, but fewer than a third of a 1px outline change with a contrast of
  at least 3:1 between the focused and unfocused state
- otherwise **visible**

An underline or a bar along one side that appears on focus changes fewer pixels than an
outline would, but it can be seen, so it is rated **weak** rather than not visible.

It looks at the rendered result, so it works for any technique: `outline`, `box-shadow`,
borders, background colour, underline.

## Examples from the demo page

The search button sets `outline: none` and nothing else. Focused, it looks exactly like
unfocused:

![Search button with focus: no change](../images/demo-search-no-focus.png)

The navigation links replace the outline with a white glow at 15% opacity. Pixels change,
but none of them by 3:1:

![Navigation link with a faint focus glow](../images/demo-nav-weak-focus.png)

## How to fix

Keep an outline, or give one back for keyboard focus:

```css
:focus-visible {
  outline: 3px solid #000;
  outline-offset: 2px;
}
```

On dark backgrounds use a light colour, or two rings (`outline` plus a `box-shadow` in the
opposite colour) so it works on any background.

## Limits

- An indicator drawn outside the 8px margin, for example on a parent card, is not seen.
- Animated focus styles are compared after 150ms; a slower transition can look weaker than it is.
- Contrast is measured per pixel, not along a continuous perimeter as 2.4.13 describes, so
  "weak" is an estimate. Check flagged elements by eye; the screenshot is in the report.
