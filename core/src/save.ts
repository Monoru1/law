import { LawError } from './journal.ts';
import type { Event } from './types.ts';

export const SAVE_VERSION = 1;

export interface Save {
  readonly version: number;
  readonly events: readonly Event[];
}

const EVENT_TYPES: ReadonlySet<string> = new Set<Event['type']>([
  'act',
  'learn',
  'decide',
  'apply',
  'distinguish',
  'repeal',
  'silence',
  'enforce',
]);

export const serialize = (events: readonly Event[]): string =>
  JSON.stringify({ version: SAVE_VERSION, events } satisfies Save);

/**
 * Checks the envelope only. Replaying the events against the world is what
 * validates their content: a tampered or stale save throws a LawError there.
 */
export const deserialize = (text: string): readonly Event[] => {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new LawError('Unreadable save');
  }
  const save = data as Partial<Save> | null;
  if (typeof save !== 'object' || save === null || !Array.isArray(save.events))
    throw new LawError('Unreadable save');
  if (save.version !== SAVE_VERSION)
    throw new LawError(`Unsupported save version "${String(save.version)}"`);
  for (const event of save.events as { type?: unknown }[])
    if (typeof event?.type !== 'string' || !EVENT_TYPES.has(event.type))
      throw new LawError('Unknown event in save');
  return save.events;
};
