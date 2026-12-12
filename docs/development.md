# Development

```sh
npm install
npx playwright install chromium
npm test
```

`npm test` builds the project and runs the tests in `test/` against the compiled code in
`dist/`. Functions that run inside the page are sent to the browser as source text, and the
TypeScript loader used for tests would add helpers to them that do not exist there.

## Tests

| Test | Page | Expects |
| --- | --- | --- |
| demo site | `examples/demo-site/index.html` | exactly the planted barriers, listed in the [demo README](../examples/demo-site/README.md) |
| clean page | `test/fixtures/clean.html` | no issues, focus wraps back to the start |

When a check changes, both must still pass: the first guards against missed barriers, the
second against false alarms. A new check needs a planted barrier on the demo page and a
line in the first test.

To watch the tests in a visible browser, start Chrome with `--remote-debugging-port=9222`
and run:

```sh
DEBARRIER_CDP=http://127.0.0.1:9222 npm test
```

## Each change

Code, the matching page in `docs/`, and a line in `CHANGELOG.md` go in the same commit.
