import { describe, expect, it } from 'vitest';
import {
  consult,
  deserialize,
  invocable,
  LawError,
  mirror,
  reliance,
  reopenedBy,
  replay,
  serialize,
  type Event,
} from '../src/index.ts';
import { world } from './fixture.ts';

const decideTook: Event = {
  type: 'decide',
  caseId: 'bread',
  outcome: 'answer',
  grounds: ['took'],
};

describe('writing the law', () => {
  it('turns a decision and its reason into a rule for everyone', () => {
    const state = replay(world, [decideTook]);
    expect(state.articles).toHaveLength(1);
    expect(consult(state.articles, ['took', 'gave-back'])).toMatchObject({
      status: 'settled',
      outcome: 'answer',
    });
    expect(consult(state.articles, ['hid-it']).status).toBe('open');
  });

  it('refuses a reason the player never discovered', () => {
    const hidden: Event = { ...decideTook, grounds: ['hid-it'] };
    expect(() => replay(world, [hidden])).toThrow(LawError);
    const looked: Event = { type: 'learn', caseId: 'bread', fact: 'hid-it' };
    expect(replay(world, [looked, hidden]).articles).toHaveLength(1);
  });

  it('refuses to discover something untrue', () => {
    expect(() =>
      replay(world, [{ type: 'learn', caseId: 'bread', fact: 'gave-back' }]),
    ).toThrow(LawError);
  });

  it('refuses a reason that argues the other way, or none at all', () => {
    expect(() =>
      replay(world, [{ ...decideTook, outcome: 'release' }]),
    ).toThrow(LawError);
    expect(() => replay(world, [{ ...decideTook, grounds: [] }])).toThrow(
      LawError,
    );
  });

  it('does not let the player ignore a rule they already wrote', () => {
    expect(() =>
      replay(world, [
        decideTook,
        {
          type: 'decide',
          caseId: 'apple',
          outcome: 'answer',
          grounds: ['took'],
        },
      ]),
    ).toThrow(/already covers/);
  });

  it('settles a case once', () => {
    expect(() =>
      replay(world, [
        decideTook,
        { type: 'apply', caseId: 'bread', articleId: 'art-1' },
      ]),
    ).toThrow(/already settled/);
  });
});

describe('living with the law', () => {
  it('records an exception, who it was for, and who it comes too late for', () => {
    const before: Event[] = [
      decideTook,
      { type: 'enforce', situationIds: ['coat', 'soup'] },
      { type: 'learn', caseId: 'apple', fact: 'hungry' },
    ];
    const state = replay(world, before);
    expect(reopenedBy(world, state, 'art-1', 'hungry')).toEqual(['ada', 'dee']);

    const after = replay(world, [
      ...before,
      {
        type: 'distinguish',
        caseId: 'apple',
        articleId: 'art-1',
        fact: 'hungry',
      },
    ]);
    expect(after.articles[0]!.exceptions).toEqual([
      { fact: 'hungry', caseId: 'apple', party: 'ben' },
    ]);
    expect(after.applications.at(-1)).toMatchObject({
      party: 'ben',
      outcome: 'release',
    });
    expect(consult(after.articles, ['took', 'hungry']).status).toBe('open');
  });

  it('keeps the case open after a repeal, and names those who paid for the rule', () => {
    const events: Event[] = [
      decideTook,
      { type: 'enforce', situationIds: ['coat'] },
      { type: 'repeal', caseId: 'apple', articleId: 'art-1' },
    ];
    const state = replay(world, events);
    expect(reliance(state, 'art-1')).toEqual(['ada', 'cy']);
    expect(consult(state.articles, ['took']).status).toBe('open');
    const redone = replay(world, [
      ...events,
      { type: 'learn', caseId: 'apple', fact: 'gave-back' },
      {
        type: 'decide',
        caseId: 'apple',
        outcome: 'release',
        grounds: ['gave-back'],
      },
    ]);
    expect(redone.articles.map((article) => article.repealed)).toEqual([
      true,
      false,
    ]);
  });

  it('lets the law decide when the player stays silent', () => {
    const state = replay(world, [
      decideTook,
      { type: 'silence', caseId: 'apple' },
    ]);
    expect(state.applications.at(-1)).toMatchObject({
      party: 'ben',
      outcome: 'answer',
      by: 'silence',
    });
    const noLaw = replay(world, [{ type: 'silence', caseId: 'bread' }]);
    expect(noLaw.applications).toEqual([]);
    expect(noLaw.silences).toEqual(['bread']);
  });

  it('is applied by others with facts the player never looked for', () => {
    const state = replay(world, [
      { type: 'learn', caseId: 'bread', fact: 'hid-it' },
      { ...decideTook, grounds: ['took', 'hid-it'] },
      { type: 'enforce', situationIds: ['coat', 'soup'] },
    ]);
    expect(invocable(world, state, 'bread')).toEqual(['took', 'hid-it']);
    expect(
      state.applications
        .filter((item) => item.by === 'others')
        .map((item) => item.party),
    ).toEqual(['cy']);
  });

  it('lets the most recent article prevail in a conflict, and shows both', () => {
    const state = replay(world, [
      { type: 'learn', caseId: 'bread', fact: 'hungry' },
      {
        type: 'decide',
        caseId: 'bread',
        outcome: 'release',
        grounds: ['hungry'],
      },
    ]);
    const older = {
      ...state.articles[0]!,
      id: 'older',
      outcome: 'answer',
      grounds: ['took'],
    } as const;
    const law = consult([older, ...state.articles], ['took', 'hungry']);
    expect(law).toMatchObject({ status: 'conflict', outcome: 'release' });
    expect(law.status !== 'open' && law.articles).toHaveLength(2);
  });
});

describe('the mirror', () => {
  it('holds only recorded acts against the player, with their source', () => {
    const events: Event[] = [
      { type: 'act', deed: 'purse', facts: ['took'] },
      decideTook,
    ];
    const [charge] = mirror(replay(world, events), 'purse');
    expect(charge).toMatchObject({
      prevails: true,
      proof: [{ fact: 'took', event: 0 }],
    });
  });

  it('says nothing about a player who did nothing', () => {
    expect(mirror(replay(world, [decideTook]), 'purse')).toEqual([]);
    const other: Event = { type: 'act', deed: 'purse', facts: ['hid-it'] };
    expect(mirror(replay(world, [other, decideTook]), 'purse')).toEqual([]);
  });

  it('grants the player the exceptions they wrote for someone else', () => {
    const state = replay(world, [
      { type: 'act', deed: 'purse', facts: ['took', 'hungry'] },
      decideTook,
      { type: 'learn', caseId: 'apple', fact: 'hungry' },
      {
        type: 'distinguish',
        caseId: 'apple',
        articleId: 'art-1',
        fact: 'hungry',
      },
    ]);
    expect(mirror(state, 'purse')).toEqual([]);
  });
});

describe('saving', () => {
  it('replays to the same state', () => {
    const events: Event[] = [decideTook, { type: 'silence', caseId: 'apple' }];
    expect(replay(world, deserialize(serialize(events)))).toEqual(
      replay(world, events),
    );
  });

  it.each([
    '',
    '{}',
    'null',
    '{"version":9,"events":[]}',
    '{"version":1,"events":[{"type":"x"}]}',
  ])('rejects %j', (text) => {
    expect(() => deserialize(text)).toThrow(LawError);
  });
});
