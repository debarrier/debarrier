# GitHub Action

Runs `tab-walk` in a workflow. The issues show on the job page, the reports are uploaded as
an artifact, and the job fails when a page has errors.

## A page that is already online

```yaml
name: accessibility

on:
  push:
    branches: [main]
  pull_request:

permissions:
  contents: read

jobs:
  tab-walk:
    runs-on: ubuntu-latest
    steps:
      - uses: debarrier/debarrier@v0.3.0
        with:
          url: |
            https://example.org/
            https://example.org/contact
```

## Your own site, built in the same job

Start the site in the background, wait until it answers, then walk it:

```yaml
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npm ci && npm run build
      - run: npx --yes serve -l 3000 dist &
      - run: npx --yes wait-on http://localhost:3000
      - uses: debarrier/debarrier@v0.3.0
        with:
          url: |
            http://localhost:3000/
            http://localhost:3000/search
```

A plain HTML file works without a server: `url: public/index.html`.

## Inputs

| Input | Default | |
| --- | --- | --- |
| `url` | | One or more pages, one per line |
| `fail-on` | `error` | `error`, `warning` or `never` |
| `max` | `200` | Maximum tab stops per page |
| `width` | `1280` | Viewport width |
| `height` | `900` | Viewport height |
| `out` | `debarrier-report` | Folder for the reports |
| `upload` | `true` | Upload the reports as an artifact |
| `artifact` | `debarrier-report` | Name of the artifact; a different one for each step |
| `version` | the action's version | debarrier version from npm |

To check the phone layout as well, add a second step:

```yaml
      - uses: debarrier/debarrier@v0.3.0
        with:
          url: http://localhost:3000/
          width: 360
          height: 740
          out: debarrier-report-phone
          artifact: debarrier-report-phone
```

## Outputs

| Output | |
| --- | --- |
| `errors` | Errors on all pages together |
| `warnings` | Warnings on all pages together |

## Reading the result

The job summary lists every issue with its WCAG criterion and element. The artifact
(`debarrier-report` unless renamed) holds, for each page, `report.html` with the screenshots,
`report.md` and `report.json`. With more than one page, each has its own folder: `1/`, `2/`
and so on, in the order of `url`.

## Pinning

`@v0.3.0` runs that release. To be sure the code cannot change under you, use the commit
instead: `debarrier/debarrier@<commit sha> # v0.3.0`. Release tags in this repository can
only be created by maintainers and are never moved.
