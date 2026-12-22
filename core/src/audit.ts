import { consult } from './law.ts';
import type { Article, FactId, Outcome, World } from './types.ts';

export interface AuditInput {
  readonly world: World;
  /** Every combination of facts the player's own acts can produce, per deed. */
  readonly deeds: Readonly<Record<string, readonly (readonly FactId[])[]>>;
  readonly locales: Readonly<Record<string, Readonly<Record<FactId, string>>>>;
  readonly maxGrounds: number;
}

export interface Audit {
  readonly errors: readonly string[];
  /**
   * Decisions the player can make that nothing ever tests again. Not an error:
   * a list of consequences still to be written.
   */
  readonly dead: readonly {
    caseId: string;
    outcome: Outcome;
    grounds: readonly FactId[];
  }[];
}

const combinations = <T>(items: readonly T[], max: number): T[][] => {
  const result: T[][] = [];
  const walk = (start: number, picked: T[]) => {
    if (picked.length > 0) result.push(picked);
    if (picked.length === max) return;
    for (let i = start; i < items.length; i++)
      walk(i + 1, [...picked, items[i]!]);
  };
  walk(0, []);
  return result;
};

export const audit = ({
  world,
  deeds,
  locales,
  maxGrounds,
}: AuditInput): Audit => {
  const errors: string[] = [];
  const ids = new Set(world.facts.map((fact) => fact.id));
  if (ids.size !== world.facts.length) errors.push('Duplicate fact id');

  const everything = [...world.cases, ...world.situations];
  if (new Set(everything.map((item) => item.id)).size !== everything.length)
    errors.push('Duplicate case or situation id');
  for (const item of everything)
    for (const fact of item.facts)
      if (!ids.has(fact)) errors.push(`${item.id}: unknown fact "${fact}"`);
  for (const item of world.cases)
    for (const fact of item.evident)
      if (!item.facts.includes(fact))
        errors.push(`${item.id}: evident but untrue "${fact}"`);
  for (const [deed, variants] of Object.entries(deeds))
    for (const fact of variants.flat())
      if (!ids.has(fact)) errors.push(`${deed}: unknown fact "${fact}"`);
  for (const [locale, phrases] of Object.entries(locales))
    for (const id of ids)
      if (!phrases[id]) errors.push(`${locale}: no phrase for "${id}"`);

  const dead: Audit['dead'][number][] = [];
  world.cases.forEach((item, index) => {
    const later = [
      ...world.cases.slice(index + 1).map((entry) => entry.facts),
      ...world.situations.map((entry) => entry.facts),
      ...Object.values(deeds).flat(),
    ];
    for (const outcome of ['answer', 'release'] as const) {
      const wanted = outcome === 'answer' ? 'against' : 'for';
      const usable = world.facts
        .filter(
          (fact) => fact.leaning === wanted && item.facts.includes(fact.id),
        )
        .map((fact) => fact.id);
      for (const grounds of combinations(usable, maxGrounds)) {
        const article: Article = {
          id: 'audit',
          caseId: item.id,
          outcome,
          grounds,
          exceptions: [],
          repealed: false,
        };
        if (!later.some((facts) => consult([article], facts).status !== 'open'))
          dead.push({ caseId: item.id, outcome, grounds });
      }
    }
  });
  return { errors, dead };
};
