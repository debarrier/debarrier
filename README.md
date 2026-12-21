# debarrier

Finds the barriers that stop people on a website, starting with the keyboard.
Docs: [debarrier.dev](https://debarrier.dev)

`debarrier tab-walk` presses Tab through a page and reports:

- interactive elements without an accessible name
- focus that is invisible, faint, off screen or covered by something else
- keyboard traps
- controls that Tab never reaches

It compares screenshots of each element with and without focus, so it catches focus styles
that rule-based checkers pass.

## Install

Node 20 or later.

```sh
npm install -g debarrier
```

Or without installing: `npx debarrier tab-walk <url>`.

The first run downloads the Chromium that debarrier uses (about 200 MB), once.

## Example

The repository has a demo page with planted barriers:

```sh
debarrier tab-walk examples/demo-site/index.html --out report
```

```
1280x900: 12 tab stops, 8 errors, 3 warnings. Report: report/report.html
```

The report lists each issue with the WCAG criterion, the element and a screenshot, followed
by the full tab order. The exit code is 1 when there are errors, so it can fail a CI job.

## Journeys

A journey is a task someone must be able to finish, written as steps by role and name:

```yaml
name: Pay a parking ticket
url: ../index.html
steps:
  - focus: { role: textbox, name: Citation number }
    type: "40912837"
  - focus: { role: button, name: Continue to payment }
    press: Enter
```

`debarrier journey <file.yml>` plays it with the keyboard only and reports the step where a
keyboard user gets stuck. See [Journeys](docs/journeys.md).

## GitHub Action

```yaml
- uses: debarrier/debarrier@v0.5.3
  with:
    url: http://localhost:3000/
```

See [GitHub Action](docs/github-action.md) for a full workflow.

## Docs

- [Getting started](docs/getting-started.md)
- [Command line](docs/cli.md)
- [Journeys](docs/journeys.md)
- [GitHub Action](docs/github-action.md)
- [Checks](docs/checks/): what each check finds, how, and its limits
- [How it works](docs/how-it-works.md)
- [Decisions](docs/decisions/)
- [Roadmap](docs/roadmap.md)
- [Development](docs/development.md)

## Status

Early. `tab-walk` checks single pages; `journey` plays a task written by hand. Recording
journeys in the browser is next; see the roadmap.

## License

Apache-2.0
