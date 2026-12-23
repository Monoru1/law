import { describe, expect, it } from 'vitest';
import {
  Actor,
  checkScene,
  Director,
  moods,
  walk,
  type Beat,
  type Cue,
  type Host,
  type Option,
  type Pose,
  type SceneDef,
  type Snapshot,
} from '../src/index.ts';

const sees = { front: [0, -0.4], table: [0, 0.6], side: [0.9, 0] } as const;
const perform = (actor: Actor, seconds: number): Pose[] =>
  Array.from({ length: Math.round(seconds * 60) }, () => actor.update(1 / 60));
const blinks = (poses: readonly Pose[]): number[] =>
  poses.flatMap((pose, i) =>
    pose.lids > 0.9 && (poses[i - 1]?.lids ?? 0) <= 0.9 ? [i] : [],
  );

describe('actors', () => {
  it.each(Object.keys(moods))(
    '%s: lives for five minutes without freezing or breaking',
    (mood) => {
      const poses = perform(new Actor({ id: 'a', sees }, { mood }), 300);
      const reach = poses.reduce(
        (most, pose) => Math.max(most, ...Object.values(pose).map(Math.abs)),
        0,
      );
      expect(reach).toBeLessThanOrEqual(1.2);
      const every = 300 / blinks(poses).length;
      expect(every).toBeGreaterThan(1);
      expect(every).toBeLessThan(8);
      // Never a still image: the chest moves within any two seconds.
      for (let i = 0; i + 120 < poses.length; i += 120) {
        const chest = poses.slice(i, i + 120).map((pose) => pose.breath);
        expect(Math.max(...chest) - Math.min(...chest)).toBeGreaterThan(0.05);
      }
    },
  );

  it('never blink or breathe in step with each other', () => {
    const cast = ['a', 'b', 'c', 'd'].map((id) =>
      perform(new Actor({ id, sees }, { mood: 'waiting' }), 120),
    );
    const [first, second] = cast.map((poses) => new Set(blinks(poses)));
    const shared = [...first!].filter((frame) => second!.has(frame)).length;
    expect(shared).toBeLessThan(first!.size / 4);
    const starts = cast.map((poses) => poses[0]!.breath.toFixed(3));
    expect(new Set(starts).size).toBe(4);
  });

  it('is repeatable: same seed, same performance', () => {
    const run = () => perform(new Actor({ id: 'a', sees }, { seed: 7 }), 20);
    expect(run()).toEqual(run());
  });

  it('moves the eyes before the head, and closes them on the way', () => {
    const actor = new Actor({ id: 'a', sees }, { mood: 'resigned' });
    perform(actor, 3);
    actor.look('side', 4);
    const poses = perform(actor, 1);
    expect(poses[9]!.gazeX).toBeGreaterThan(poses[9]!.headX * 2);
    expect(Math.max(...poses.map((pose) => pose.lids))).toBeGreaterThan(0.9);
    expect(poses.at(-1)!.gazeX).toBeGreaterThan(0.8);
  });

  it('opens the mouth only while speaking', () => {
    const actor = new Actor({ id: 'a', sees });
    actor.speak(0.8);
    expect(perform(actor, 0.5).at(-1)!.jaw).toBeGreaterThan(0.6);
    actor.speak(0);
    expect(perform(actor, 0.5).at(-1)!.jaw).toBeLessThan(0.05);
  });
});

const scene: SceneDef = {
  id: 'test',
  start: 'in',
  spots: [
    {
      id: 'hands',
      line: 'hands',
      fact: 'dry',
      cues: [{ do: 'gesture', who: 'a', name: 'press' }],
    },
  ],
  beats: {
    in: { phase: 'ENTER_SCENE', cues: [{ do: 'wait', s: 1 }], next: 'talk' },
    talk: {
      phase: 'AMBIENT_IDLE',
      cues: [
        { do: 'say', who: 'a', line: 'hello' },
        {
          do: 'take',
          who: 'a',
          clip: 'clip',
          else: [{ do: 'gesture', who: 'a', name: 'nod' }],
        },
      ],
      decide: {
        options: ({ known }) => [
          { id: 'yes', line: 'yes', to: 'react' },
          { id: 'quiet', line: 'quiet', to: 'react' },
          ...(known.has('dry')
            ? [{ id: 'dry', line: 'dry', to: 'react' }]
            : []),
        ],
        meanwhile: [
          { after: 10, cues: [{ do: 'gesture', who: 'a', name: 'swallow' }] },
        ],
      },
    },
    react: {
      phase: 'CHARACTER_REACTION',
      cues: [{ do: 'wait', s: 1 }],
      next: 'after',
    },
    after: { phase: 'CONSEQUENCE', cues: [{ do: 'wait', s: 1 }], next: 'out' },
    out: { phase: 'EXIT_SCENE', cues: [{ do: 'wait', s: 1 }] },
  },
};

const stage = (clip?: number) => {
  const log: Cue[] = [];
  const chosen: unknown[] = [];
  let options: readonly Option[] = [];
  let ended = false;
  const host: Host = {
    lineLength: () => 2,
    clipLength: () => clip,
    perform: (cue) => log.push(cue),
    offer: (next) => (options = next),
    chosen: (option) => chosen.push(option),
    noticed: () => {},
    ended: () => (ended = true),
  };
  const director = new Director(scene, host);
  const run = (seconds: number) => {
    const states = new Set<string>();
    for (let i = 0; i < seconds * 30; i++) {
      director.update(1 / 30);
      states.add(director.state);
    }
    return [...states];
  };
  return {
    director,
    run,
    log,
    chosen,
    options: () => options.map((o) => o.id),
    ended: () => ended,
  };
};

describe('director', () => {
  it('goes through all nine states', () => {
    const s = stage();
    const states = [s.director.state, ...s.run(1.5), ...s.run(3)];
    s.director.observe(undefined, true, 0.1);
    states.push(s.director.state);
    s.director.observe(undefined, false, 0.1);
    s.director.choose('yes');
    states.push(s.director.state, ...s.run(5));
    expect(s.ended()).toBe(true);
    expect(new Set(states)).toEqual(
      new Set([
        'ENTER_SCENE',
        'CHARACTER_SPEAKING',
        'WAITING_FOR_DECISION',
        'PLAYER_OBSERVING',
        'PLAYER_DECISION',
        'CHARACTER_REACTION',
        'CONSEQUENCE',
        'EXIT_SCENE',
      ]),
    );
    const quiet = stage(3);
    quiet.run(3.5);
    expect(quiet.director.state).toBe('AMBIENT_IDLE');
  });

  it('waits forever, keeps people busy, and reports no thinking time', () => {
    const fast = stage();
    fast.run(4);
    fast.director.choose('quiet');
    const slow = stage();
    slow.run(3600);
    expect(slow.options()).toEqual(['yes', 'quiet']);
    expect(slow.log).toContainEqual({
      do: 'gesture',
      who: 'a',
      name: 'swallow',
    });
    slow.director.choose('quiet');
    expect(slow.chosen).toEqual(fast.chosen);
  });

  it('refuses choices that are not on offer', () => {
    const s = stage();
    expect(s.director.choose('yes')).toBe(false);
    s.run(4);
    expect(s.director.choose('dry')).toBe(false);
    expect(s.director.choose('yes')).toBe(true);
    expect(s.director.choose('quiet')).toBe(false);
  });

  it('turns something noticed into a new option, even at the last moment', () => {
    const s = stage();
    s.run(4);
    s.director.observe('hands', true, 0.5);
    s.director.observe(undefined, true, 0.5);
    s.director.observe('hands', true, 0.8);
    expect(s.options()).not.toContain('dry');
    s.director.observe('hands', true, 0.4);
    expect(s.options()).toContain('dry');
    s.run(0.1);
    expect(s.log).toContainEqual({ do: 'gesture', who: 'a', name: 'press' });
  });

  it('plays a take when it is ready, and acts live when it is not', () => {
    const live = stage();
    live.run(4);
    expect(live.log.some((cue) => cue.do === 'take')).toBe(false);
    expect(live.log).toContainEqual({ do: 'gesture', who: 'a', name: 'nod' });
    const filmed = stage(3);
    filmed.run(4);
    expect(filmed.log.some((cue) => cue.do === 'take')).toBe(true);
    expect(filmed.log.some((cue) => cue.do === 'gesture')).toBe(false);
  });

  it('skips a line but never a decision', () => {
    const s = stage();
    s.run(1.2);
    s.director.advance();
    s.run(0.2);
    expect(s.options()).toHaveLength(2);
    s.director.advance();
    s.run(1);
    expect(s.options()).toHaveLength(2);
  });
});

describe('scene check', () => {
  it('accepts a complete scene and names what is missing', () => {
    const lines = new Set(['hello', 'yes', 'quiet', 'dry', 'hands']);
    expect(checkScene(() => ({ scene }), { lines }, 60).errors).toEqual([]);
    lines.delete('dry');
    const broken = {
      ...scene,
      beats: { ...scene.beats, lost: scene.beats.out! },
    };
    expect(
      [...checkScene(() => ({ scene: broken }), { lines }, 60).errors].sort(),
    ).toEqual(['lost: never reached', 'missing line "dry"']);
  });

  it('names a broken link and a story that never ends', () => {
    const beat = (next: string): Beat => ({
      phase: 'AMBIENT_IDLE',
      cues: [],
      next,
    });
    const run = (beats: SceneDef['beats']) =>
      checkScene(
        () => ({ scene: { id: 'x', start: 'a', beats, spots: [] } }),
        { lines: new Set() },
        1,
      ).errors.join();
    expect(run({ a: beat('nowhere') })).toContain('unknown beat "nowhere"');
    expect(
      run({ a: { ...beat('a'), cues: [{ do: 'wait', s: 90 }] } }),
    ).toContain('never ends');
  });
});

describe('a long story', () => {
  const night: SceneDef = {
    id: 'night',
    start: 'road',
    spots: [],
    beats: {
      road: {
        phase: 'AMBIENT_IDLE',
        cues: [],
        decide: {
          options: () => [
            { id: 'stop', line: 'stop', to: 'stopped' },
            { id: 'go', line: 'go', to: 'house', quick: true },
          ],
        },
      },
      stopped: {
        phase: 'CONSEQUENCE',
        cues: [{ do: 'mark', id: 'helped' }],
        next: 'house',
      },
      house: {
        phase: 'ENTER_SCENE',
        save: 'house',
        cues: ({ marks }) => [
          { do: 'set', id: marks.has('helped') ? 'warm' : 'cold', how: 'cut' },
        ],
        next: ({ choices }) => (choices.includes('stop') ? 'thanked' : 'end'),
      },
      thanked: { phase: 'CONSEQUENCE', cues: [], next: 'end' },
      end: { phase: 'EXIT_SCENE', cues: [] },
    },
  };

  it('remembers what was done, and changes with it', () => {
    const [helped, passed] = [walk(night, () => 0), walk(night, () => 1)];
    expect([...helped.sets]).toEqual(['warm']);
    expect(helped.beats).toContain('thanked');
    expect([...passed.sets]).toEqual(['cold']);
    expect(passed.beats).not.toContain('thanked');
  });

  it('resumes from a chapter exactly as it was left', () => {
    let saved: Snapshot | undefined;
    const host = (sets: string[]): Host => ({
      lineLength: () => 0,
      clipLength: () => undefined,
      perform: (cue) => void (cue.do === 'set' && sets.push(cue.id)),
      offer: () => undefined,
      chosen: () => undefined,
      noticed: () => undefined,
      checkpoint: (_, snapshot) => (saved = snapshot),
      ended: () => undefined,
    });
    const first = new Director(night, host([]));
    first.update(0.1);
    first.choose('stop');
    first.update(2);
    expect(saved).toMatchObject({ beat: 'house', marks: ['helped'] });
    const sets: string[] = [];
    const again = new Director(
      night,
      host(sets),
      JSON.parse(JSON.stringify(saved)) as Snapshot,
    );
    again.update(1);
    expect(sets).toEqual(['warm']);
    expect(again.state).toBe('EXIT_SCENE');
  });
});
