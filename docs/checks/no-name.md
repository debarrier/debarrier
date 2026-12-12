# No accessible name

| Level | WCAG |
| --- | --- |
| error | [4.1.2 Name, Role, Value](https://www.w3.org/WAI/WCAG22/Understanding/name-role-value) (A) |

A screen reader announces a link or button by its name. Without one, the user hears only
"button" and has to guess what it does.

## How it is detected

For each focused link, button, form field, tab, menu item, checkbox, radio or switch,
debarrier computes the name from, in order: `aria-labelledby`, `aria-label`, an associated
`<label>`, the button value, the visible text including `alt` of images and `<title>` of
SVGs, then `title` and `placeholder`. An empty result is an error.

## Example from the demo page

The help button in the header contains only an SVG icon:

```html
<button class="help-button" type="button">
  <svg viewBox="0 0 24 24">…</svg>
</button>
```

Report: `button has no accessible name.`

## How to fix

```html
<button class="help-button" type="button" aria-label="Help">
  <svg aria-hidden="true" viewBox="0 0 24 24">…</svg>
</button>
```

Or put visually hidden text inside the button.

## Limits

- This is a simplified version of the [accessible name algorithm](https://www.w3.org/TR/accname-1.2/).
  Edge cases such as names from CSS `content` are not covered.
- It only checks whether a name exists, not whether it makes sense. "icon", "click here" or
  a file name pass.
- Only elements that Tab reaches are checked.
