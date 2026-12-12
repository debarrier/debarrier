# 0001: Checks without AI first

Date: 2026-12-12

## Context

The first plan for debarrier started with an AI agent that tries to complete tasks on a
page and an AI step that repairs the code.

Testing simple keyboard checks on real public websites showed they already find barriers
that rule-based checkers miss, mostly focus styles that technically exist but cannot be
seen.

## Decision

Build the keyboard checks first, with no AI involved: `tab-walk` now, recorded user journeys
next. AI-assisted repair may come later as a separate, optional part that builds on these
checks.

## Why

- The results are reproducible: the same page gives the same report.
- Anyone can run it without an API key or paying for a model.
- A repair step is only as good as the check that tells it whether the fix worked. That
  check has to come first.

## Consequences

- debarrier finds problems before it can fix them.
- The roadmap starts with tab-walk and journeys; the agent and repair milestones move later.
