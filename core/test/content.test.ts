import { describe, expect, it } from 'vitest';
import {
  audit,
  englishArticle,
  frenchArticle,
  renderArticle,
  replay,
  type Article,
  type LawPhrases,
} from '../src/index.ts';
import { world } from './fixture.ts';

const fr: LawPhrases = {
  facts: {
    took: 'a pris',
    'hid-it': 's’en est caché',
    hungry: 'avait faim',
    'gave-back': 'a rendu',
  },
  article: frenchArticle,
};
const en: LawPhrases = {
  facts: {
    took: 'took it',
    'hid-it': 'hid it',
    hungry: 'was hungry',
    'gave-back': 'gave it back',
  },
  article: englishArticle,
};
const article: Article = {
  id: 'art-1',
  caseId: 'bread',
  outcome: 'answer',
  grounds: ['took', 'hid-it'],
  exceptions: [{ fact: 'hungry', caseId: 'apple', party: 'ben' }],
  repealed: false,
};

describe('languages', () => {
  it('lets each language build its own sentence', () => {
    expect(renderArticle(article, fr)).toBe(
      'Quiconque a pris et s’en est caché doit en répondre. Sauf qui avait faim.',
    );
    expect(renderArticle(article, en)).toBe(
      'Whoever took it and hid it must answer for it. Except whoever was hungry.',
    );
  });

  it('fails loudly on a missing phrase', () => {
    expect(() => renderArticle(article, { ...en, facts: {} })).toThrow(/took/);
  });
});

describe('content audit', () => {
  const deeds = { purse: [['took'], ['took', 'hid-it']] };
  const locales = { fr: fr.facts, en: en.facts };

  it('accepts the fixture and lists decisions without consequence', () => {
    const result = audit({ world, deeds, locales, maxGrounds: 2 });
    expect(result.errors).toEqual([]);
    expect(result.dead).toEqual([
      { caseId: 'apple', outcome: 'release', grounds: ['hungry', 'gave-back'] },
      { caseId: 'apple', outcome: 'release', grounds: ['gave-back'] },
    ]);
  });

  it('reports broken references and missing translations', () => {
    const broken = {
      ...world,
      situations: [{ id: 'x', party: 'x', facts: ['nope'] }],
    };
    const { errors } = audit({
      world: broken,
      deeds,
      locales: { ...locales, en: { took: 'took it' } },
      maxGrounds: 1,
    });
    expect(errors).toContain('x: unknown fact "nope"');
    expect(errors).toContain('en: no phrase for "hungry"');
  });

  it('can replay every first decision the fixture allows', () => {
    for (const grounds of [['took'], ['hid-it'], ['took', 'hid-it']])
      expect(() =>
        replay(world, [
          { type: 'learn', caseId: 'bread', fact: 'hid-it' },
          { type: 'decide', caseId: 'bread', outcome: 'answer', grounds },
          { type: 'enforce', situationIds: ['coat', 'soup'] },
        ]),
      ).not.toThrow();
  });
});
