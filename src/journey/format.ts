import { parse } from 'yaml';

/** An element, found the way a screen reader names it: by role and accessible name. */
export interface Target {
  role: string;
  name: string;
}

export interface Expectation {
  /** Visible text that must appear on the page. */
  text?: string;
  /** An element that must be visible. */
  role?: string;
  name?: string;
  /** Part of the address the page must reach. */
  url?: string;
}

export interface Step {
  /** Press Tab until this element has focus. */
  focus?: Target;
  /** Type this text into the focused element. */
  type?: string;
  /** Press this key, for example Enter, Space, ArrowDown or Escape. */
  press?: string;
  /** Wait until this is true, up to 5 seconds. */
  expect?: Expectation;
}

export interface Journey {
  name: string;
  url: string;
  steps: Step[];
}

const STEP_KEYS = ['focus', 'type', 'press', 'expect'];
const KEY = /^((Control|Alt|Shift|Meta)\+)*([A-Za-z0-9]|Enter|Space|Escape|Tab|Backspace|Delete|Home|End|PageUp|PageDown|Arrow(Up|Down|Left|Right)|F[0-9]{1,2})$/;

export class JourneyError extends Error {}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function str(v: unknown, where: string): string {
  if (typeof v === 'number') return String(v);
  if (typeof v !== 'string' || !v.trim()) throw new JourneyError(`${where} must be text.`);
  return v;
}

function target(v: unknown, where: string): Target {
  if (!isObject(v)) throw new JourneyError(`${where} needs a role and a name, for example { role: button, name: Search }.`);
  for (const k of Object.keys(v)) if (k !== 'role' && k !== 'name') throw new JourneyError(`${where}: unknown key "${k}".`);
  return { role: str(v.role, `${where}.role`), name: str(v.name, `${where}.name`) };
}

/** Reads a journey file and says exactly what is wrong with it. */
export function parseJourney(source: string): Journey {
  let doc: unknown;
  try {
    // Every value is read as text, so a code like 0042 keeps its zeros.
    doc = parse(source, { schema: 'failsafe' });
  } catch (err) {
    throw new JourneyError(`Not valid YAML: ${err instanceof Error ? err.message : err}`);
  }
  if (!isObject(doc)) throw new JourneyError('A journey needs name, url and steps.');
  const name = str(doc.name, 'name');
  const url = str(doc.url, 'url');
  if (!Array.isArray(doc.steps) || doc.steps.length === 0) throw new JourneyError('steps must be a list with at least one step.');

  const steps = doc.steps.map((raw, i): Step => {
    const where = `Step ${i + 1}`;
    if (!isObject(raw)) throw new JourneyError(`${where} must have focus, type, press or expect.`);
    const keys = Object.keys(raw);
    const unknown = keys.find((k) => !STEP_KEYS.includes(k));
    if (unknown) throw new JourneyError(`${where}: unknown key "${unknown}". A step has focus, type, press and expect.`);
    if (keys.length === 0) throw new JourneyError(`${where} is empty.`);
    const step: Step = {};
    if (raw.focus !== undefined) step.focus = target(raw.focus, `${where} focus`);
    if (raw.type !== undefined) step.type = str(raw.type, `${where} type`);
    if (raw.press !== undefined) {
      step.press = str(raw.press, `${where} press`);
      if (!KEY.test(step.press)) throw new JourneyError(`${where} press: "${step.press}" is not a key name. Use Enter, Space, Escape, ArrowDown and so on.`);
    }
    if (raw.expect !== undefined) {
      const e = raw.expect;
      if (!isObject(e)) throw new JourneyError(`${where} expect needs text, url, or role and name.`);
      const exp: Expectation = {};
      for (const k of Object.keys(e)) {
        if (!['text', 'role', 'name', 'url'].includes(k)) throw new JourneyError(`${where} expect: unknown key "${k}".`);
        (exp as Record<string, string>)[k] = str(e[k], `${where} expect.${k}`);
      }
      if (!exp.text && !exp.url && !exp.role) throw new JourneyError(`${where} expect needs text, url, or role and name.`);
      if (!!exp.role !== !!exp.name) throw new JourneyError(`${where} expect: role and name go together.`);
      step.expect = exp;
    }
    return step;
  });
  return { name, url, steps };
}

/** One line a person can read, for the report. */
export function describeStep(s: Step): string {
  const parts: string[] = [];
  if (s.focus) parts.push(`Tab to ${s.focus.role} "${s.focus.name}"`);
  if (s.type) parts.push(`type "${s.type}"`);
  if (s.press) parts.push(`press ${s.press}`);
  if (s.expect) {
    const e = s.expect;
    const what = [e.text && `text "${e.text}"`, e.role && `${e.role} "${e.name}"`, e.url && `address with "${e.url}"`].filter(Boolean).join(' and ');
    parts.push(`expect ${what}`);
  }
  const line = parts.join(', ');
  return line.charAt(0).toUpperCase() + line.slice(1);
}
