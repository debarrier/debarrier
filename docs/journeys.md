# Journeys

A page can pass every check and still be impossible to use: the button you need is the one
Tab never reaches. A journey is a task a person must be able to finish, for example "pay a
parking ticket". debarrier plays it with the keyboard only and reports the step where a
keyboard user gets stuck. Available from version 0.5.0.

```sh
debarrier journey journeys/pay-a-ticket.yml
```

```
Pay a parking ticket, 1280x900: Stuck at step 2 of 3, 0 issues on the way. Report: debarrier-report/journey.html
```

## A journey file

```yaml
name: Pay a parking ticket
url: ../index.html
steps:
  - focus: { role: textbox, name: Citation number }
    type: "40912837"
  - focus: { role: textbox, name: License plate }
    type: RVT 4471
  - focus: { role: button, name: Continue to payment }
    press: Enter
    expect: { text: Payment received }
```

`url` is an address, or a file path relative to the journey file.

Each step does up to four things, in this order:

| Key | What it does |
| --- | --- |
| `focus` | Press Tab until this element has focus |
| `type` | Type this text into the focused element |
| `press` | Press a key: `Enter`, `Space`, `Escape`, `ArrowDown`, `Shift+Tab` and so on |
| `expect` | Wait up to 5 seconds until this is on the page: `text`, `role` and `name`, or part of the `url` |

Elements are named the way a screen reader names them: by **role** and **accessible name**,
not by CSS selector. The name matches when the element's name contains it, ignoring case,
so `name: Show fees` finds a button called "Show fees ▸". A journey written this way keeps
working when the markup changes, and fails when the name a screen reader would announce
changes, which is a change worth knowing about.

Common roles: `link`, `button`, `textbox`, `searchbox`, `combobox` (a `<select>`),
`checkbox`, `radio`, `tab`, `menuitem`. The [tab-walk report](cli.md) lists the role and
name of every element on a page, which is the quickest way to find them.

Every value is read as text, so a number like `0042` keeps its zeros.

## Where a journey gets stuck

The journey stops at the first step that cannot be finished, and says why:

| Result | Meaning | WCAG |
| --- | --- | --- |
| [Not reachable with Tab](checks/not-reachable.md) | The element is on the page, but cannot take keyboard focus, or Tab never gets to it | 2.1.1 |
| [Keyboard trap](checks/keyboard-trap.md) | Focus is held between a few elements before the target | 2.1.2 |
| The key did nothing | See below | 2.1.1 |
| Not found | See below | |

### The key did nothing

After the key in `press`, nothing on the page changed and what `expect` waits for did not
appear. Most often the control
answers a mouse click but not Enter or Space: a `<div>` or `<span>` with a click handler
and no key handler, or a handler on `mousedown`. Typing that does not change a field's
value is reported the same way.

Use a real `<button>` or link. If that is not possible, handle `keydown` for Enter (and
Space for buttons) as well.

### Not found

The element is not on the page at all, or `expect` did not appear although the key changed
the page (it loaded another page, or something on it changed). This is not reported as a barrier: the page may have changed, or the journey
file is out of date. Check the step against the page.

## On the way

At every element a step reaches, the [tab-walk checks](checks/index.md) run as well: focus
visible, not covered, on screen, with a name. These issues are listed under their step and
do not stop the journey.

## Output

`journey.html` (one file, screenshots embedded), `journey.md` and `journey.json`. When a
journey gets stuck, the report has a screenshot of the page at that moment. With several
journey files, each gets its own folder, named after the file. Each journey starts in a
fresh browser session, so cookies from one never carry over to the next; with `--cdp`, the
running Chrome's own session is used.

The exit code is 1 when a journey gets stuck or an error is found on the way.

## Examples

The demo page has two journeys in
[`examples/demo-site/journeys/`](../examples/demo-site/journeys/):

- **Pay a parking ticket** gets stuck at step 2: focus is trapped between the citation
  number field and its "?" button.
- **See the fees** gets stuck at step 1: "Show fees" is a `<div>` that cannot take focus.

## Limits

- One way through a task is checked. A different order of fields, or the same task on
  another page, needs its own journey.
- The content of embedded frames is skipped, as in tab-walk.
- `focus` only presses Tab. In a radio group, tab list or menu, Tab reaches one item and
  the arrow keys reach the others. Tab to the group, then use `press: ArrowDown`:

  ```yaml
  - focus: { role: radio, name: Morning }
    press: ArrowDown
  - focus: { role: radio, name: Afternoon }   # already has focus, no Tab pressed
  ```

  A step that tries to Tab to the other items says so, instead of reporting a barrier.
- Journeys are written by hand for now. Recording one in the browser is on the
  [roadmap](roadmap.md).
