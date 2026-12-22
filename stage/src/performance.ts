import type { Gesture, Mood } from './types.ts';

/** Shared vocabulary. A scene can override or add to it per actor. */
export const gestures: Readonly<Record<string, Gesture>> = {
  swallow: {
    swallow: [
      [0, 0],
      [0.16, 1],
      [0.4, 0.25],
      [0.7, 0],
    ],
    jaw: [
      [0, 0],
      [0.14, 0.05],
      [0.4, 0],
    ],
  },
  exhale: {
    breath: [
      [0, 0],
      [0.25, 0.5],
      [1.5, -0.55],
      [2.6, 0],
    ],
    headY: [
      [0, 0],
      [1.4, 0.2],
      [3, 0],
    ],
  },
  gasp: {
    breath: [
      [0, 0],
      [0.22, 0.95],
      [1.3, 0.7],
      [2.6, 0],
    ],
    brow: [
      [0, 0],
      [0.2, 0.7],
      [1.6, 0.25],
      [2.8, 0],
    ],
  },
  nod: {
    headY: [
      [0, 0],
      [0.3, 0.75],
      [0.75, 0.1],
      [1.05, 0.3],
      [1.5, 0],
    ],
  },
  press: {
    press: [
      [0, 0],
      [0.35, 1],
      [1.8, 0.85],
      [2.8, 0],
    ],
  },
  jawSet: {
    mouth: [
      [0, 0],
      [0.2, -0.9],
      [1.1, -0.7],
      [1.7, 0],
    ],
  },
  frown: {
    brow: [
      [0, 0],
      [0.35, -0.8],
      [1.6, -0.55],
      [2.6, 0],
    ],
  },
  smileHeldBack: {
    mouth: [
      [0, 0],
      [0.45, 0.75],
      [0.8, 0.7],
      [1.05, -0.5],
      [1.9, 0],
    ],
  },
  chin: {
    headY: [
      [0, 0],
      [0.6, -0.6],
      [2.6, -0.5],
      [3.8, 0],
    ],
  },
  shift: {
    roll: [
      [0, 0],
      [0.7, 0.5],
      [2.6, 0.35],
      [4.2, 0],
    ],
    lean: [
      [0, 0],
      [0.8, -0.35],
      [3, -0.2],
      [4.4, 0],
    ],
  },
  leanIn: {
    lean: [
      [0, 0],
      [0.9, 0.8],
      [3.4, 0.7],
      [5, 0],
    ],
  },
  prop: {
    prop: [
      [0, 0],
      [0.18, 1],
      [0.42, -0.6],
      [0.7, 0.35],
      [1, 0],
    ],
  },
};

/** Starting points. Real performances come from tuning these per character. */
export const moods: Readonly<Record<string, Mood>> = {
  calm: {
    breathsPerMinute: 13,
    breathDepth: 0.7,
    blink: [2.6, 6.5],
    gaze: { front: 5, table: 1 },
    hold: [1.8, 5],
    habits: { every: [9, 20], from: ['shift', 'swallow', 'exhale'] },
  },
  ashamed: {
    breathsPerMinute: 16,
    breathDepth: 0.65,
    blink: [1.6, 5],
    gaze: { table: 7, side: 1 },
    hold: [2.5, 6],
    habits: { every: [6, 13], from: ['swallow', 'jawSet', 'press', 'exhale'] },
    rest: { tremor: 0.15 },
  },
  afraid: {
    breathsPerMinute: 21,
    breathDepth: 0.95,
    blink: [0.9, 3],
    gaze: { table: 4, side: 2, front: 1 },
    hold: [0.9, 2.6],
    habits: { every: [4, 8], from: ['swallow', 'press', 'jawSet', 'frown'] },
    rest: { tremor: 0.5, brow: 0.15 },
  },
  waiting: {
    breathsPerMinute: 14,
    breathDepth: 0.7,
    blink: [2.4, 5.5],
    gaze: { front: 6, side: 2, table: 1 },
    hold: [1.5, 4],
    habits: { every: [7, 14], from: ['prop', 'shift', 'exhale'] },
    rest: { lean: 0.12 },
  },
  relieved: {
    breathsPerMinute: 17,
    breathDepth: 1,
    blink: [1.2, 3.4],
    gaze: { front: 4, table: 2 },
    hold: [1.2, 3],
    habits: { every: [5, 9], from: ['exhale', 'swallow'] },
    rest: { lids: -0.5, brow: 0.35, headY: -0.45 },
  },
  resigned: {
    breathsPerMinute: 11,
    breathDepth: 0.85,
    blink: [2, 5],
    gaze: { table: 1 },
    hold: [4, 8],
    habits: { every: [8, 15], from: ['exhale', 'swallow'] },
    rest: { headY: 0.3, lean: -0.15 },
  },
  writing: {
    breathsPerMinute: 12,
    breathDepth: 0.6,
    blink: [2.5, 5],
    gaze: { table: 1 },
    hold: [3, 6],
    habits: { every: [0.4, 0.9], from: ['prop'] },
    rest: { headY: 0.25, lean: 0.2 },
  },
};
