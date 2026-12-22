import type { World } from '../src/index.ts';

/** Deliberately bland: this repository is public, so no real story content. */
export const world: World = {
  facts: [
    { id: 'took', leaning: 'against' },
    { id: 'hid-it', leaning: 'against' },
    { id: 'hungry', leaning: 'for' },
    { id: 'gave-back', leaning: 'for' },
  ],
  cases: [
    {
      id: 'bread',
      party: 'ada',
      facts: ['took', 'hid-it', 'hungry'],
      evident: ['took'],
    },
    {
      id: 'apple',
      party: 'ben',
      facts: ['took', 'hungry', 'gave-back'],
      evident: ['took'],
    },
  ],
  situations: [
    { id: 'coat', party: 'cy', facts: ['took', 'hid-it'] },
    { id: 'soup', party: 'dee', facts: ['took', 'hungry'] },
  ],
};
