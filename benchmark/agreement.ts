// Compares two raters' labels from the labelling page.
//
//   npx tsx benchmark/agreement.ts labels-a.csv labels-b.csv
//
// Prints how many cards both labelled, how often they agree, Cohen's kappa, and every card where
// they differ, to settle together.

import { readFile } from 'node:fs/promises';
import { parseCsv } from './csv.ts';

export type Label = 'real' | 'false' | 'unsure';
const LABELS: Label[] = ['real', 'false', 'unsure'];

export function readLabels(csv: string): Map<string, { label: Label; reason: string }> {
  const out = new Map<string, { label: Label; reason: string }>();
  for (const r of parseCsv(csv)) {
    if (!LABELS.includes(r.label as Label)) continue;
    out.set(r.card_id, { label: r.label as Label, reason: r.reason ?? '' });
  }
  return out;
}

/** Cohen's kappa over the cards both raters labelled. 1 = full agreement, 0 = what chance would give. */
export function agreement(a: Map<string, { label: Label }>, b: Map<string, { label: Label }>) {
  const both = [...a.keys()].filter((id) => b.has(id));
  const n = both.length;
  const same = both.filter((id) => a.get(id)!.label === b.get(id)!.label).length;
  const observed = n ? same / n : 0;
  const share = (m: Map<string, { label: Label }>, l: Label) => both.filter((id) => m.get(id)!.label === l).length / (n || 1);
  const expected = LABELS.reduce((s, l) => s + share(a, l) * share(b, l), 0);
  const kappa = expected === 1 ? 1 : (observed - expected) / (1 - expected);
  return { n, same, observed, kappa, differ: both.filter((id) => a.get(id)!.label !== b.get(id)!.label) };
}

async function main() {
  const [fa, fb] = process.argv.slice(2);
  if (!fa || !fb) throw new Error('usage: tsx benchmark/agreement.ts labels-a.csv labels-b.csv');
  const a = readLabels(await readFile(fa, 'utf8'));
  const b = readLabels(await readFile(fb, 'utf8'));
  const r = agreement(a, b);
  console.log(`${r.n} cards labelled by both; they agree on ${r.same} (${(r.observed * 100).toFixed(1)}%), Cohen's kappa ${r.kappa.toFixed(3)}.`);
  if (a.size !== r.n || b.size !== r.n) console.log(`Labelled by only one: ${a.size - r.n} in the first file, ${b.size - r.n} in the second.`);
  for (const id of r.differ) console.log(`- ${id}: ${a.get(id)!.label} (${a.get(id)!.reason}) / ${b.get(id)!.label} (${b.get(id)!.reason})`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().then(() => process.exit(0)).catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(2);
  });
}
