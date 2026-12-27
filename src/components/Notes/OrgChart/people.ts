import {ENGAGEMENTS, type OrgPerson} from './types';

/** Said on the window when a chart was saved or deleted, so that people's pages show it. */
export const CHARTS_CHANGED = 'org-charts-changed';

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .map(word => word[0])
    .slice(0, 2)
    .join('')
    .toUpperCase() || '?';
export const nameOf = (p: OrgPerson) => p.name || (p.placeholder ? 'Open role' : 'Unnamed');
export const isSame = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** What stands out on the chart: those with a bundle, a line of business, or a kind of place in the team. */
export interface Highlight {
  kind: 'bundle' | 'lob' | 'tag';
  value: string;
}
export const isLit = (now: Highlight | null, kind: Highlight['kind'], value: string) => now?.kind === kind && now.value === value;
export function isMatch(p: OrgPerson, h: Highlight | null) {
  if (!h) return true;
  if (h.kind === 'bundle') return p.bundles.includes(h.value);
  if (h.kind === 'lob') return p.lobs.includes(h.value);
  return h.value === 'placeholder' ? !!p.placeholder : p.engagement === h.value;
}

export interface Marks {
  bundles: string[];
  lobs: string[];
  tags: {count: number; label: string; value: 'full-time' | 'placeholder' | 'rotation'}[];
}
/** Everything on a chart that can be made to stand out. */
export function marksOf(people: OrgPerson[]): Marks {
  const all = (pick: (p: OrgPerson) => string[]) => [...new Set(people.flatMap(pick))].sort((a, b) => a.localeCompare(b));
  const tags = [...ENGAGEMENTS, {label: 'Placeholders', value: 'placeholder' as const}].map(tag => ({...tag, count: people.filter(p => isMatch(p, {kind: 'tag', value: tag.value})).length}));
  return {bundles: all(p => p.bundles), lobs: all(p => p.lobs), tags: tags.filter(tag => tag.count > 0)};
}
export const has = ({bundles, lobs, tags}: Marks, {kind, value}: Highlight) => (kind === 'bundle' ? bundles.includes(value) : kind === 'lob' ? lobs.includes(value) : tags.some(tag => tag.value === value));

/** Who reports to whom; someone whose manager isn't on the chart is at the top. */
export type Teams = Map<string | null, OrgPerson[]>;
export function teamsOf(people: OrgPerson[]): Teams {
  const ids = new Set(people.map(p => p.id));
  const teams: Teams = new Map();
  people.forEach(p => {
    const manager = p.managerId && ids.has(p.managerId) ? p.managerId : null;
    teams.set(manager, [...(teams.get(manager) || []), p]);
  });
  return teams;
}
