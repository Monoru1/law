import type { Save, Settings } from './player.ts';

/** Browser storage that never throws: private windows simply forget. */
const read = <T>(key: string): T | undefined => {
  try {
    const text = localStorage.getItem(key);
    return text ? (JSON.parse(text) as T) : undefined;
  } catch {
    return undefined;
  }
};
const write = (key: string, value: unknown): void => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Nothing to do: the game goes on.
  }
};

const VERSION = 1;
interface Saves {
  readonly version: number;
  readonly game: string;
  readonly last: string;
  readonly chapters: Record<string, Save>;
}

export class Store {
  private saves: Saves | undefined;
  private readonly game: string;

  constructor(game: string) {
    this.game = game;
    const saves = read<Saves>('law:saves');
    // A save from another version of the story would lie: ignore it.
    if (saves?.version === VERSION && saves.game === game) this.saves = saves;
  }

  get last(): Save | undefined {
    return this.saves?.chapters[this.saves.last];
  }

  chapter(id: string): Save | undefined {
    return this.saves?.chapters[id];
  }

  keep(save: Save, order: readonly string[]): void {
    // Going back in time erases what came after.
    const at = order.indexOf(save.chapter);
    const chapters = Object.fromEntries(
      Object.entries(this.saves?.chapters ?? {}).filter(
        ([id]) => order.indexOf(id) < at,
      ),
    );
    chapters[save.chapter] = save;
    this.saves = {
      version: VERSION,
      game: this.game,
      last: save.chapter,
      chapters,
    };
    write('law:saves', this.saves);
  }
}

export const readSettings = (): Settings => {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
  return {
    language: navigator.language.startsWith('fr') ? 'fr' : 'en',
    voices: true,
    calmCamera: calm,
    textSize: 0,
    textBand: false,
    names: true,
    light: memory < 4,
    sharpness: 1,
    volume: 0.9,
    voiceVolume: 1,
    musicVolume: 0.8,
    ...read<Partial<Settings>>('law:settings'),
  };
};
export const writeSettings = (settings: Settings): void =>
  write('law:settings', settings);
