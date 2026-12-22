import {
  gestures as sharedGestures,
  moods as sharedMoods,
} from './performance.ts';
import {
  between,
  createRandom,
  pickWeighted,
  seedFrom,
  type Random,
} from './random.ts';
import type { ActorDef, Channel, Gesture, Mood, Pose } from './types.ts';

export const restPose = (): Pose => ({
  breath: 0,
  headX: 0,
  headY: 0,
  roll: 0,
  lids: 0,
  gazeX: 0,
  gazeY: 0,
  brow: 0,
  jaw: 0,
  mouth: 0,
  swallow: 0,
  lean: 0,
  tremor: 0,
  press: 0,
  prop: 0,
});

const LIMITS: Readonly<Record<Channel, readonly [number, number]>> = {
  breath: [-0.6, 1.2],
  headX: [-1, 1],
  headY: [-1, 1],
  roll: [-1, 1],
  lids: [-1, 1],
  gazeX: [-1, 1],
  gazeY: [-1, 1],
  brow: [-1, 1],
  jaw: [0, 1],
  mouth: [-1, 1],
  swallow: [0, 1],
  lean: [-1, 1],
  tremor: [0, 1],
  press: [0, 1],
  prop: [-1, 1],
};

const smooth = (t: number): number => t * t * (3 - 2 * t);

export const sample = (
  curve: readonly (readonly [number, number])[],
  time: number,
): number => {
  const first = curve[0];
  const last = curve.at(-1);
  if (!first || !last) return 0;
  if (time <= first[0]) return first[1];
  if (time >= last[0]) return last[1];
  const next = curve.findIndex(([at]) => at > time);
  const [t0, v0] = curve[next - 1]!;
  const [t1, v1] = curve[next]!;
  return v0 + (v1 - v0) * smooth((time - t0) / (t1 - t0));
};

const lengthOf = (gesture: Gesture): number =>
  Math.max(0, ...Object.values(gesture).map((curve) => curve.at(-1)?.[0] ?? 0));

const BLINK = 0.24;

/**
 * One person on screen. Breathes, blinks, looks around and fidgets on their
 * own clock, for as long as nobody asks them anything.
 */
export class Actor {
  readonly id: string;
  private readonly def: ActorDef;
  private readonly random: Random;
  private readonly moods: Readonly<Record<string, Mood>>;
  private mood: Mood;
  private time = 0;
  private breathPhase: number;
  private breathScale = 1;
  private blinkAt: number;
  private blinkStart = -1;
  private gazeUntil = 0;
  private ordered = false;
  private target: readonly [number, number] = [0, 0];
  private habitAt: number;
  private playing: { gesture: Gesture; start: number; length: number }[] = [];
  private voice = 0;
  private eased = restPose();
  /** What they are looking at, for anyone who wants to know. */
  attention = 'table';

  constructor(
    def: ActorDef,
    options: {
      seed?: number;
      mood?: string;
      moods?: Readonly<Record<string, Mood>>;
    } = {},
  ) {
    this.id = def.id;
    this.def = def;
    this.random = createRandom(options.seed ?? seedFrom(def.id));
    this.moods = { ...sharedMoods, ...options.moods };
    this.mood = this.findMood(options.mood ?? 'calm');
    // Nobody starts in step with anybody else.
    this.breathPhase = this.random();
    this.blinkAt = between(this.random, [0.3, this.mood.blink[1]]);
    this.habitAt = between(this.random, this.mood.habits.every);
  }

  private findMood(name: string): Mood {
    const mood = this.moods[name];
    if (!mood) throw new Error(`${this.def.id}: unknown mood "${name}"`);
    return mood;
  }

  setMood(name: string): void {
    this.mood = this.findMood(name);
    if (!this.ordered) this.gazeUntil = 0;
    this.habitAt = Math.min(
      this.habitAt,
      this.time + between(this.random, this.mood.habits.every),
    );
  }

  /** Look at something for a while, then go back to one's own habits. */
  look(at: string, seconds = 3): void {
    const direction = this.def.sees[at];
    if (!direction) throw new Error(`${this.id}: cannot see "${at}"`);
    const [x, y] = this.target;
    // People blink when they shift their attention: it also hides image swaps.
    if (Math.hypot(direction[0] - x, direction[1] - y) > 0.5) this.blink();
    this.target = direction;
    this.attention = at;
    this.gazeUntil = this.time + seconds;
    this.ordered = true;
  }

  blink(): void {
    if (this.blinkStart < 0) this.blinkStart = this.time;
  }

  play(name: string): void {
    const gesture = this.def.gestures?.[name] ?? sharedGestures[name];
    if (!gesture) throw new Error(`${this.id}: unknown gesture "${name}"`);
    this.playing.push({ gesture, start: this.time, length: lengthOf(gesture) });
  }

  /** Loudness of their own voice right now, 0 to 1. Opens the jaw. */
  speak(level: number): void {
    this.voice = Math.min(1, Math.max(0, level));
  }

  get closedEyes(): boolean {
    return this.eased.lids > 0.85;
  }

  update(dt: number): Pose {
    const step = Math.min(dt, 0.1);
    this.time += step;
    const { mood, time, random } = this;

    // Breathing: in faster than out, no two breaths alike.
    this.breathPhase += (step * mood.breathsPerMinute) / 60 / this.breathScale;
    if (this.breathPhase >= 1) {
      this.breathPhase %= 1;
      this.breathScale = between(random, [0.82, 1.25]);
    }
    const p = this.breathPhase;
    const lungs = p < 0.4 ? smooth(p / 0.4) : 1 - smooth((p - 0.4) / 0.6);

    if (time >= this.gazeUntil) {
      this.ordered = false;
      const at = pickWeighted(random, mood.gaze) ?? 'table';
      const direction = this.def.sees[at] ?? [0, 0];
      this.attention = at;
      this.target = [
        direction[0] + between(random, [-0.07, 0.07]),
        direction[1] + between(random, [-0.05, 0.05]),
      ];
      this.gazeUntil = time + between(random, mood.hold);
    }

    if (time >= this.habitAt) {
      const name =
        mood.habits.from[Math.floor(random() * mood.habits.from.length)];
      if (name) this.play(name);
      this.habitAt = time + between(random, mood.habits.every);
    }

    if (this.blinkStart < 0 && time >= this.blinkAt) this.blinkStart = time;
    let blink = 0;
    if (this.blinkStart >= 0) {
      const t = (time - this.blinkStart) / BLINK;
      if (t >= 1) {
        this.blinkStart = -1;
        // One blink in eight is a double one.
        this.blinkAt =
          time + (random() < 0.12 ? 0.12 : between(random, mood.blink));
      } else
        blink = t < 0.35 ? smooth(t / 0.35) : 1 - smooth((t - 0.35) / 0.65);
    }

    const goal = { ...restPose(), ...mood.rest };
    goal.breath += lungs * mood.breathDepth;
    this.playing = this.playing.filter(
      (item) => time - item.start < item.length,
    );
    for (const { gesture, start } of this.playing)
      for (const [channel, curve] of Object.entries(gesture) as [
        Channel,
        readonly (readonly [number, number])[],
      ][])
        goal[channel] += sample(curve, time - start);
    // Eyes go first, the head follows part of the way.
    goal.gazeX += this.target[0];
    goal.gazeY += this.target[1];
    goal.headX += this.target[0] * 0.55;
    goal.headY += this.target[1] * 0.35;
    goal.jaw += this.voice;

    const rate: Partial<Record<Channel, number>> = {
      gazeX: 22,
      gazeY: 22,
      jaw: 26,
      headX: 3.2,
      headY: 4.2,
      lean: 3,
      roll: 3,
      prop: 24,
      swallow: 20,
    };
    const next = restPose();
    for (const channel of Object.keys(next) as Channel[]) {
      const from = this.eased[channel];
      const k = 1 - Math.exp(-(rate[channel] ?? 9) * step);
      const [min, max] = LIMITS[channel];
      next[channel] = Math.min(
        max,
        Math.max(min, from + (goal[channel] - from) * k),
      );
    }
    this.eased = next;
    return { ...next, lids: Math.max(next.lids, blink) };
  }
}
