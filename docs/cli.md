# Command line

## `debarrier tab-walk <url>`

`<url>` can be `https://…`, `http://localhost:…` or a local file path.

| Option | Default | |
| --- | --- | --- |
| `--out <dir>` | `debarrier-report` | Folder for `report.html`, `report.md`, `report.json` and screenshots |
| `--max <n>` | `200` | Stop after this many tab stops |
| `--width <px>` | `1280` | Viewport width |
| `--height <px>` | `900` | Viewport height |
| `--phone` | | Walk the page again at 390×844; that report goes in `<out>/phone/` |
| `--cdp <url>` | | Use a running Chrome (for logged-in pages) instead of starting one |
| `--headed` | | Show the browser window |
| `-h`, `--help` | | Show usage |

Exit codes:

| Code | Meaning |
| --- | --- |
| 0 | No errors (warnings may exist) |
| 1 | At least one error |
| 2 | debarrier itself failed, for example the page did not load |

Run it at a phone size as well as desktop with `--phone`. Layouts often hide or move
controls on small screens: on the demo page, the menu slides off screen below 600px but its
links can still be reached with Tab, which only the phone run finds. For another size, run
again with `--width` and `--height`.
