// A small robots.txt reader: the rules for our user agent if a group names it, else the `*` group.
// Longest matching rule wins; Allow wins a tie. `*` and `$` in paths are supported.

interface Rule {
  allow: boolean;
  path: string;
}

export function parseRobots(text: string, agent: string): Rule[] {
  const groups: { agents: string[]; rules: Rule[] }[] = [];
  let current: { agents: string[]; rules: Rule[] } | null = null;
  let lastWasAgent = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    const m = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const value = m[2].trim();
    if (key === 'user-agent') {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else if ((key === 'allow' || key === 'disallow') && current) {
      lastWasAgent = false;
      if (value) current.rules.push({ allow: key === 'allow', path: value });
    } else {
      lastWasAgent = false;
    }
  }
  const name = agent.toLowerCase();
  const own = groups.filter((g) => g.agents.some((a) => a !== '*' && name.includes(a)));
  const chosen = own.length ? own : groups.filter((g) => g.agents.includes('*'));
  return chosen.flatMap((g) => g.rules);
}

function matches(rule: string, path: string): boolean {
  const anchored = rule.endsWith('$');
  const body = (anchored ? rule.slice(0, -1) : rule)
    .split('*')
    .map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  return new RegExp(`^${body}${anchored ? '$' : ''}`).test(path);
}

export function allowed(rules: Rule[], path: string): boolean {
  let best: Rule | null = null;
  for (const r of rules) {
    if (!matches(r.path, path)) continue;
    if (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow)) best = r;
  }
  return !best || best.allow;
}

/**
 * What a robots.txt answer means for the whole site. A readable file gives its rules; "not found"
 * (404, 410) means no rules. RFC 9309 asks crawlers to stay out when robots.txt is unreachable or
 * answers with a server error. This runner goes further: any other answer, such as a bot block
 * (403, 429, 999), also means stay out.
 */
export function robotsFromResponse(status: number | null, text: string, agent: string): Rule[] | 'none' | 'unreadable' {
  if (status !== null && status >= 200 && status < 300) return parseRobots(text, agent);
  if (status === 404 || status === 410) return 'none';
  return 'unreadable';
}
