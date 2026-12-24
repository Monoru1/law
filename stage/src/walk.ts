import { Director, type Host } from './director.ts';
import { createRandom } from './random.ts';
import type { Cue, SceneDef } from './types.ts';

export interface Walk {
  readonly beats: readonly string[];
  readonly choices: readonly string[];
  readonly lines: ReadonlySet<string>;
  readonly sets: ReadonlySet<string>;
}

/**
 * Plays a scene without a screen, as fast as possible. `pick` receives the
 * options on offer and returns the index of the one to take.
 */
export const walk = (
  scene: SceneDef,
  pick: (count: number, ids: readonly string[]) => number,
  hooks: Pick<Partial<Host>, 'chosen' | 'noticed' | 'perform'> = {},
  notice: () => string | undefined = () => undefined,
): Walk => {
  const beats: string[] = [];
  const choices: string[] = [];
  const lines = new Set<string>();
  const sets = new Set<string>();
  let offered: readonly string[] = [];
  let over = false;
  // The director reads beats by name: that is enough to follow it.
  const watched: SceneDef = {
    ...scene,
    beats: new Proxy(scene.beats, {
      get: (all, id: string) => {
        beats.push(id);
        return all[id];
      },
    }),
  };
  const director = new Director(watched, {
    lineLength: () => 0.01,
    clipLength: () => undefined,
    perform(cue: Cue) {
      if (cue.do === 'say' || cue.do === 'caption') lines.add(cue.line);
      if (cue.do === 'set') sets.add(cue.id);
      hooks.perform?.(cue);
    },
    offer(options) {
      offered = options.map((option) => option.id);
      for (const { line, note } of options) {
        lines.add(line);
        if (note) lines.add(note);
      }
    },
    chosen: (option) => hooks.chosen?.(option),
    noticed(spot) {
      lines.add(spot.line);
      hooks.noticed?.(spot);
    },
    ended: () => (over = true),
  });
  for (let turn = 0; !over; turn++) {
    if (turn > 20000)
      throw new Error(
        `${scene.id}: never ends (${beats.slice(-6).join(' > ')})`,
      );
    if (offered.length > 0) {
      const spot = notice();
      if (spot) {
        director.observe(spot, true, 2);
        director.observe(undefined, false, 0);
      }
      const id = offered[pick(offered.length, offered)]!;
      choices.push(id);
      director.choose(id);
    }
    director.update(60);
  }
  return { beats, choices, lines, sets };
};

export interface Report {
  readonly games: number;
  readonly errors: readonly string[];
  /** How many games went through each beat. */
  readonly beats: ReadonlyMap<string, number>;
  readonly endings: ReadonlyMap<string, number>;
}

/**
 * Plays many different games and reports what breaks: missing lines or sets,
 * broken links, beats nobody ever reaches.
 */
export const checkScene = (
  create: () => {
    readonly scene: SceneDef;
    readonly hooks?: Pick<Partial<Host>, 'chosen' | 'noticed' | 'perform'>;
    /** Extra checks once a game is over. */
    readonly after?: (game: Walk) => readonly string[];
  },
  known: {
    readonly lines: ReadonlySet<string>;
    readonly sets?: ReadonlySet<string>;
  },
  games = 500,
): Report => {
  const errors = new Set<string>();
  const beats = new Map<string, number>();
  const endings = new Map<string, number>();
  const random = createRandom(7);
  for (let i = 0; i < games; i++) {
    const { scene, hooks, after } = create();
    const spots = scene.spots.map((spot) => spot.id);
    try {
      const game = walk(
        scene,
        (count) => Math.floor(random() * count),
        hooks,
        () =>
          random() < 0.4
            ? spots[Math.floor(random() * spots.length)]
            : undefined,
      );
      for (const line of game.lines)
        if (!known.lines.has(line)) errors.add(`missing line "${line}"`);
      if (known.sets)
        for (const set of game.sets)
          if (!known.sets.has(set)) errors.add(`missing set "${set}"`);
      for (const id of new Set(game.beats))
        beats.set(id, (beats.get(id) ?? 0) + 1);
      const last = game.beats.at(-1)!;
      endings.set(last, (endings.get(last) ?? 0) + 1);
      for (const error of after?.(game) ?? []) errors.add(error);
    } catch (error) {
      errors.add(error instanceof Error ? error.message : String(error));
    }
    if (i === games - 1)
      for (const id of Object.keys(scene.beats))
        if (!beats.has(id)) errors.add(`${id}: never reached`);
  }
  return { games, errors: [...errors], beats, endings };
};
