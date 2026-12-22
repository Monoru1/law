import type { Production } from './production.ts';
import { loadImages, Player, typeset, type Settings } from './player.ts';

const words = {
  fr: {
    hint: 'Vous êtes assis à cette table. Tournez la tête, regardez leurs mains, écoutez. Un casque change tout.',
    keys: 'Souris vers les bords ou ← → : tourner la tête. Molette ou Espace : se pencher. Entrée : passer une réplique.',
    keysTouch:
      'Glissez pour tourner la tête. Touchez pour passer une réplique, ou pour vous pencher.',
    enter: 'S’asseoir',
    again: 'Recommencer',
    failed: 'Votre navigateur ne peut pas afficher cette scène.',
    options: 'Options',
    voices: 'Voix provisoires',
    calm: 'Caméra immobile',
    large: 'Grand texte',
    volume: 'Volume',
    language: 'Langue des textes',
    back: 'Reprendre',
    loading: 'Un instant',
  },
  en: {
    hint: 'You are sitting at this table. Turn your head, look at their hands, listen. Headphones change everything.',
    keys: 'Mouse to the edges or ← → : turn your head. Wheel or Space: lean in. Enter: skip a line.',
    keysTouch: 'Swipe to turn your head. Tap to skip a line, or to lean in.',
    enter: 'Sit down',
    again: 'Start again',
    failed: 'Your browser cannot display this scene.',
    options: 'Options',
    voices: 'Placeholder voices',
    calm: 'Still camera',
    large: 'Large text',
    volume: 'Volume',
    language: 'Text language',
    back: 'Resume',
    loading: 'One moment',
  },
} as const;

const KEY = 'law:settings';
const readSettings = (): Settings => {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const defaults: Settings = {
    language: navigator.language.startsWith('fr') ? 'fr' : 'en',
    voices: true,
    calmCamera: calm,
    largeText: false,
    volume: 0.9,
  };
  try {
    return {
      ...defaults,
      ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>),
    };
  } catch {
    return defaults;
  }
};

/** Title, menu and restarts. Knows nothing about any particular scene. */
export const run = async (create: () => Production): Promise<void> => {
  const get = <T extends HTMLElement>(id: string) =>
    document.getElementById(id) as T;
  const [stage, canvas] = [get('stage'), get<HTMLCanvasElement>('picture')];
  const [title, hint, keys, enter] = [
    get('title'),
    get('hint'),
    get('keys'),
    get<HTMLButtonElement>('enter'),
  ];
  const [menu, menuButton] = [
    get('menu'),
    get<HTMLButtonElement>('menu-button'),
  ];
  const settings = readSettings();
  const touch = matchMedia('(hover: none)').matches;
  let player: Player | undefined;
  let played = false;
  const say = () => words[settings.language];

  const label = () => {
    document.documentElement.lang = settings.language;
    hint.textContent = typeset(say().hint);
    keys.textContent = typeset(touch ? say().keysTouch : say().keys);
    enter.textContent = played ? say().again : say().enter;
    menuButton.textContent = say().options;
  };
  label();
  enter.textContent = say().loading;

  let images: Map<string, HTMLImageElement>;
  try {
    images = await loadImages(create(), (done, all) => {
      enter.textContent =
        `${say().loading} ${Math.round((done / all) * 100)} %`.replace(
          ' %',
          '\u202f%',
        );
    });
  } catch {
    hint.textContent = say().failed;
    enter.hidden = true;
    return;
  }
  enter.disabled = false;
  label();

  const finish = () => {
    played = true;
    title.hidden = false;
    menuButton.hidden = true;
    label();
    enter.focus();
  };
  enter.onclick = () => {
    player?.stop();
    delete stage.dataset.told;
    try {
      player = new Player(stage, canvas, create(), images, settings, finish);
    } catch {
      hint.textContent = say().failed;
      return;
    }
    player.apply();
    title.hidden = true;
    menuButton.hidden = false;
    stage.focus();
    void player.start();
    (window as { law?: Player }).law = player;
  };

  const close = () => {
    menu.hidden = true;
    player?.setPaused(false);
    stage.focus();
  };
  const open = () => {
    if (!title.hidden || !menu.hidden) return;
    player?.setPaused(true);
    const row = (text: string, input: HTMLElement) => {
      const node = document.createElement('label');
      node.append(text, input);
      return node;
    };
    const box = (key: 'voices' | 'calmCamera' | 'largeText') => {
      const input = document.createElement('input');
      Object.assign(input, {
        type: 'checkbox',
        checked: settings[key],
        id: `set-${key}`,
      });
      input.onchange = () => save(() => (settings[key] = input.checked));
      return input;
    };
    const save = (change: () => void) => {
      change();
      try {
        localStorage.setItem(KEY, JSON.stringify(settings));
      } catch {
        // Private browsing: the settings simply last for this visit.
      }
      player?.apply();
    };
    const volume = document.createElement('input');
    Object.assign(volume, {
      type: 'range',
      min: '0',
      max: '1',
      step: '0.05',
      value: String(settings.volume),
      id: 'set-volume',
    });
    volume.oninput = () => save(() => (settings.volume = Number(volume.value)));
    const language = document.createElement('select');
    language.id = 'set-language';
    language.append(new Option('Français', 'fr'), new Option('English', 'en'));
    language.value = settings.language;
    language.onchange = () => {
      save(() => (settings.language = language.value === 'en' ? 'en' : 'fr'));
      label();
      menu.hidden = true;
      open();
    };
    const heading = document.createElement('h2');
    heading.id = 'menu-title';
    heading.textContent = say().options;
    const back = document.createElement('button');
    back.type = 'button';
    back.textContent = say().back;
    back.onclick = close;
    menu.replaceChildren(
      heading,
      row(say().volume, volume),
      row(say().voices, box('voices')),
      row(say().large, box('largeText')),
      row(say().calm, box('calmCamera')),
      row(say().language, language),
      back,
    );
    menu.hidden = false;
    back.focus();
  };
  menuButton.onclick = open;
  addEventListener('menu', () => (menu.hidden ? open() : close()));
  addEventListener('keydown', (event) => {
    if (event.key === 'Escape') menu.hidden ? open() : close();
    if (event.key !== 'Tab' || menu.hidden) return;
    // Keep the focus inside the dialog.
    const items = [
      ...menu.querySelectorAll<HTMLElement>('input,select,button'),
    ];
    const [first, last] = [items[0], items.at(-1)];
    const out = event.shiftKey
      ? document.activeElement === first
      : document.activeElement === last;
    if (!out) return;
    event.preventDefault();
    (event.shiftKey ? last : first)?.focus();
  });
};
