<script setup lang="ts">
import { version } from '../../../package.json'
const checks = [
  { wcag: '2.4.7', name: 'Focus not visible', text: 'Nothing changes on screen when an element gets focus.', link: '/checks/focus-visible' },
  { wcag: '2.4.13', name: 'Weak focus indicator', text: 'Focus changes, but too faintly to see.', link: '/checks/focus-visible' },
  { wcag: '2.4.11', name: 'Focus obscured', text: 'A banner or sticky header covers the focused element.', link: '/checks/focus-obscured' },
  { wcag: '2.4.7', name: 'Focus off screen', text: 'Focus lands outside the screen or on a 1-pixel element.', link: '/checks/focus-off-screen' },
  { wcag: '4.1.2', name: 'No accessible name', text: 'A screen reader can only say "button".', link: '/checks/no-name' },
  { wcag: '2.1.1', name: 'Not reachable with Tab', text: 'Works with a mouse, skipped by the keyboard.', link: '/checks/not-reachable' },
  { wcag: '2.1.2', name: 'Keyboard trap', text: 'Tab gets stuck and cannot leave.', link: '/checks/keyboard-trap' },
]
const report = [
  { level: 'error', issue: 'Focus not visible', wcag: '2.4.7', details: 'No visible focus indicator on button "Search".' },
  { level: 'error', issue: 'Focus obscured', wcag: '2.4.11', details: 'Focused link "Parking rules and fines" is covered by body > div.' },
  { level: 'error', issue: 'No accessible name', wcag: '4.1.2', details: 'button has no accessible name.' },
  { level: 'error', issue: 'Keyboard trap', wcag: '2.1.2', details: 'Focus cycles between 2 element(s) and never moves on.' },
  { level: 'warning', issue: 'Weak focus indicator', wcag: '2.4.13', details: 'Focus indicator on link "Services" has little contrast.' },
]
</script>

<template>
  <div class="db-home">
    <main>
    <section class="wrap hero">
      <h1>Find the barriers that stop people on your site.</h1>
      <p class="lead">
        debarrier uses a website the way disabled people do and reports what gets in their way.
        The first command, <code>tab-walk</code>, goes through a page with the keyboard only:
        focus you can't see, buttons without a name, keyboard traps, controls that Tab never reaches.
        <code>journey</code> plays a whole task, such as paying a bill, and shows the step where a
        keyboard user gets stuck.
      </p>
      <ul class="stages" aria-label="Where the project is">
        <li class="now">Now: keyboard and journeys</li>
        <li>Next: recording journeys</li>
        <li>Later: screen readers</li>
      </ul>
      <pre class="cmd"><span aria-hidden="true">$ </span>npx debarrier tab-walk https://your-site.org</pre>
      <div class="actions">
        <a class="btn primary" href="/getting-started">Get started</a>
        <a class="btn" href="https://github.com/debarrier/debarrier">View on GitHub</a>
      </div>
      <p class="meta">Open source, Apache-2.0. Version {{ version }}. Node 20 or later.</p>
    </section>

    <section class="band alt">
      <div class="wrap">
        <h2>What a report looks like</h2>
        <p class="sub">
          Part of the report for the <a href="/demo/">demo page</a>, which has barriers planted on purpose.
          Each issue names the element and the WCAG criterion, with a screenshot of the element with focus.
        </p>
        <div class="scroll" tabindex="0" role="region" aria-label="Example report">
          <table class="rep">
            <thead>
              <tr><th scope="col">Level</th><th scope="col">Issue</th><th scope="col">WCAG</th><th scope="col">Details</th></tr>
            </thead>
            <tbody>
              <tr v-for="r in report" :key="r.details">
                <td><span :class="['pill', r.level]">{{ r.level }}</span></td>
                <td>{{ r.issue }}</td>
                <td class="mono">{{ r.wcag }}</td>
                <td>{{ r.details }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <section class="band">
      <div class="wrap">
        <h2>What tab-walk checks</h2>
        <ul class="cards">
          <li v-for="c in checks" :key="c.name">
            <a :href="c.link">
              <span class="mono small">WCAG {{ c.wcag }}</span>
              <span class="title">{{ c.name }}</span>
              <span class="text">{{ c.text }}</span>
            </a>
          </li>
        </ul>
      </div>
    </section>

    <section class="band alt">
      <div class="wrap">
        <h2>How tab-walk works</h2>
        <ol class="steps">
          <li>
            <span class="mono num">01</span>
            <span class="title">Press Tab</span>
            <span class="text">It opens the page in Chromium and moves through it with the keyboard only, reading the role, name and position of each focused element.</span>
          </li>
          <li>
            <span class="mono num">02</span>
            <span class="title">Compare what you would see</span>
            <span class="text">It takes a screenshot of each element with and without focus and compares the pixels. That catches focus styles a rule checker passes.</span>
          </li>
          <li>
            <span class="mono num">03</span>
            <span class="title">Report it</span>
            <span class="text">Each issue gets the WCAG criterion, the element and the screenshot. Errors fail the run, so it fits into CI.</span>
          </li>
        </ol>
      </div>
    </section>

    <section class="band">
      <div class="wrap">
        <h2>What it won't do</h2>
        <div class="steps">
          <div>
            <span class="title">Change your site at runtime</span>
            <span class="text">No overlay, no script on your pages. Fixes belong in the source code.</span>
          </div>
          <div>
            <span class="title">Call a page compliant</span>
            <span class="text">It reports what it found and what it did not check. Every check lists its limits.</span>
          </div>
          <div>
            <span class="title">Need an account or an AI model</span>
            <span class="text">It runs on your machine. The same page gives the same report.</span>
          </div>
        </div>
      </div>
    </section>

    </main>
    <footer class="band foot">
      <div class="wrap links">
        <span>debarrier · Apache-2.0</span>
        <a href="https://github.com/debarrier/debarrier">GitHub</a>
        <a href="https://www.npmjs.com/package/debarrier">npm</a>
        <a href="/changelog">Changelog</a>
        <a href="/roadmap">Roadmap</a>
      </div>
    </footer>
  </div>
</template>

<style scoped>
.db-home { color: var(--vp-c-text-1); }
.wrap { max-width: 1120px; margin: 0 auto; padding: 0 24px; }
.mono { font-family: var(--vp-font-family-mono); }

.hero { padding-top: 72px; padding-bottom: 64px; display: flex; flex-direction: column; gap: 24px; }
.hero h1 { margin: 0; max-width: 820px; font-size: clamp(36px, 6vw, 64px); line-height: 1.06; letter-spacing: -0.02em; font-weight: 700; }
.lead { margin: 0; max-width: 680px; font-size: 19px; line-height: 1.55; color: var(--vp-c-text-2); }
.lead code { font-size: 0.9em; }

.stages { margin: 0; padding: 0; list-style: none; display: flex; flex-wrap: wrap; gap: 8px; font-size: 14px; }
.stages li { padding: 6px 12px; border-radius: 999px; border: 1px solid var(--vp-c-divider); color: var(--vp-c-text-2); background: var(--vp-c-bg-alt); }
.stages li.now { background: #1D4ED8; border-color: #1D4ED8; color: #fff; font-weight: 600; }

.cmd { margin: 0; max-width: 680px; padding: 14px 16px; border-radius: 10px; background: #17191C; color: #F4F4F0; font-family: var(--vp-font-family-mono); font-size: 15px; white-space: pre-wrap; overflow-wrap: anywhere; }
.cmd span { color: #A3AAB5; }
.sub a { text-decoration: underline; text-underline-offset: 2px; }
.dark .cmd { background: #000; border: 1px solid var(--vp-c-divider); }

.actions { display: flex; flex-wrap: wrap; gap: 12px; }
.btn { display: inline-flex; align-items: center; min-height: 48px; padding: 0 22px; border-radius: 10px; border: 1px solid var(--vp-c-divider); color: var(--vp-c-text-1); background: var(--vp-c-bg-alt); text-decoration: none; font-weight: 600; font-size: 16px; }
.btn:hover { border-color: var(--vp-c-text-3); }
.btn.primary { background: #1D4ED8; border-color: #1D4ED8; color: #fff; }
.btn.primary:hover { background: #1E40AF; }
.meta { margin: 0; font-size: 14px; color: var(--vp-c-text-3); }

.band { border-top: 1px solid var(--vp-c-divider); padding: 64px 0; }
.band.alt { background: var(--vp-c-bg-alt); }
h2 { margin: 0 0 20px; font-size: 28px; letter-spacing: -0.01em; border: 0; padding: 0; }
.sub { margin: -4px 0 20px; max-width: 680px; font-size: 16px; line-height: 1.55; color: var(--vp-c-text-2); }
.sub a { color: var(--vp-c-brand-1); }

.scroll { overflow-x: auto; border-radius: 10px; }
.rep { width: 100%; min-width: 640px; border-collapse: separate; border-spacing: 0; border: 1px solid var(--vp-c-divider); border-radius: 10px; background: var(--vp-c-bg); font-size: 14px; display: table; margin: 0; }
.rep th, .rep td { text-align: left; padding: 12px 14px; border: 0; border-bottom: 1px solid var(--vp-c-divider); vertical-align: top; }
.rep thead th { font-size: 12px; font-weight: 600; color: var(--vp-c-text-3); text-transform: uppercase; letter-spacing: .04em; background: var(--vp-c-bg-soft); }
.rep tr { background: transparent !important; border: 0; }
.rep tbody tr:last-child td { border-bottom: 0; }
.pill { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 12px; font-weight: 600; }
.pill.error { background: #FDE8E8; color: #9B1C1C; }
.pill.warning { background: #FEF3C7; color: #78350F; }

.cards { margin: 0; padding: 0; list-style: none; display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 16px; }
.cards a { height: 100%; box-sizing: border-box; display: flex; flex-direction: column; gap: 6px; padding: 20px; border: 1px solid var(--vp-c-divider); border-radius: 10px; background: var(--vp-c-bg); color: var(--vp-c-text-1); text-decoration: none; }
.cards a:hover { border-color: var(--vp-c-brand-1); }
.small { font-size: 12px; color: var(--vp-c-text-3); }

.steps { margin: 0; padding: 0; list-style: none; display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 24px; }
.steps > * { display: flex; flex-direction: column; gap: 8px; }
.num { font-size: 13px; color: var(--vp-c-brand-1); }
.title { font-weight: 600; font-size: 17px; }
.text { font-size: 15px; line-height: 1.55; color: var(--vp-c-text-2); }

.foot { padding: 28px 0; }
.links { display: flex; flex-wrap: wrap; gap: 8px 24px; font-size: 14px; color: var(--vp-c-text-3); }
.links a { color: var(--vp-c-text-2); }
</style>
