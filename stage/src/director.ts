import type {
  Beat,
  Context,
  Cue,
  Option,
  SceneDef,
  SceneState,
  Spot,
} from './types.ts';

/** Everything the director needs from the outside world. */
export interface Host {
  /** Seconds a line lasts: voice length, or reading time. */
  lineLength(line: string): number;
  /** Is this take downloaded and playable? Return its length, or undefined. */
  clipLength(clip: string): number | undefined;
  /** Perform a cue now. */
  perform(cue: Cue): void;
  /** Show these options, or clear them with an empty list. */
  offer(options: readonly Option[]): void;
  /** The player chose. Deliberately says nothing about how long they took. */
  chosen(option: Option): void;
  /** The player noticed something. */
  noticed(spot: Spot): void;
  ended(): void;
}

/** Silence held right after a choice, before anyone reacts. */
export const HOLD_AFTER_CHOICE = 0.9;
/** How long one must look at something to notice it. */
export const NOTICE_AFTER = 1.1;

export class Director {
  private readonly scene: SceneDef;
  private readonly host: Host;
  private beat!: Beat;
  private queue: Cue[] = [];
  private busy = 0;
  private speaking = 0;
  private options: readonly Option[] | undefined;
  private waited = 0;
  private nudge = 0;
  private side: { cues: Cue[]; busy: number }[] = [];
  private pending: { option: Option; left: number } | undefined;
  private spot: { id: string; time: number } | undefined;
  private readonly seen = new Set<string>();
  private readonly known = new Set<string>();
  private readonly choices: string[] = [];
  private lookingAway = false;
  private finished = false;

  constructor(scene: SceneDef, host: Host) {
    this.scene = scene;
    this.host = host;
    this.enter(scene.start);
  }

  get context(): Context {
    return { known: this.known, choices: this.choices };
  }

  get state(): SceneState {
    if (this.finished) return 'EXIT_SCENE';
    if (this.pending) return 'PLAYER_DECISION';
    const calm = this.beat.phase === 'AMBIENT_IDLE';
    if (this.lookingAway && (this.options || calm)) return 'PLAYER_OBSERVING';
    if (this.options) return 'WAITING_FOR_DECISION';
    if (calm && this.speaking > 0) return 'CHARACTER_SPEAKING';
    return this.beat.phase;
  }

  private enter(id: string): void {
    const beat = this.scene.beats[id];
    if (!beat) throw new Error(`${this.scene.id}: unknown beat "${id}"`);
    this.beat = beat;
    this.queue = [...beat.cues];
    this.busy = 0;
    this.options = undefined;
  }

  /** Performs one cue and returns how long the queue must wait for it. */
  private run(cue: Cue): number {
    if (cue.do === 'take') {
      const length = this.host.clipLength(cue.clip);
      if (length === undefined) {
        // Not ready: act it live. Nobody waits for a download.
        this.side.push({ cues: [...cue.else], busy: 0 });
        return 0;
      }
      this.host.perform(cue);
      return length;
    }
    if (cue.do === 'wait') return cue.s;
    if (cue.do === 'learn') this.known.add(cue.fact);
    this.host.perform(cue);
    if (cue.do === 'say') {
      const length = this.host.lineLength(cue.line);
      this.speaking = Math.max(this.speaking, length);
      return cue.over ? 0 : length;
    }
    if (cue.do === 'caption') return cue.s;
    if (cue.do === 'custom') return cue.s ?? 0;
    return 0;
  }

  /** The player's gaze. `spot` is what they are looking at, if anything. */
  observe(spotId: string | undefined, lookingAway: boolean, dt: number): void {
    this.lookingAway = lookingAway;
    if (!spotId || this.seen.has(spotId) || this.pending || this.finished) {
      this.spot = undefined;
      return;
    }
    if (this.spot?.id !== spotId) this.spot = { id: spotId, time: 0 };
    this.spot.time += dt;
    if (this.spot.time < NOTICE_AFTER) return;
    const spot = this.scene.spots.find((item) => item.id === spotId);
    this.spot = undefined;
    if (!spot) return;
    this.seen.add(spot.id);
    if (spot.fact) this.known.add(spot.fact);
    this.host.noticed(spot);
    if (spot.cues) this.side.push({ cues: [...spot.cues], busy: 0 });
    // Noticing something can give the player a new reason to invoke.
    if (this.options && this.beat.decide) {
      this.options = this.beat.decide.options(this.context);
      this.host.offer(this.options);
    }
  }

  /** Ignored unless the option is on offer right now. */
  choose(id: string): boolean {
    const option = this.options?.find((item) => item.id === id);
    if (!option || this.pending) return false;
    this.pending = { option, left: HOLD_AFTER_CHOICE };
    this.options = undefined;
    this.side = [];
    this.choices.push(option.id);
    this.host.offer([]);
    this.host.chosen(option);
    return true;
  }

  /** Skip the rest of the current line. Never skips a decision. */
  advance(): void {
    if (this.options || this.pending) return;
    this.busy = 0;
    this.speaking = 0;
  }

  update(dt: number): void {
    if (this.finished) return;
    this.speaking = Math.max(0, this.speaking - dt);

    for (const track of this.side) {
      track.busy -= dt;
      while (track.busy <= 0 && track.cues.length > 0)
        track.busy = Math.max(0, track.busy) + this.run(track.cues.shift()!);
    }
    this.side = this.side.filter(
      (track) => track.cues.length > 0 || track.busy > 0,
    );

    if (this.pending) {
      this.pending.left -= dt;
      if (this.pending.left > 0) return;
      const { to } = this.pending.option;
      this.pending = undefined;
      this.enter(to);
    }

    if (this.options) {
      this.waited += dt;
      const steps = this.beat.decide?.meanwhile ?? [];
      const step = steps[this.nudge];
      if (step && this.waited >= step.after) {
        this.nudge++;
        this.side.push({ cues: [...step.cues], busy: 0 });
      }
      return;
    }

    this.busy -= dt;
    while (this.busy <= 0) {
      const cue = this.queue.shift();
      if (cue) {
        this.busy = this.run(cue);
        if (this.busy > 0) return;
        continue;
      }
      if (this.beat.decide) {
        this.waited = 0;
        this.nudge = 0;
        this.options = this.beat.decide.options(this.context);
        if (this.options.length === 0)
          throw new Error(`${this.scene.id}: nothing to choose`);
        this.host.offer(this.options);
        return;
      }
      if (this.beat.next) {
        this.enter(this.beat.next);
        continue;
      }
      this.finished = true;
      this.host.ended();
      return;
    }
  }
}

/** Broken links, unreachable beats and lines nobody wrote, before anyone plays. */
export const checkScene = (
  scene: SceneDef,
  lines: ReadonlySet<string>,
): readonly string[] => {
  const errors: string[] = [];
  const reached = new Set<string>();
  const cueLines = (cues: readonly Cue[]): string[] =>
    cues.flatMap((cue) =>
      cue.do === 'say' || cue.do === 'caption'
        ? [cue.line]
        : cue.do === 'take'
          ? cueLines(cue.else)
          : [],
    );
  const needLines = (where: string, wanted: readonly string[]) => {
    for (const line of wanted)
      if (!lines.has(line)) errors.push(`${where}: missing line "${line}"`);
  };
  const everything = new Set(
    scene.spots.flatMap((spot) => (spot.fact ? [spot.fact] : [])),
  );
  for (const beat of Object.values(scene.beats))
    for (const cue of beat.cues)
      if (cue.do === 'learn') everything.add(cue.fact);

  const visit = (id: string): void => {
    if (reached.has(id)) return;
    const beat = scene.beats[id];
    if (!beat) {
      errors.push(`unknown beat "${id}"`);
      return;
    }
    reached.add(id);
    needLines(id, cueLines(beat.cues));
    if (beat.next) visit(beat.next);
    if (!beat.decide) return;
    for (const step of beat.decide.meanwhile ?? [])
      needLines(id, cueLines(step.cues));
    for (const option of beat.decide.options({
      known: everything,
      choices: [],
    })) {
      needLines(id, [option.line]);
      visit(option.to);
    }
  };
  visit(scene.start);
  for (const id of Object.keys(scene.beats))
    if (!reached.has(id)) errors.push(`${id}: unreachable`);
  for (const spot of scene.spots)
    needLines(spot.id, [spot.line, ...cueLines(spot.cues ?? [])]);
  return errors;
};
