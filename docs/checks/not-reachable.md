# Not reachable with Tab

| Level | WCAG |
| --- | --- |
| error | [2.1.1 Keyboard](https://www.w3.org/WAI/WCAG22/Understanding/keyboard) (A) |

Something that works with a mouse but not with the keyboard. It usually happens when a
`div` or `span` is made clickable instead of using a `<button>` or a link.

## How it is detected

After the tab walk, debarrier looks for visible elements that:

- have an interactive role (`button`, `link`, `checkbox`, `tab`, `menuitem`, …), or
- have an `onclick` attribute, or
- are an `<a>` without `href` styled as clickable,

and are not focusable themselves, have no focusable element inside them, and are not inside
a link or button.

### Tabs, radio groups and menus

In a tab list, a radio group, a menu, a list box or a tree, Tab is meant to reach only one
item, and the arrow keys move between the others
([ARIA Authoring Practices](https://www.w3.org/WAI/ARIA/apg/practices/keyboard-interface/#kbd_general_within)).
When one item of such a group can be reached with Tab, debarrier focuses it and presses
the Right and Down arrow keys. If focus moves to another item, the group is fine. If it
does not, each item Tab skips is reported:

Report: `span[role=tab] "Details": Tab reaches another tab in its group, but the arrow keys do not move focus to this one.`

## Example from the demo page

```html
<div role="button" class="fees-toggle" onclick="…">Show fees ▸</div>
```

The role tells a screen reader it is a button, but Tab skips it and Enter does nothing.

Report: `div[role=button] "Show fees ▸": role="button" but not focusable.`

## How to fix

Use a real button. It gets focus, Enter and Space for free:

```html
<button type="button" class="fees-toggle" aria-expanded="false" aria-controls="fees">
  Show fees
</button>
```

Adding `tabindex="0"` alone is not enough: the element still needs key handling for Enter
and Space.

## Limits

- Click handlers added with `addEventListener` or by frameworks (React `onClick`, Angular
  `(click)`) are invisible in the DOM. Such elements are only found if they also have a role
  or an `onclick` attribute.
- Elements hidden until something else is opened are not checked.
- In a group, the arrow keys are checked once, from the item Tab reaches. A group where
  they reach some items but not all is not found.
