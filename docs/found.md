# Found with debarrier

Barriers debarrier found in open-source projects, and the fixes sent to them. Each one was
checked by hand with the keyboard before the fix was written.

## VuFind

[VuFind](https://vufind.org) is an open-source library catalogue.

- **Barrier:** the "more…" and "less…" buttons under a long search filter showed no focus
  at all.
- **Check:** [Focus not visible](/checks/focus-visible)
- **Fix:** [vufind#6159](https://github.com/vufind-org/vufind/pull/6159), merged, ships in
  VuFind 11.1.2.

## Decidim

[Decidim](https://decidim.org) is an open-source platform for citizen participation.

- **Barrier:** the cookie dialog at the bottom of the screen covered the focused link: 44
  times on the home page at desktop size, 89 times on a phone.
- **Check:** [Focus obscured](/checks/focus-obscured)
- **Fix:** [decidim#18354](https://github.com/decidim/decidim/pull/18354), in review.

## VitePress

[VitePress](https://vitepress.dev) generates documentation sites, including this one.

- **Barrier:** on small screens, Tab went through the links of the closed sidebar, out of
  sight.
- **Check:** [Focus off screen](/checks/focus-off-screen)
- **Fix:** [vitepress#5621](https://github.com/vuejs/vitepress/pull/5621), in review.

## Found something with debarrier?

Open a pull request that adds a section to this page, with a link to the issue or fix.
