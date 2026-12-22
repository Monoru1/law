import type { ActorDef, SceneDef } from '../../stage/src/index.ts';

type Point = readonly [number, number];

/** Where a face can bend. All values in pixels of the reference image. */
export interface Rig {
  readonly eyes: readonly {
    readonly c: Point;
    readonly ax: Point;
    readonly w: number;
    readonly up: number;
    readonly low: number;
    readonly top: number;
  }[];
  readonly brows: readonly Point[];
  readonly inner: readonly Point[];
  readonly mouth: {
    readonly c: Point;
    readonly ax: Point;
    readonly w: number;
    readonly sag: number;
    readonly chin: number;
  };
  readonly nose: Point;
  readonly chin: Point;
  /** Centre and radii of the head. */
  readonly head: readonly [number, number, number, number];
  readonly hands: readonly [Point, Point];
  /** Held object: centre, radius, pivot, how far it turns or slides. */
  readonly prop?: {
    readonly c: Point;
    readonly r: number;
    readonly pivot: Point;
    readonly turn: number;
    readonly slide: Point;
  };
  /** Pixels the iris may travel. */
  readonly gaze: Point;
}

/** Somebody standing or sitting in the world. */
export interface Placement {
  readonly image: string;
  readonly rig: Rig;
  readonly x: number;
  /** World height of the top of the image. */
  readonly y: number;
  readonly scale: number;
  readonly flip?: boolean;
  /** 1 fully lit, 0 black. */
  readonly light: number;
  /** Extra softness, in mip levels. */
  readonly blur: number;
  readonly mood: string;
  readonly actor: ActorDef;
  readonly front: boolean;
  /** Other key images: eyes raised, head turned... Missing ones are ignored. */
  readonly poses?: Readonly<
    Record<string, { readonly image: string; readonly rig: Rig }>
  >;
}

export interface Line {
  readonly who?: string;
  readonly fr: string;
  readonly en: string;
  readonly voice?: number;
}

export interface Voice {
  /** Seconds. */
  readonly s: number;
  /** Loudness 30 times a second: drives the jaw. */
  readonly level: readonly number[];
}

export interface Place {
  readonly x: number;
  readonly y: number;
  readonly r: number;
}

/** Everything a scene needs, as data. The player code never changes. */
export interface Production {
  readonly scene: SceneDef;
  readonly lines: Readonly<Record<string, Line>>;
  readonly voices: Readonly<Record<string, Voice>>;
  /** Folder that holds images, voices and clips. */
  readonly base: string;
  readonly backdrop: {
    readonly image: string;
    readonly width: number;
    readonly height: number;
  };
  /** Panes of glass, as x0, y0, x1, y1 in world units. */
  readonly windows: readonly (readonly [number, number, number, number])[];
  readonly tableY: number;
  readonly people: readonly Placement[];
  readonly stations: Readonly<Record<string, number>>;
  /** Where the arrow keys stop. */
  readonly stops: readonly number[];
  readonly places: Readonly<Record<string, Place>>;
  readonly names: Readonly<Record<string, string>>;
  readonly clips?: Readonly<
    Record<string, { readonly file: string; readonly s: number }>
  >;
  /** Called with option ids and learned facts, in order. */
  readonly onChoice?: (id: string) => void;
  readonly onFact?: (fact: string) => void;
  /** Text to write in the notebook, for `custom: write:<who>`. */
  readonly written?: (language: 'fr' | 'en') => string;
}
