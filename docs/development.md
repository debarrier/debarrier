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

## Website

The site at debarrier.dev is built from `docs/` with [VitePress](https://vitepress.dev).
The pages are the same Markdown files you read on GitHub; the home page is
`docs/.vitepress/theme/Home.vue`.

```sh
npm run docs:dev      # local server with reload
npm run docs:build    # static site in docs/.vitepress/dist
```

The build also copies `examples/demo-site/` to `/demo/`, so the demo page can be walked
online. Links in the docs that point outside `docs/` go to the same file on GitHub.

Before a change to the site's styles, run tab-walk on it:

```sh
npm run docs:build && npx vitepress preview docs --port 4178
debarrier tab-walk http://localhost:4178/
```

A push to `main` that changes the docs publishes the site
(`.github/workflows/site.yml`), then checks that the main pages answer. It needs the
repository secret `CLOUDFLARE_API_TOKEN`. To publish by hand, with access to the Cloudflare
account that holds the domain:

```sh
npm run docs:build && npx wrangler deploy
```

`wrangler.jsonc` serves the build folder as static files on debarrier.dev.

## Releasing

1. In `CHANGELOG.md`, turn `## Unreleased` into `## 0.2.0 (YYYY-MM-DD)` and start a new
   empty `## Unreleased` above it.
2. Set the same version in `package.json`, `package-lock.json` and `CITATION.cff`
   (`version` and `date-released`).
3. Commit, tag and push:

   ```sh
   git commit -m "Release 0.2.0"
   git tag v0.2.0
   git push origin main v0.2.0
   ```

The tag starts `.github/workflows/release.yml`. The job waits until a maintainer approves
it in the `release` environment on GitHub (Actions → the run → Review deployments). It then checks that the tag, `package.json` and
the changelog agree, runs the tests, publishes to npm and creates the GitHub release with
that version's changelog section. npm accepts the upload because the package trusts this
workflow ([trusted publishing](https://docs.npmjs.com/trusted-publishers)); there is no npm
token, and each version on npm links back to the commit it was built from.

The push to `main` also updates the website, which shows the version from `package.json`.

## Who can publish

- Only maintainers can push to `main` or create `v*` tags (repository rulesets). `main`
  cannot be force-pushed or deleted.
- Workflows from pull requests, including ones from forks, get read-only access and no
  secrets. Publishing only runs on a pushed tag, and only after approval.
- npm accepts new versions only from `release.yml` in this repository, through the
  `release` environment.
- Actions are pinned to a commit, so a changed tag upstream cannot change what runs here.
