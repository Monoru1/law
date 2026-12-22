import type { Range } from './types.ts';

export type Random = () => number;

/** Small seeded generator (mulberry32): same seed, same performance. */
export const createRandom = (seed: number): Random => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

export const seedFrom = (text: string): number => {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++)
    hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return hash >>> 0;
};

export const between = (random: Random, [min, max]: Range): number =>
  min + (max - min) * random();

export const pickWeighted = (
  random: Random,
  weights: Readonly<Record<string, number>>,
): string | undefined => {
  const entries = Object.entries(weights);
  let left = random() * entries.reduce((sum, [, weight]) => sum + weight, 0);
  for (const [name, weight] of entries) if ((left -= weight) <= 0) return name;
  return entries.at(-1)?.[0];
};
