import type { Article, FactId, Outcome, State } from './types.ts';

const includesAll = (
  facts: readonly FactId[],
  wanted: readonly FactId[],
): boolean => wanted.every((fact) => facts.includes(fact));

/** An article governs a set of facts when its grounds hold and no exception does. */
export const governs = (article: Article, facts: readonly FactId[]): boolean =>
  !article.repealed &&
  includesAll(facts, article.grounds) &&
  !article.exceptions.some((exception) => facts.includes(exception.fact));

export type Consultation =
  | { readonly status: 'open' }
  | {
      readonly status: 'settled';
      readonly outcome: Outcome;
      readonly articles: readonly Article[];
    }
  | {
      readonly status: 'conflict';
      /** The most recent article prevails; both sides must still be shown. */
      readonly outcome: Outcome;
      readonly articles: readonly Article[];
    };

/** What does the law, as it stands, say about these facts? */
export const consult = (
  articles: readonly Article[],
  facts: readonly FactId[],
): Consultation => {
  const governing = articles.filter((article) => governs(article, facts));
  const last = governing.at(-1);
  if (!last) return { status: 'open' };
  const conflict = governing.some(
    (article) => article.outcome !== last.outcome,
  );
  return {
    status: conflict ? 'conflict' : 'settled',
    outcome: last.outcome,
    articles: governing,
  };
};

/** People who were already treated under an article: the price of repealing it. */
export const reliance = (
  state: State,
  articleId: string,
): readonly string[] => [
  ...new Set(
    state.applications
      .filter((application) => application.articleId === articleId)
      .map((application) => application.party),
  ),
];

export interface Charge {
  readonly article: Article;
  readonly prevails: boolean;
  /** For each ground, the event in which the player actually did it. */
  readonly proof: readonly { readonly fact: FactId; readonly event: number }[];
}

/**
 * Reads the player's own law against the player's own recorded acts.
 * Cannot cite anything that is not in the journal.
 */
export const mirror = (state: State, deed: string): readonly Charge[] => {
  const acts = state.deeds[deed] ?? [];
  const facts = acts.map((act) => act.fact);
  const consultation = consult(state.articles, facts);
  if (consultation.status === 'open') return [];
  return consultation.articles.map((article) => ({
    article,
    prevails: article.outcome === consultation.outcome,
    proof: article.grounds.map((fact) => ({
      fact,
      event: acts.find((act) => act.fact === fact)!.event,
    })),
  }));
};
