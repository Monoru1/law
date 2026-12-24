/**
 * The stage: who is there, what they do, when the player may act.
 * Plain data in, commands out. No DOM, no clock, no renderer.
 */

/** The nine states every scene goes through. */
export type SceneState =
  | 'ENTER_SCENE'
  | 'AMBIENT_IDLE'
  | 'CHARACTER_SPEAKING'
  | 'PLAYER_OBSERVING'
  | 'WAITING_FOR_DECISION'
  | 'PLAYER_DECISION'
  | 'CHARACTER_REACTION'
  | 'CONSEQUENCE'
  | 'EXIT_SCENE';

/** Continuous channels a renderer applies to a character. 0 is the reference image. */
export interface Pose {
  /** 0 empty lungs, 1 full. */
  breath: number;
  /** -1 the viewer's left, 1 the viewer's right. */
  headX: number;
  /** -1 up, 1 down. */
  headY: number;
  roll: number;
  /** 0 as in the image, 1 closed, negative wider open. */
  lids: number;
  gazeX: number;
  gazeY: number;
  /** -1 pinched, 1 raised. */
  brow: number;
  jaw: number;
  /** -1 pressed, 1 the start of a smile. */
  mouth: number;
  swallow: number;
  /** -1 back, 1 forward. */
  lean: number;
  tremor: number;
  /** Fingers pressing on the table. */
  press: number;
  /** The object in their hands: keys, pencil. */
  prop: number;
}

export type Channel = keyof Pose;
export type Range = readonly [min: number, max: number];

export interface Mood {
  readonly breathsPerMinute: number;
  readonly breathDepth: number;
  /** Seconds between two blinks. */
  readonly blink: Range;
  /** Where the eyes go, and how often. Names are resolved per actor. */
  readonly gaze: Readonly<Record<string, number>>;
  /** Seconds the eyes stay somewhere. */
  readonly hold: Range;
  /** Small involuntary gestures, picked at random within `every` seconds. */
  readonly habits: { readonly every: Range; readonly from: readonly string[] };
  /** Resting offsets added to the reference image. */
  readonly rest?: Partial<Pose>;
}

/** A gesture is a set of curves: [time in seconds, value] points per channel. */
export type Gesture = Partial<
  Record<Channel, readonly (readonly [number, number])[]>
>;

export interface ActorDef {
  readonly id: string;
  /** Direction of each thing this person can look at, as gazeX and gazeY. */
  readonly sees: Readonly<Record<string, readonly [number, number]>>;
  readonly gestures?: Readonly<Record<string, Gesture>>;
}

export type Cue =
  | { readonly do: 'wait'; readonly s: number }
  | {
      readonly do: 'say';
      readonly who: string;
      /** Line id. Text, voice and duration are looked up by the host. */
      readonly line: string;
      /** Do not wait for the end of the line. */
      readonly over?: boolean;
    }
  | { readonly do: 'mood'; readonly who: string; readonly mood: string }
  | {
      readonly do: 'look';
      readonly who: string;
      readonly at: string;
      readonly s?: number;
    }
  | { readonly do: 'gesture'; readonly who: string; readonly name: string }
  | { readonly do: 'camera'; readonly at: string; readonly zoom?: number }
  | { readonly do: 'sound'; readonly id: string; readonly at?: string }
  | { readonly do: 'light'; readonly id: string }
  | { readonly do: 'learn'; readonly fact: string }
  /** Something the story must remember that is not evidence. */
  | { readonly do: 'mark'; readonly id: string }
  /** Go somewhere else: another picture, other people, another sound. */
  | {
      readonly do: 'set';
      readonly id: string;
      /** `dissolve` keeps the frame, `fade` goes through black. */
      readonly how?: 'fade' | 'dissolve' | 'cut';
      readonly s?: number;
    }
  | { readonly do: 'ambience'; readonly id: string }
  /** Words on screen that nobody says. */
  | { readonly do: 'caption'; readonly line: string; readonly s: number }
  /** Free hook for the host: writing a rule, leaving the room... */
  | { readonly do: 'custom'; readonly id: string; readonly s?: number }
  /** Another reference image of the same person, swapped while the eyes are closed. */
  | { readonly do: 'pose'; readonly who: string; readonly pose: string }
  /** Filmed or generated take. Falls back to live acting if it is not ready. */
  | {
      readonly do: 'take';
      readonly who: string;
      readonly clip: string;
      readonly else: readonly Cue[];
    };

export interface Context {
  readonly known: ReadonlySet<string>;
  /** Everything remembered with a `mark` cue. */
  readonly marks: ReadonlySet<string>;
  readonly choices: readonly string[];
}

/** A value, or a way to work it out from what happened so far. */
export type Live<T> = T | ((context: Context) => T);

export interface Option {
  readonly id: string;
  readonly line: string;
  readonly to: string;
  /** Shown on this place of the picture instead of at the bottom. */
  readonly at?: string;
  /** Line shown under the choice: what it means in practice. */
  readonly note?: string;
  /** Moving around, not deciding: no silence held afterwards. */
  readonly quick?: boolean;
}

export interface Beat {
  readonly phase:
    | 'ENTER_SCENE'
    | 'AMBIENT_IDLE'
    | 'CHARACTER_REACTION'
    | 'CONSEQUENCE'
    | 'EXIT_SCENE';
  /** The game can be resumed from here. Names the chapter. */
  readonly save?: string;
  readonly cues: Live<readonly Cue[]>;
  /** Beat that follows when there is nothing to decide. */
  readonly next?: Live<string>;
  readonly decide?: {
    readonly options: (context: Context) => readonly Option[];
    /** What people do while the player thinks. Never changes the outcome. */
    readonly meanwhile?: Live<
      readonly {
        readonly after: number;
        readonly cues: readonly Cue[];
      }[]
    >;
  };
}

/** Something the player may notice by looking at it long enough. */
export interface Spot {
  readonly id: string;
  readonly line: string;
  readonly fact?: string;
  /** How people react to being looked at. */
  readonly cues?: readonly Cue[];
}

export interface SceneDef {
  readonly id: string;
  readonly start: string;
  readonly beats: Readonly<Record<string, Beat>>;
  readonly spots: readonly Spot[];
}

/** Enough to carry on later from a saved beat. */
export interface Snapshot {
  readonly beat: string;
  readonly known: readonly string[];
  readonly marks: readonly string[];
  readonly choices: readonly string[];
  readonly seen: readonly string[];
}
