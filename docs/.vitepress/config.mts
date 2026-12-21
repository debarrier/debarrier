import { defineConfig } from 'vitepress'
import { cpSync } from 'node:fs'
import path from 'node:path'

const repo = 'https://github.com/debarrier/debarrier'
const docsDir = path.resolve(__dirname, '..')

// Links like ../examples/demo-site/ work on GitHub but point outside the site.
// Send them to the same file on GitHub instead.
function linksOutsideDocs(md: any) {
  md.core.ruler.push('links-outside-docs', (state: any) => {
    const from = path.dirname(path.join(docsDir, state.env.relativePath ?? ''))
    for (const token of state.tokens) {
      for (const t of token.children ?? []) {
        if (t.type !== 'link_open') continue
        const href = t.attrGet('href')
        if (!href || /^[a-z]+:|^#|^\//i.test(href)) continue
        const target = path.resolve(from, href)
        if (target.startsWith(docsDir + path.sep)) continue
        const inRepo = path.relative(path.resolve(docsDir, '..'), target)
        const kind = href.endsWith('/') ? 'tree' : 'blob'
        t.attrSet('href', `${repo}/${kind}/main/${inRepo.split(path.sep).join('/')}`)
      }
    }
  })
}

export default defineConfig({
  title: 'debarrier',
  description: 'Finds the barriers that stop people on a website, starting with the keyboard.',
  lang: 'en',
  cleanUrls: true,
  lastUpdated: true,
  srcExclude: ['architecture.md'],
  rewrites: { 'checks/README.md': 'checks/index.md' },
  head: [
    ['link', { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' }],
    ['meta', { name: 'theme-color', content: '#1D4ED8' }],
  ],
  // The default light code colours fall below 4.5:1 on our code background.
  markdown: { config: linksOutsideDocs, theme: { light: 'github-light-high-contrast', dark: 'github-dark' } },
  sitemap: { hostname: 'https://debarrier.dev' },
  buildEnd({ outDir }) {
    // The demo page with planted barriers, so anyone can run tab-walk on it.
    cpSync(path.resolve(docsDir, '../examples/demo-site'), path.join(outDir, 'demo'), { recursive: true })
  },
  themeConfig: {
    logo: { src: '/logo.svg', alt: '' },
    nav: [
      { text: 'Docs', link: '/getting-started', activeMatch: '^/(getting-started|cli|github-action|how-it-works|development)' },
      { text: 'Checks', link: '/checks/', activeMatch: '^/checks/' },
      { text: 'Changelog', link: '/changelog' },
    ],
    sidebar: [
      { items: [
        { text: 'Getting started', link: '/getting-started' },
        { text: 'Command line', link: '/cli' },
        { text: 'Journeys', link: '/journeys' },
        { text: 'GitHub Action', link: '/github-action' },
      ] },
      { text: 'Checks', items: [
        { text: 'Overview', link: '/checks/' },
        { text: 'Focus not visible', link: '/checks/focus-visible' },
        { text: 'Focus obscured', link: '/checks/focus-obscured' },
        { text: 'Focus off screen', link: '/checks/focus-off-screen' },
        { text: 'No accessible name', link: '/checks/no-name' },
        { text: 'Not reachable with Tab', link: '/checks/not-reachable' },
        { text: 'Keyboard trap', link: '/checks/keyboard-trap' },
      ] },
      { text: 'Project', items: [
        { text: 'Found with debarrier', link: '/found' },
        { text: 'Benchmark', link: '/benchmark' },
        { text: 'How it works', link: '/how-it-works' },
        { text: 'Development', link: '/development' },
        { text: 'Decisions', link: '/decisions/0001-checks-without-ai' },
        { text: 'Roadmap', link: '/roadmap' },
        { text: 'Changelog', link: '/changelog' },
      ] },
    ],
    socialLinks: [{ icon: 'github', link: repo, ariaLabel: 'debarrier on GitHub' }],
    search: { provider: 'local' },
    editLink: { pattern: `${repo}/edit/main/docs/:path`, text: 'Edit this page on GitHub' },
    outline: { level: [2, 3], label: 'On this page' },
    footer: { message: 'Apache-2.0' },
  },
})
