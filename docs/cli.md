# Command line

## `debarrier tab-walk <url>`

`<url>` can be `https://…`, `http://localhost:…` or a local file path.

| Option | Default | What it does |
| --- | --- | --- |
| `--out <dir>` | `debarrier-report` | Folder for `report.html`, `report.md`, `report.json` and screenshots |
| `--max <n>` | `200` | Stop after this many tab stops |
| `--width <px>` | `1280` | Viewport width |
| `--height <px>` | `900` | Viewport height |
| `--phone` | | Walk the page again at 390×844; that report goes in `<out>/phone/` |
| `--user-agent <s>` | Chromium's | The user agent string pages see. Not with `--cdp` |
| `--cdp <url>` | | Use a running Chrome (for logged-in pages) instead of starting one |
| `--headed` | | Show the browser window |
| `-h`, `--help` | | Show usage |

Exit codes:

| Code | Meaning |
| --- | --- |
| 0 | No errors (warnings may exist) |
| 1 | At least one error |
| 2 | debarrier itself failed, for example the page did not load |

## `debarrier journey <file.yml> [<file.yml> ...]`

Plays each [journey](journeys.md) with the keyboard only. Takes the same options as
`tab-walk`; `--max` limits the Tab presses per step. Reports are `journey.html`,
`journey.md` and `journey.json`; with several files, each gets a folder named after it.
The exit code is 1 when a journey gets stuck or finds an error on the way.

A mistake in a journey file is reported before the browser starts, with its step:

```
journeys/pay.yml: Step 2: unknown key "click". A step has focus, type, press and expect.
```

## Phone size

Run it at a phone size as well as desktop with `--phone`. Layouts often hide or move
controls on small screens: on the demo page, the menu slides off screen below 600px but its
links can still be reached with Tab, which only the phone run finds. For another size, run
again with `--width` and `--height`.
