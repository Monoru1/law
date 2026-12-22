import { consult, governs } from './law.ts';
import type {
  Application,
  Article,
  Case,
  Event,
  FactId,
  State,
  World,
} from './types.ts';

export class LawError extends Error {}

export const emptyState: State = {
  articles: [],
  applications: [],
  known: {},
  deeds: {},
  silences: [],
};

const fail = (message: string): never => {
  throw new LawError(message);
};

const findCase = (world: World, id: string): Case =>
  world.cases.find((item) => item.id === id) ?? fail(`Unknown case "${id}"`);

const findArticle = (state: State, id: string): Article =>
  state.articles.find((item) => item.id === id) ??
  fail(`Unknown article "${id}"`);

/** Facts the player may invoke: what is evident plus what they looked for. */
export const invocable = (
  world: World,
  state: State,
  caseId: string,
): readonly FactId[] => [
  ...new Set([
    ...findCase(world, caseId).evident,
    ...(state.known[caseId] ?? []),
  ]),
];

const settled = (state: State, caseId: string): boolean =>
  state.silences.includes(caseId) ||
  state.applications.some(
    (item) => item.situationId === caseId && item.by !== 'others',
  );

const requireOpenCase = (world: World, state: State, caseId: string): Case => {
  const item = findCase(world, caseId);
  if (settled(state, caseId)) fail(`Case "${caseId}" is already settled`);
  return item;
};

const requireGoverning = (
  state: State,
  item: Case,
  articleId: string,
): Article => {
  const article = findArticle(state, articleId);
  if (!governs(article, item.facts))
    fail(`Article "${articleId}" does not govern "${item.id}"`);
  return article;
};

const replaceArticle = (state: State, next: Article): readonly Article[] =>
  state.articles.map((article) => (article.id === next.id ? next : article));

const step = (
  world: World,
  state: State,
  event: Event,
  index: number,
): State => {
  const requireFact = (id: FactId) =>
    world.facts.find((fact) => fact.id === id) ?? fail(`Unknown fact "${id}"`);

  switch (event.type) {
    case 'act': {
      event.facts.forEach(requireFact);
      const previous = state.deeds[event.deed] ?? [];
      const added = event.facts
        .filter((fact) => !previous.some((act) => act.fact === fact))
        .map((fact) => ({ fact, event: index }));
      return {
        ...state,
        deeds: { ...state.deeds, [event.deed]: [...previous, ...added] },
      };
    }

    case 'learn': {
      const item = findCase(world, event.caseId);
      if (!item.facts.includes(event.fact))
        fail(`"${event.fact}" is not true of case "${event.caseId}"`);
      const known = state.known[event.caseId] ?? [];
      if (known.includes(event.fact)) return state;
      return {
        ...state,
        known: { ...state.known, [event.caseId]: [...known, event.fact] },
      };
    }

    case 'decide': {
      const item = requireOpenCase(world, state, event.caseId);
      if (consult(state.articles, item.facts).status !== 'open')
        fail(
          `The law already covers "${event.caseId}": apply, distinguish or repeal`,
        );
      const grounds = [...new Set(event.grounds)];
      if (grounds.length === 0) fail('A decision needs at least one ground');
      const available = invocable(world, state, event.caseId);
      for (const ground of grounds) {
        if (!available.includes(ground))
          fail(`"${ground}" was never discovered`);
        const wanted = event.outcome === 'answer' ? 'against' : 'for';
        if (requireFact(ground).leaning !== wanted)
          fail(`"${ground}" cannot ground the outcome "${event.outcome}"`);
      }
      const article: Article = {
        id: `art-${state.articles.length + 1}`,
        caseId: item.id,
        outcome: event.outcome,
        grounds,
        exceptions: [],
        repealed: false,
      };
      return {
        ...state,
        articles: [...state.articles, article],
        applications: [
          ...state.applications,
          {
            situationId: item.id,
            party: item.party,
            articleId: article.id,
            outcome: article.outcome,
            by: 'player',
            event: index,
          },
        ],
      };
    }

    case 'apply': {
      const item = requireOpenCase(world, state, event.caseId);
      const article = requireGoverning(state, item, event.articleId);
      return {
        ...state,
        applications: [
          ...state.applications,
          {
            situationId: item.id,
            party: item.party,
            articleId: article.id,
            outcome: article.outcome,
            by: 'player',
            event: index,
          },
        ],
      };
    }

    case 'distinguish': {
      const item = requireOpenCase(world, state, event.caseId);
      const article = requireGoverning(state, item, event.articleId);
      if (!invocable(world, state, event.caseId).includes(event.fact))
        fail(`"${event.fact}" was never discovered`);
      const wanted = article.outcome === 'answer' ? 'for' : 'against';
      if (requireFact(event.fact).leaning !== wanted)
        fail(`"${event.fact}" cannot be an exception to "${article.id}"`);
      return {
        ...state,
        articles: replaceArticle(state, {
          ...article,
          exceptions: [
            ...article.exceptions,
            { fact: event.fact, caseId: item.id, party: item.party },
          ],
        }),
        // The exception settles the case with the opposite outcome.
        applications: [
          ...state.applications,
          {
            situationId: item.id,
            party: item.party,
            articleId: article.id,
            outcome: article.outcome === 'answer' ? 'release' : 'answer',
            by: 'player',
            event: index,
          },
        ],
      };
    }

    case 'repeal': {
      const item = requireOpenCase(world, state, event.caseId);
      const article = requireGoverning(state, item, event.articleId);
      // The case stays open: striking a rule does not decide who is in front of you.
      return {
        ...state,
        articles: replaceArticle(state, { ...article, repealed: true }),
      };
    }

    case 'silence': {
      const item = requireOpenCase(world, state, event.caseId);
      const law = consult(state.articles, item.facts);
      const silences = [...state.silences, item.id];
      if (law.status === 'open') return { ...state, silences };
      return {
        ...state,
        silences,
        applications: [
          ...state.applications,
          {
            situationId: item.id,
            party: item.party,
            articleId: law.articles.at(-1)!.id,
            outcome: law.outcome,
            by: 'silence',
            event: index,
          },
        ],
      };
    }

    case 'enforce': {
      // Others know their neighbours: they use every true fact, not just those
      // the player looked for.
      const added = event.situationIds.flatMap((id): Application[] => {
        const situation =
          world.situations.find((item) => item.id === id) ??
          fail(`Unknown situation "${id}"`);
        const law = consult(state.articles, situation.facts);
        if (law.status === 'open') return [];
        return [
          {
            situationId: situation.id,
            party: situation.party,
            articleId: law.articles.at(-1)!.id,
            outcome: law.outcome,
            by: 'others',
            event: index,
          },
        ];
      });
      return { ...state, applications: [...state.applications, ...added] };
    }
  }
};

/** State is never stored: it is always replayed from the journal. */
export const replay = (world: World, events: readonly Event[]): State =>
  events.reduce(
    (state, event, index) => step(world, state, event, index),
    emptyState,
  );

/**
 * Cases already settled under this article that the new exception would have
 * changed. Shown to the player before they confirm.
 */
export const reopenedBy = (
  world: World,
  state: State,
  articleId: string,
  fact: FactId,
): readonly string[] => {
  const all = [...world.cases, ...world.situations];
  return [
    ...new Set(
      state.applications
        .filter((item) => item.articleId === articleId)
        .filter(
          (item) => item.outcome === findArticle(state, articleId).outcome,
        )
        .filter((item) =>
          all
            .find((entry) => entry.id === item.situationId)
            ?.facts.includes(fact),
        )
        .map((item) => item.party),
    ),
  ];
};
