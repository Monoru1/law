import type { Article, FactId, Outcome } from './types.ts';

/**
 * Each language owns its grammar: a catalogue supplies phrases for facts and
 * a function that assembles an article. Never concatenate translated text
 * outside of a catalogue.
 */
export interface LawPhrases {
  /** Verb phrase that follows "whoever": "saw", "kept silent". */
  readonly facts: Readonly<Record<FactId, string>>;
  readonly article: (
    outcome: Outcome,
    grounds: readonly string[],
    exceptions: readonly string[],
  ) => string;
}

export const renderArticle = (
  article: Article,
  phrases: LawPhrases,
): string => {
  const phrase = (fact: FactId): string => {
    const text = phrases.facts[fact];
    if (text === undefined)
      throw new Error(`Missing phrase for fact "${fact}"`);
    return text;
  };
  return phrases.article(
    article.outcome,
    article.grounds.map(phrase),
    article.exceptions.map((exception) => phrase(exception.fact)),
  );
};

const listing = (locale: string, type: 'conjunction' | 'disjunction') => {
  const format = new Intl.ListFormat(locale, { type, style: 'long' });
  return (items: readonly string[]) => format.format(items);
};

export const frenchArticle: LawPhrases['article'] = (
  outcome,
  grounds,
  exceptions,
) => {
  const rule = `Quiconque ${listing('fr', 'conjunction')(grounds)} ${
    outcome === 'answer' ? 'doit en répondre' : 'n’a pas à en répondre'
  }.`;
  return exceptions.length === 0
    ? rule
    : `${rule} Sauf qui ${listing('fr', 'disjunction')(exceptions)}.`;
};

export const englishArticle: LawPhrases['article'] = (
  outcome,
  grounds,
  exceptions,
) => {
  const rule = `Whoever ${listing('en', 'conjunction')(grounds)} ${
    outcome === 'answer' ? 'must answer for it' : 'need not answer for it'
  }.`;
  return exceptions.length === 0
    ? rule
    : `${rule} Except whoever ${listing('en', 'disjunction')(exceptions)}.`;
};
