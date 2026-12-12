# Keyboard trap

| Level | WCAG |
| --- | --- |
| error | [2.1.2 No Keyboard Trap](https://www.w3.org/WAI/WCAG22/Understanding/no-keyboard-trap) (A) |

Focus enters a part of the page and Tab cannot move it out again. For a keyboard user the
rest of the page is gone.

## How it is detected

debarrier remembers every element it has focused. If focus comes back to an element it
already visited within 5 stops, and focus has not wrapped back to the start of the page,
the walk stops and reports a trap.

## Example from the demo page

A script on the citation number field sends Tab back and forth between the field and its
"?" button:

```js
el.addEventListener('keydown', (e) => {
  if (e.key !== 'Tab') return;
  e.preventDefault();
  (document.activeElement === citation ? hint : citation).focus();
});
```

Report: `Focus cycles between 2 element(s) and never moves on.` The walk ends there, so
nothing after the trap is checked.

## How to fix

Remove the custom Tab handling. If a component needs to keep focus inside, such as a modal
dialog, it must also close with Escape and return focus to where it was opened. A native
`<dialog>` opened with `showModal()` does that.

## Limits

- Only Tab is pressed. A trap that only Shift+Tab or Escape could leave is still reported,
  and a component that needs Escape to close is reported as a trap.
- Loops longer than 5 elements are not reported.
