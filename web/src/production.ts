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

/**
 * Key poses of a face, side by side in one image. Their alpha says which part
 * of the face they change. See tools/prepare_poses.py.
 */
export interface Tiles {
  readonly image: string;
  /** Top left corner and size, in pixels of the reference image. */
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly names: readonly string[];
  /** Tile to use when this person looks somewhere, by name. */
  readonly eyes: Readonly<Record<string, string>>;
}

/** Somebody of the cast. */
export interface PersonDef {
  readonly image: string;
  readonly rig: Rig;
  readonly actor: ActorDef;
  readonly tiles?: Tiles;
}

/** Where somebody stands or sits in a set. */
export interface Placement {
  readonly person: string;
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
  readonly front: boolean;
}

/** A piece painted over a picture: position and size as fractions of it. */
export interface Overlay {
  readonly image: string;
  readonly box: readonly [x: number, y: number, w: number, h: number];
}

type Box = readonly [x0: number, y0: number, x1: number, y1: number];

/** One place of the story. Lengths are in world units. */
export interface SetDef {
  /** `room`: people around a table. `place`: a picture. `road`: driving. */
  readonly kind: 'room' | 'place' | 'road';
  readonly image: string;
  readonly overlays?: () => readonly Overlay[];
  /** Relief map: the picture moves a little with the head. */
  readonly depth?: string;
  /** Moving picture that replaces the still once it is ready. */
  readonly film?: string;
  readonly width: number;
  readonly height: number;
  readonly view?: {
    readonly x?: number;
    readonly y?: number;
    readonly height?: number;
  };
  /** Where the arrow keys stop. */
  readonly stops?: readonly number[];
  readonly stations?: Readonly<Record<string, number>>;
  readonly places?: Readonly<Record<string, Place>>;
  /** Panes of glass where the rain runs. */
  readonly windows?: readonly Box[];
  readonly tableY?: number;
  readonly people?: readonly Placement[];
  readonly ambience: string;
  /** Somebody standing by the road. */
  readonly passer?: string;
  /** Daylight: the lamp is off. */
  readonly day?: boolean;
  readonly rain?: number;
  readonly mist?: number;
  /** Wet ground: from this height down. */
  readonly water?: number;
  /** Painted people who should breathe. */
  readonly crowd?: Box;
  /** Flames and bulbs: x, y, radius, how much they flicker. */
  readonly glows?: readonly (readonly [number, number, number, number])[];
  /** Page to write on, for `custom: write`. */
  readonly page?: Box;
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

/** What the notebook holds when the night ends. */
export interface Epilogue {
  readonly title: string;
  readonly blocks: readonly {
    readonly heading: string;
    readonly items: readonly {
      readonly text: string;
      readonly note?: string;
      readonly struck?: boolean;
      readonly written?: boolean;
    }[];
  }[];
}

/** Something to read at one's own pace. Time does not pass meanwhile. */
export interface Document {
  readonly title?: string;
  readonly paragraphs: readonly string[];
  /** Handwritten. */
  readonly written?: boolean;
}

/** Everything a scene needs, as data. The player code never changes. */
export interface Production {
  readonly scene: SceneDef;
  readonly lines: Readonly<Record<string, Line>>;
  readonly voices: Readonly<Record<string, Voice>>;
  /** All voices in one file: where each line starts and ends, in bytes. */
  readonly voicePack?: {
    readonly file: string;
    readonly parts: Readonly<Record<string, readonly [number, number]>>;
  };
  /** Folder that holds images, voices and clips. */
  readonly base: string;
  readonly cast: Readonly<Record<string, PersonDef>>;
  readonly sets: Readonly<Record<string, SetDef>>;
  readonly names: Readonly<Record<string, string>>;
  readonly clips?: Readonly<
    Record<string, { readonly file: string; readonly s: number }>
  >;
  /** Chapters in order, for the menu. */
  readonly chapters?: readonly string[];
  /** What the production itself needs to resume. */
  readonly remember?: () => unknown;
  /** Called with option ids and learned facts, in order. */
  readonly onChoice?: (id: string) => void;
  readonly onFact?: (fact: string) => void;
  /** Called with every custom cue, before the player performs it. */
  readonly onCustom?: (id: string) => void;
  /** Text to write in the notebook, for `custom: write`. */
  readonly written?: (language: 'fr' | 'en') => string;
  /** Fills {names} in a line with what happened in this game. */
  readonly fill?: (key: string, language: 'fr' | 'en') => string;
  /** For `custom: read:<id>`. */
  readonly document?: (
    id: string,
    language: 'fr' | 'en',
  ) => Document | undefined;
  /** What the player knows so far, readable at any time. */
  readonly journal?: (language: 'fr' | 'en') => Epilogue;
  /** Last page, once the story is over. */
  readonly epilogue?: (language: 'fr' | 'en') => Epilogue;
}
