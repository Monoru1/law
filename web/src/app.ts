import { Library } from './library.ts';
import {
  picturesOf,
  Player,
  typeset,
  voiceOf,
  type Save,
  type Settings,
} from './player.ts';
import type { Epilogue, Production, SetDef } from './production.ts';
import { Renderer } from './renderer.ts';
import { readSettings, Store, writeSettings } from './store.ts';

const words = {
  fr: {
    page: 'THE LAW: REBIRTH — QUICONQUE',
    quote: '« Vous avez dit quiconque. »',
    hint: 'Un casque change tout. Horreur psychologique : une mort, de la culpabilité, aucune image violente.',
    fresh: 'Nouvelle nuit',
    resume: 'Reprendre',
    chapters: 'Chapitres',
    settings: 'Réglages',
    full: 'Plein écran',
    failed: 'Votre navigateur ne peut pas afficher ce jeu.',
    pause: 'Pause',
    notebook: 'Carnet',
    empty: 'Rien encore.',
    title: 'Revenir au titre',
    back: 'Retour',
    loading: 'Un instant',
    sound: 'Son',
    volume: 'Volume général',
    voiceVolume: 'Voix',
    musicVolume: 'Musique',
    voices: 'Voix des personnages',
    words: 'Textes',
    textSize: 'Taille',
    sizes: ['Normale', 'Grande', 'Très grande'],
    textBand: 'Bandeau sombre',
    names: 'Nom de qui parle',
    language: 'Langue',
    picture: 'Image',
    calmCamera: 'Caméra immobile',
    light: 'Mode allégé',
    lightNote: 'Images réduites, sans prises filmées. Au prochain lancement.',
    sharpness: 'Netteté',
    keys: 'Souris ou glissement : regarder. Clic, Entrée : passer une réplique. Flèches, chiffres : choisir. Espace : se pencher sur la table. C : carnet. Échap : pause.',
    end: 'Fin de la première nuit',
  },
  en: {
    page: 'THE LAW: REBIRTH — QUICONQUE',
    quote: '“You said whoever.”',
    hint: 'Headphones change everything. Psychological horror: a death, guilt, no violent images.',
    fresh: 'New night',
    resume: 'Resume',
    chapters: 'Chapters',
    settings: 'Settings',
    full: 'Full screen',
    failed: 'Your browser cannot display this game.',
    pause: 'Pause',
    notebook: 'Notebook',
    empty: 'Nothing yet.',
    title: 'Back to title',
    back: 'Back',
    loading: 'One moment',
    sound: 'Sound',
    volume: 'Master volume',
    voiceVolume: 'Voices',
    musicVolume: 'Music',
    voices: 'Character voices',
    words: 'Text',
    textSize: 'Size',
    sizes: ['Normal', 'Large', 'Very large'],
    textBand: 'Dark band',
    names: 'Speaker name',
    language: 'Language',
    picture: 'Picture',
    calmCamera: 'Still camera',
    light: 'Light mode',
    lightNote: 'Smaller pictures, no filmed takes. From the next start.',
    sharpness: 'Sharpness',
    keys: 'Mouse or swipe: look. Click, Enter: skip a line. Arrows, digits: choose. Space: lean over the table. C: notebook. Esc: pause.',
    end: 'End of the first night',
  },
} as const;

const make = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text = '',
): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (text) node.textContent = typeset(text);
  return node;
};
const button = (text: string, run: () => void): HTMLButtonElement => {
  const node = make('button', text);
  node.type = 'button';
  node.onclick = run;
  return node;
};

/** The opening picture, alive behind the title. */
class Opening {
  private readonly renderer: Renderer;
  private readonly production: Production;
  private readonly library: Library;
  private set: SetDef | undefined;
  private handle = 0;
  private time = 0;
  private fade = 0;
  private pointer = [0, 0];

  constructor(
    canvas: HTMLCanvasElement,
    production: Production,
    library: Library,
    calm: boolean,
  ) {
    this.production = production;
    this.library = library;
    this.renderer = new Renderer(canvas, library, 110);
    let last = performance.now();
    const move = (event: PointerEvent) =>
      (this.pointer = [
        (event.clientX / innerWidth) * 2 - 1,
        (event.clientY / innerHeight) * 2 - 1,
      ]);
    if (!calm) addEventListener('pointermove', move);
    const frame = (now: number) => {
      this.handle = requestAnimationFrame(frame);
      this.draw(Math.min((now - last) / 1000, 0.1), canvas);
      last = now;
    };
    this.handle = requestAnimationFrame(frame);
    this.stop = () => {
      cancelAnimationFrame(this.handle);
      removeEventListener('pointermove', move);
      this.renderer.dispose();
    };
  }

  stop: () => void;

  private x = 0;
  private y = 0;
  draw(dt: number, canvas: HTMLCanvasElement): void {
    // A tall screen has its own picture, once it is there.
    const tall = this.production.sets['titre-haut'];
    const narrow = canvas.clientWidth < canvas.clientHeight * 0.9;
    const wanted =
      tall && narrow ? tall : (this.production.sets.titre ?? tall!);
    for (const name of picturesOf(this.production, wanted))
      void this.library.load(name).catch(() => undefined);
    if (this.set !== wanted && this.library.get(wanted.image)) {
      this.set = wanted;
      this.fade = 0;
    }
    const { set } = this;
    if (!set) return;
    this.time += dt;
    this.fade = Math.min(1, this.fade + dt / 2.5);
    this.x += (this.pointer[0]! - this.x) * Math.min(1, dt * 2);
    this.y += (this.pointer[1]! - this.y) * Math.min(1, dt * 2);
    const aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight);
    const height = Math.min(set.height * 0.94, (set.width * 0.94) / aspect);
    const slack = Math.max(0, set.width - height * aspect) / 2;
    // On a narrow screen, the chair stays in the picture.
    const x = aspect < 1.2 ? Math.min(slack, set.view?.x ?? 0) : 0;
    this.renderer.render(
      { set, image: set.image },
      {
        x: Math.min(slack, x + this.x * Math.min(slack, 40)),
        y: set.height / 2,
        height,
        sway: [this.x + Math.sin(this.time * 0.3) * 0.4, this.y * 0.5],
      },
      { lamp: 1, swing: 0, dawn: 0, fade: this.fade },
      [],
      this.time,
    );
  }
}

/** Title, saves, pause and settings. Knows nothing about the story itself. */
export const run = async (
  create: (data?: unknown) => Production,
): Promise<void> => {
  const get = <T extends HTMLElement>(id: string) =>
    document.getElementById(id) as T;
  const stage = get('stage');
  const canvas = get<HTMLCanvasElement>('picture');
  const [title, titleMenu, hint] = [
    get('title'),
    get('title-menu'),
    get('hint'),
  ];
  const [menu, epilogue] = [get('menu'), get('epilogue')];
  const menuButton = get<HTMLButtonElement>('menu-button');
  const bookButton = get<HTMLButtonElement>('book-button');
  let playing: Production | undefined;
  const settings: Settings = readSettings();
  const first = create();
  // A story that is not translated yet stays in the language it was written in.
  if (!Object.values(first.lines).every((line) => line.en))
    settings.language = 'fr';
  const store = new Store(first.scene.id);
  const chapters = first.chapters ?? [];
  let library = new Library(first.base, settings.light);
  let lightBuilt = settings.light;
  let opening: Opening | undefined;
  let player: Player | undefined;
  const say = () => words[settings.language];
  const chapterName = (id: string) =>
    first.lines[`chapter-${id}`]?.[settings.language] ||
    first.lines[`chapter-${id}`]?.fr ||
    id;

  // ---- Playing ----

  const start = (save?: Save) => {
    opening?.stop();
    opening = undefined;
    player?.stop();
    if (lightBuilt !== settings.light) {
      library = new Library(first.base, settings.light);
      lightBuilt = settings.light;
    }
    const production = create(save?.data);
    try {
      player = new Player(
        stage,
        canvas,
        production,
        library,
        settings,
        {
          ended: () => ending(production),
          save: (next) => store.keep(next, chapters),
        },
        save?.at,
      );
    } catch {
      hint.textContent = say().failed;
      return;
    }
    title.hidden = true;
    epilogue.hidden = true;
    menuButton.hidden = false;
    menuButton.textContent = say().pause;
    playing = production;
    bookButton.hidden = !production.journal;
    bookButton.textContent = say().notebook;
    stage.focus();
    void player.start();
    // For automatic checks only: ?essai
    if (new URLSearchParams(location.search).has('essai'))
      (window as { law?: Player }).law = player;
  };

  const showTitle = (event?: unknown) => {
    player?.stop();
    player = undefined;
    menu.hidden = true;
    epilogue.hidden = true;
    menuButton.hidden = true;
    bookButton.hidden = true;
    title.hidden = false;
    opening?.stop();
    opening = new Opening(canvas, first, library, settings.calmCamera);
    fillTitle();
    // No focus ring on the very first picture.
    if (event) titleMenu.querySelector('button')?.focus();
  };

  const fillTitle = (list = false) => {
    document.documentElement.lang = settings.language;
    document.title = say().page;
    hint.textContent = typeset(say().hint);
    get('quote').textContent = typeset(say().quote);
    const { last } = store;
    if (list) {
      titleMenu.replaceChildren(
        ...chapters.flatMap((id) => {
          const save = store.chapter(id);
          return save ? [button(chapterName(id), () => start(save))] : [];
        }),
        button(say().back, () => fillTitle()),
      );
      titleMenu.querySelector('button')?.focus();
      return;
    }
    const resume = last
      ? [
          button(
            `${say().resume}${settings.language === 'fr' ? ' : ' : ': '}${chapterName(last.chapter)}`,
            () => start(last),
          ),
        ]
      : [];
    const several = chapters.filter((id) => store.chapter(id)).length > 1;
    titleMenu.replaceChildren(
      ...resume,
      button(say().fresh, () => start()),
      ...(several ? [button(say().chapters, () => fillTitle(true))] : []),
      button(say().settings, () => openSettings()),
      ...(document.fullscreenEnabled ? [button(say().full, fullScreen)] : []),
    );
  };

  const fullScreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen().catch(() => null);
  };

  // ---- After the night ----

  const pageOf = (page: Epilogue): Node[] => [
    make('h2', page.title),
    ...page.blocks.flatMap((block) => {
      if (block.items.length === 0) return [];
      const list = make('ul');
      list.append(
        ...block.items.map((item) => {
          const row = make('li');
          const text = make(item.struck ? 's' : 'span', item.text);
          if (item.written) text.className = 'written';
          row.append(text);
          if (item.note) row.append(make('small', item.note));
          return row;
        }),
      );
      return [make('h3', block.heading), list];
    }),
  ];

  const ending = (production: Production) => {
    const page = production.epilogue?.(settings.language);
    menuButton.hidden = true;
    bookButton.hidden = true;
    if (!page) return showTitle(true);
    epilogue.replaceChildren(
      ...pageOf(page),
      button(say().title, () => showTitle(true)),
    );
    epilogue.hidden = false;
    epilogue.scrollTop = 0;
    epilogue.querySelector('button')?.focus({ preventScroll: true });
  };

  // ---- Pause and settings ----

  const save = () => {
    writeSettings(settings);
    player?.apply();
  };
  const close = () => {
    menu.hidden = true;
    menu.classList.remove('book');
    if (player) {
      player.setPaused(false);
      stage.focus();
    } else titleMenu.querySelector('button')?.focus();
  };
  const heading = (text: string) => {
    const node = make('h2', text);
    node.id = 'menu-title';
    return node;
  };
  const show = (...nodes: Node[]) => {
    menu.replaceChildren(...nodes);
    menu.hidden = false;
    menu.scrollTop = 0;
    menu.querySelector<HTMLElement>('button, input, select')?.focus();
  };

  const openPause = () => {
    if (!player || !title.hidden || !epilogue.hidden) return;
    player.setPaused(true);
    show(
      heading(say().pause),
      button(say().resume, close),
      button(say().settings, () => openSettings()),
      ...(document.fullscreenEnabled ? [button(say().full, fullScreen)] : []),
      button(say().title, () => showTitle(true)),
      make('p', say().keys),
    );
  };

  const openBook = () => {
    if (!player || !title.hidden || !epilogue.hidden) return;
    const page = playing?.journal?.(settings.language);
    if (!page) return;
    player.setPaused(true);
    const [first_, ...rest] = pageOf(page);
    (first_ as HTMLElement).id = 'menu-title';
    menu.classList.add('book');
    show(
      first_!,
      button(say().back, close),
      ...(rest.length ? rest : [make('p', say().empty)]),
    );
  };

  const openSettings = () => {
    const row = (text: string, input: HTMLElement, note?: string) => {
      const node = make('label');
      const words_ = make('span', text);
      if (note) words_.append(make('small', note));
      node.append(words_, input);
      return node;
    };
    const box = (
      key: 'voices' | 'calmCamera' | 'textBand' | 'names' | 'light',
    ) => {
      const input = make('input');
      Object.assign(input, { type: 'checkbox', checked: settings[key] });
      input.onchange = () => {
        settings[key] = input.checked;
        save();
      };
      return input;
    };
    const slider = (
      key: 'volume' | 'voiceVolume' | 'musicVolume' | 'sharpness',
      min = 0,
    ) => {
      const input = make('input');
      Object.assign(input, { type: 'range', min: String(min), max: '1' });
      input.step = '0.05';
      input.value = String(settings[key]);
      input.oninput = () => {
        settings[key] = Number(input.value);
        save();
      };
      return input;
    };
    const choice = (
      options: readonly (readonly [string, string])[],
      value: string,
      change: (value: string) => void,
    ) => {
      const select = make('select');
      select.append(...options.map(([id, text]) => new Option(text, id)));
      select.value = value;
      select.onchange = () => {
        change(select.value);
        save();
      };
      return select;
    };
    const w = say();
    const translated = Object.values(first.lines).every((line) => line.en);
    show(
      heading(w.settings),
      make('h3', w.sound),
      row(w.volume, slider('volume')),
      row(w.voiceVolume, slider('voiceVolume')),
      row(w.musicVolume, slider('musicVolume')),
      row(w.voices, box('voices')),
      make('h3', w.words),
      row(
        w.textSize,
        choice(
          w.sizes.map((text, i) => [String(i), text] as const),
          String(settings.textSize),
          (value) => (settings.textSize = Number(value)),
        ),
      ),
      row(w.textBand, box('textBand')),
      row(w.names, box('names')),
      ...(translated
        ? [
            row(
              w.language,
              choice(
                [
                  ['fr', 'Français'],
                  ['en', 'English'],
                ],
                settings.language,
                (value) => {
                  settings.language = value === 'en' ? 'en' : 'fr';
                  fillTitle();
                  setTimeout(openSettings);
                },
              ),
            ),
          ]
        : []),
      make('h3', w.picture),
      row(w.sharpness, slider('sharpness', 0.4)),
      row(w.calmCamera, box('calmCamera')),
      row(w.light, box('light'), w.lightNote),
      button(w.back, () => (player ? openPause() : close())),
    );
  };

  menuButton.onclick = openPause;
  bookButton.onclick = openBook;
  addEventListener('menu', () => (menu.hidden ? openPause() : close()));
  addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (!menu.hidden) close();
      else openPause();
    }
    if (event.key.toLowerCase() === 'c' && !event.ctrlKey && !event.metaKey) {
      if (menu.classList.contains('book')) close();
      else if (menu.hidden) openBook();
    }
    const dialog = menu.hidden ? (title.hidden ? undefined : titleMenu) : menu;
    if (!dialog) return;
    const items = [
      ...dialog.querySelectorAll<HTMLElement>('input,select,button'),
    ];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const step =
      event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (step && !(document.activeElement instanceof HTMLSelectElement)) {
      event.preventDefault();
      items[(at + step + items.length) % items.length]?.focus();
    }
    // Keep the focus inside the dialog.
    if (event.key === 'Tab' && dialog === menu) {
      const out = event.shiftKey ? at <= 0 : at === items.length - 1;
      if (!out) return;
      event.preventDefault();
      items[event.shiftKey ? items.length - 1 : 0]?.focus();
    }
  });

  // ---- Opening ----

  /** The first minutes download while the title is on screen. */
  const warm = async () => {
    const { last } = store;
    const places = Object.keys(first.sets).filter(
      (id) => !id.startsWith('titre'),
    );
    const from = last ? [] : places.slice(0, 4);
    for (const id of from)
      await Promise.all(
        picturesOf(first, first.sets[id]!).map((name) => library.load(name)),
      ).catch(() => null);
    for (const id of Object.keys(first.voices))
      void voiceOf(first, library, id).catch(() => null);
  };

  hint.textContent = say().loading;
  const narrow = innerWidth < innerHeight * 0.9;
  const cover = (narrow && first.sets['titre-haut']) || first.sets.titre!;
  try {
    await Promise.all(
      picturesOf(first, cover).map((name) => library.load(name)),
    );
    showTitle();
  } catch {
    hint.textContent = say().failed;
    return;
  }
  title.classList.add('ready');
  void warm();
};
