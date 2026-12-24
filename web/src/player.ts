import {
  Actor,
  Director,
  type Cue,
  type Option,
  type Pose,
  type Snapshot,
  type Spot,
} from '../../stage/src/index.ts';
import { RoomSound } from './audio.ts';
import { Road } from './drive.ts';
import type { Library } from './library.ts';
import type { Placement, Production, SetDef } from './production.ts';
import { Renderer, type Light, type Shown, type View } from './renderer.ts';

export type Language = 'fr' | 'en';

export interface Settings {
  language: Language;
  voices: boolean;
  calmCamera: boolean;
  /** 0 normal, 1 large, 2 very large. */
  textSize: number;
  /** Dark band behind the words. */
  textBand: boolean;
  names: boolean;
  /** Half-size pictures, no filmed reactions, fewer effects. */
  light: boolean;
  /** 0.5 to 1: share of the screen resolution. */
  sharpness: number;
  volume: number;
  voiceVolume: number;
  musicVolume: number;
}

export interface Save {
  readonly chapter: string;
  readonly at: Snapshot;
  /** What the production asked to remember. */
  readonly data: unknown;
}

export interface Callbacks {
  ended(): void;
  save?(save: Save): void;
}

/** Every picture a set needs on screen. */
export const picturesOf = (production: Production, set: SetDef): string[] => [
  set.image,
  ...(set.overlays?.() ?? []).map((overlay) => overlay.image),
  ...(set.depth ? [set.depth] : []),
  ...(set.passer ? [set.passer] : []),
  ...(set.people ?? []).flatMap(({ person }) => {
    const { image, tiles } = production.cast[person]!;
    return tiles ? [image, tiles.image] : [image];
  }),
];

/** The recording of one line, on its own or cut out of the pack. */
export const voiceOf = async (
  { voicePack }: Production,
  library: Library,
  id: string,
): Promise<Blob> => {
  if (!voicePack) return library.file(`voix/${id}.mp3`);
  const part = voicePack.parts[id]!;
  return (await library.file(voicePack.file)).slice(part[0], part[1]);
};

const ease = (from: number, to: number, rate: number, dt: number): number =>
  from + (to - from) * (1 - Math.exp(-rate * dt));
const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));
/** French punctuation: never let it start a line. */
export const typeset = (text: string): string =>
  text
    .replace(/ ([?!;:»])/g, '\u202f$1')
    .replace(/« /g, '«\u202f')
    .replace(/^— /, '—\u00a0');

const element = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  node.className = className;
  return node;
};

/** Runs one production: input, sound, pictures and words around a Director. */
export class Player {
  readonly root: HTMLElement;
  private readonly production: Production;
  private readonly settings: Settings;
  private readonly renderer: Renderer;
  private readonly sound: RoomSound;
  private readonly library: Library;
  private readonly actors = new Map<string, Actor>();
  private people: {
    placement: Placement;
    actor: Actor;
    show: number;
    goal: number;
  }[] = [];
  /** Key pose asked by the scene. Wins over where the eyes look. */
  private readonly faces = new Map<string, string>();
  private readonly shownFaces = new Map<string, string | undefined>();
  private set!: SetDef;
  private setId = '';
  private image = '';
  private next:
    | { id: string; how: 'fade' | 'dissolve' | 'cut'; ready: boolean }
    | undefined;
  private from: { image: string; mix: number } | undefined;
  /** 0 closed, 1 open: hides changes of place. */
  private curtain = 0;
  private readonly road = new Road();
  private readonly director: Director;
  private readonly view: View;
  private readonly light: Light = { lamp: 0, swing: 0, dawn: 0, fade: 0 };
  private readonly lightGoal: Light = { lamp: 0, swing: 0, dawn: 0, fade: 1 };
  private swingAge = 99;
  private flicker = 0;
  private suggested: { x: number; y?: number; zoom: number } = {
    x: 0,
    zoom: 1,
  };
  private turned = 0;
  private near = false;
  private pointer: { x: number; y: number; kind: string } | undefined;
  private drag: { x: number; from: number; moved: boolean } | undefined;
  private stick = 0;
  private padButtons: readonly boolean[] = [];
  private speech:
    | { who: string; levels: readonly number[]; time: number; until: number }
    | undefined;
  private captionTimer = 0;
  private noteTimer = 0;
  private time = 0;
  private last = 0;
  private slow = 0;
  private handle = 0;
  private paused = false;
  private options: readonly Option[] = [];
  private takes = new Map<
    string,
    { video: HTMLVideoElement; mix: number; left: number }
  >();
  private readonly clips = new Map<string, HTMLVideoElement>();
  private readonly ui: Record<
    | 'subtitle'
    | 'note'
    | 'caption'
    | 'choices'
    | 'rule'
    | 'page'
    | 'reading'
    | 'marks'
    | 'ring'
    | 'wait'
    | 'live',
    HTMLElement
  >;
  private readonly callbacks: Callbacks;

  constructor(
    root: HTMLElement,
    canvas: HTMLCanvasElement,
    production: Production,
    library: Library,
    settings: Settings,
    callbacks: Callbacks,
    from?: Snapshot,
  ) {
    this.root = root;
    this.production = production;
    this.settings = settings;
    this.callbacks = callbacks;
    this.library = library;
    this.renderer = new Renderer(canvas, library, settings.light ? 110 : 260);
    this.sound = new RoomSound();
    this.view = { x: 0, y: 700, height: 1270, sway: [0, 0] };
    const make = (name: string) => {
      const node = element('div', name);
      root.append(node);
      return node;
    };
    this.ui = {
      subtitle: make('subtitle'),
      note: make('note'),
      caption: make('caption'),
      page: make('page'),
      reading: make('reading'),
      marks: make('marks'),
      choices: make('choices'),
      rule: make('rule'),
      ring: make('ring'),
      wait: make('wait'),
      live: make('live'),
    };
    this.ui.live.setAttribute('aria-live', 'polite');
    for (const name of [
      'subtitle',
      'note',
      'caption',
      'page',
      'ring',
      'rule',
    ] as const)
      this.ui[name].setAttribute('aria-hidden', 'true');
    this.ui.choices.setAttribute('role', 'group');
    this.ui.marks.setAttribute('role', 'group');
    this.director = new Director(
      production.scene,
      {
        lineLength: (line) => this.lineLength(line),
        clipLength: (clip) => this.readyClip(clip)?.duration,
        perform: (cue) => this.perform(cue),
        offer: (options) => this.offer(options),
        chosen: (option) => production.onChoice?.(option.id),
        noticed: (spot) => this.noticed(spot),
        checkpoint: (chapter, at) =>
          callbacks.save?.({ chapter, at, data: production.remember?.() }),
        ended: () => this.finish(),
      },
      from,
    );
    this.resumed = from !== undefined;
    this.listen();
  }
  private readonly resumed: boolean;

  async start(): Promise<void> {
    await this.sound.start();
    this.apply();
    const waiting = setTimeout(() => this.waits(true), 700);
    const voices = Promise.all(
      Object.keys(this.production.voices).map((id) =>
        this.sound
          .load(id, voiceOf(this.production, this.library, id))
          .catch(() => undefined),
      ),
    );
    void this.loadClips(voices);
    // Nobody should speak without a voice because the line was slow, but a
    // very slow connection still gets to play.
    await Promise.race([voices, new Promise((done) => setTimeout(done, 8000))]);
    clearTimeout(waiting);
    this.waits(false);
    if (this.abort.signal.aborted) return;
    this.last = performance.now();
    this.handle = requestAnimationFrame(this.frame);
  }

  /** Filmed reactions, one after the other, once the voices are there. */
  private async loadClips(voices: Promise<unknown>): Promise<void> {
    if (this.settings.light) return;
    await voices;
    for (const [id, clip] of Object.entries(this.production.clips ?? {})) {
      const file = await this.library.file(clip.file).catch(() => undefined);
      if (this.abort.signal.aborted) return;
      // Without its film, a scene plays with the painted faces.
      if (!file) continue;
      const video = document.createElement('video');
      Object.assign(video, { muted: true, playsInline: true, preload: 'auto' });
      // Kept in memory: replays start at once, even from a plain server.
      video.src = URL.createObjectURL(file);
      this.clips.set(id, video);
    }
  }

  private waits(on: boolean): void {
    const { wait } = this.ui;
    wait.textContent =
      this.settings.language === 'fr' ? 'Un instant' : 'One moment';
    wait.classList.toggle('on', on);
  }
  private late = 0;

  stop(): void {
    cancelAnimationFrame(this.handle);
    for (const video of this.clips.values()) {
      video.pause();
      if (video.src.startsWith('blob:')) URL.revokeObjectURL(video.src);
    }
    this.abort.abort();
    this.sound.close();
    this.renderer.dispose();
    this.root.replaceChildren();
  }

  /** For tests and captures: run without waiting for real time. */
  step(seconds: number, dt = 1 / 30): void {
    for (let t = 0; t < seconds; t += dt) this.tick(dt);
    this.draw();
  }

  get state(): string {
    return this.director.state;
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.sound.pause(paused);
  }

  apply(): void {
    const { settings, root } = this;
    this.sound.setVolumes(
      settings.volume,
      settings.voiceVolume,
      settings.musicVolume,
    );
    this.renderer.quality = Math.min(
      settings.sharpness,
      settings.light ? 0.6 : 1,
    );
    root.dataset.text = String(settings.textSize);
    root.classList.toggle('band', settings.textBand);
    if (this.options.length > 0) this.offer(this.options);
  }

  // ---- Words ----

  private text(line: string): string {
    const { language } = this.settings;
    const words = this.production.lines[line];
    return typeset(
      (words?.[language] || words?.fr || line).replace(
        /\{(\w+)\}/g,
        (_, key: string) => this.production.fill?.(key, language) ?? '',
      ),
    );
  }

  private lineLength(line: string): number {
    const voice = this.settings.voices
      ? this.production.voices[line]?.s
      : undefined;
    const reading = 1.1 + this.text(line).length * 0.055;
    return Math.max(voice ?? 0, reading) + 0.35;
  }

  private say(who: string, line: string): void {
    const { voices, language } = this.settings;
    const voice = this.production.voices[line];
    const place = this.sound.has(who) ? who : 'front';
    const heard = voices && voice && this.sound.say(line, place);
    this.speech = {
      who,
      // Without a voice, lips stay closed rather than miming.
      levels: heard ? voice.level : [],
      time: 0,
      until: this.lineLength(line),
    };
    const name = this.settings.names ? this.production.names[who] : undefined;
    // The player's own thoughts have no name and no voice.
    this.ui.subtitle.classList.toggle('inner', !this.production.names[who]);
    this.ui.subtitle.replaceChildren();
    if (name) {
      const label = element('b', '');
      label.textContent = name;
      this.ui.subtitle.append(label);
    }
    this.ui.subtitle.append(this.text(line));
    this.ui.subtitle.lang = language;
    this.ui.subtitle.classList.add('on');
    this.ui.live.textContent = `${name ? `${name} : ` : ''}${this.text(line)}`;
  }

  private show(node: HTMLElement, text: string): void {
    node.textContent = text;
    node.lang = this.settings.language;
    node.classList.add('on');
    this.ui.live.textContent = text;
  }

  private noticed(spot: Spot): void {
    if (spot.fact) this.production.onFact?.(spot.fact);
    this.show(this.ui.note, this.text(spot.line));
    this.noteTimer = 2.2 + this.text(spot.line).length * 0.055;
  }

  private offer(options: readonly Option[]): void {
    const { choices, marks, rule } = this.ui;
    const before = new Set(this.options.map((option) => option.id));
    const focused =
      document.activeElement instanceof HTMLElement
        ? document.activeElement.dataset.id
        : undefined;
    this.options = options;
    if (options.length === 0) {
      choices.classList.remove('on');
      marks.classList.remove('on');
      rule.classList.remove('on');
      return;
    }
    const button = (option: Option, i: number) => {
      const node = element('button', '');
      node.type = 'button';
      node.dataset.id = option.id;
      const label = element('span', '');
      label.textContent = this.text(option.line);
      node.append(label);
      if (option.note) {
        const note = element('small', '');
        note.textContent = this.text(option.note);
        node.append(note);
      }
      node.style.setProperty('--i', before.has(option.id) ? '-9' : String(i));
      node.onclick = () => this.choose(option.id);
      // Reaching something with the keyboard turns the head towards it.
      node.onfocus = () => {
        const at = option.at && this.set.places?.[option.at];
        if (at && node.matches(':focus-visible')) {
          this.pointer = undefined;
          this.turned = at.x - this.suggested.x;
        }
      };
      return node;
    };
    const placed = (option: Option) =>
      option.at !== undefined && this.set.places?.[option.at] !== undefined;
    const inside = options.filter(placed);
    const below = options.filter((option) => !placed(option));
    marks.replaceChildren(...inside.map(button));
    choices.replaceChildren(...below.map(button));
    marks.classList.toggle('on', inside.length > 0);
    choices.classList.toggle('on', below.length > 0);
    choices.classList.toggle(
      'explained',
      below.some((option) => option.note),
    );
    choices.lang = marks.lang = this.settings.language;
    if (focused)
      this.root
        .querySelector<HTMLElement>(`[data-id="${CSS.escape(focused)}"]`)
        ?.focus();
    const deciding = options.some((option) => !option.quick);
    if (
      deciding &&
      this.production.lines.rule &&
      before.size === 0 &&
      !this.root.dataset.told
    ) {
      this.root.dataset.told = 'yes';
      rule.textContent = this.text('rule');
      rule.classList.add('on');
    }
    if (deciding) this.sound.hold(true);
    this.placeMarks();
  }

  /** Handwriting follows the notebook when the head moves. */
  private placePage(): void {
    const { page } = this.set;
    const node = this.ui.page;
    node.classList.toggle('paper', page !== undefined);
    if (!page) {
      node.style.cssText = '';
      return;
    }
    const { view, root } = this;
    const scale = root.clientHeight / view.height;
    const x = (page[0] - view.x) * scale + root.clientWidth / 2;
    const y = (page[1] - view.y) * scale + root.clientHeight / 2;
    node.style.width = `${((page[2] - page[0]) * scale).toFixed(1)}px`;
    // Long rules are written smaller, to stay on the page.
    const small = Math.min(1, Math.sqrt(75 / (node.textContent?.length || 1)));
    node.style.fontSize = `${((page[3] - page[1]) * scale * 0.068 * small).toFixed(1)}px`;
    node.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  }

  /** Keeps the words on the things they name. */
  private placeMarks(): void {
    if (!this.ui.marks.classList.contains('on')) return;
    const { view, root } = this;
    const { clientWidth: width, clientHeight: height } = root;
    for (const node of this.ui.marks.children) {
      const option = this.options.find(
        (item) => item.id === (node as HTMLElement).dataset.id,
      );
      const at = option?.at && this.set.places?.[option.at];
      if (!at) continue;
      const scale = height / view.height;
      const x = (at.x - view.x) * scale + width / 2;
      const y = (at.y - view.y) * scale + height / 2;
      // What is out of sight waits at the edge of the screen.
      const half = (node.firstElementChild?.clientWidth ?? 90) / 2 + 10;
      const seen = x > 0 && x < width;
      node.classList.toggle('beyond', !seen);
      (node as HTMLElement).style.translate =
        `${clamp(x, half, width - half).toFixed(1)}px ${clamp(y, 40, height - 60).toFixed(1)}px`;
    }
  }

  private choose(id: string): void {
    for (const button of this.buttons())
      button.classList.toggle('picked', button.dataset.id === id);
    const at = this.options.find((option) => option.id === id)?.at;
    if (!this.director.choose(id)) return;
    this.sound.hold(false);
    const place = at && this.set.places?.[at];
    // Lean towards what was picked while the picture changes.
    if (place) this.suggested = { x: place.x, y: place.y, zoom: 1.25 };
    this.turned = 0;
    this.near = false;
    this.ui.note.classList.remove('on');
    this.noteTimer = 0;
  }

  private buttons(): HTMLElement[] {
    return [
      ...this.ui.marks.querySelectorAll<HTMLElement>('button'),
      ...this.ui.choices.querySelectorAll<HTMLElement>('button'),
    ];
  }

  // ---- Places ----

  private actor(id: string): Actor {
    let actor = this.actors.get(id);
    if (!actor) {
      const person = this.production.cast[id];
      if (!person) throw new Error(`Nobody called "${id}"`);
      actor = new Actor(person.actor);
      this.actors.set(id, actor);
    }
    return actor;
  }

  /** Loads a set without showing it. */
  private async prepare(id: string): Promise<void> {
    const set = this.production.sets[id];
    if (!set) throw new Error(`Unknown place "${id}"`);
    await Promise.all(
      picturesOf(this.production, set).map((name) => this.library.load(name)),
    );
  }

  private goTo(id: string, how: 'fade' | 'dissolve' | 'cut'): void {
    const next = { id, how, ready: false };
    this.next = next;
    const go = () =>
      void this.prepare(id).then(
        () => (next.ready = true),
        // Keep trying: the connection may come back.
        () => setTimeout(go, 1500),
      );
    go();
  }

  /** Paints overlays once, so that the renderer sees a single picture. */
  private compose(id: string, set: SetDef): string {
    const overlays = set.overlays?.() ?? [];
    if (overlays.length === 0) return set.image;
    const name = `${id}:${overlays.map((item) => item.image).join('+')}`;
    if (this.library.get(name)) return name;
    const base = this.library.get(set.image)!;
    const canvas = document.createElement('canvas');
    canvas.width = base.width;
    canvas.height = base.height;
    const c = canvas.getContext('2d')!;
    c.drawImage(base, 0, 0);
    for (const { image, box } of overlays)
      c.drawImage(
        this.library.get(image)!,
        box[0] * base.width,
        box[1] * base.height,
        box[2] * base.width,
        box[3] * base.height,
      );
    this.library.put(name, canvas);
    return name;
  }

  private arrive(id: string, how: 'fade' | 'dissolve' | 'cut'): void {
    const set = this.production.sets[id]!;
    const before = this.set;
    const image = this.compose(id, set);
    const same = before?.kind === set.kind && before.width === set.width;
    this.from =
      how === 'dissolve' && same ? { image: this.image, mix: 0 } : undefined;
    this.image = image;
    this.set = set;
    this.setId = id;
    this.near = false;
    this.people = (set.people ?? []).map((placement) => {
      const actor = this.actor(placement.person);
      const was = this.people.find((p) => p.actor === actor);
      // Whoever stays on screen keeps their state of mind.
      if (!was) actor.setMood(placement.mood);
      return { placement, actor, show: 1, goal: 1 };
    });
    if (set.kind === 'room') {
      if (before?.kind !== 'room') this.lightGoal.lamp = this.light.lamp = 1.14;
      this.lightGoal.dawn = this.light.dawn = set.day ? 0.24 : 0;
      if (set.day) this.lightGoal.lamp = this.light.lamp = 0.95;
    } else {
      Object.assign(this.light, { lamp: 1, dawn: 0 });
      Object.assign(this.lightGoal, { lamp: 1, dawn: 0 });
    }
    if (!this.from) {
      this.suggested = {
        x: set.view?.x ?? 0,
        ...(set.view?.y === undefined ? {} : { y: set.view.y }),
        zoom: 1,
      };
      this.turned = 0;
      this.view.x = this.suggested.x;
      this.view.y = this.frameY();
      this.view.height = this.frameHeight() * (set.kind === 'room' ? 1 : 0.965);
    }
    const film = set.film && this.clips.get(set.film);
    if (film) film.currentTime = 0;
    this.sound.place(set.ambience, set.stations ?? {});
    this.ui.page.classList.remove('on');
    // The next places of the story download while this one is played.
    const order = Object.keys(this.production.sets);
    const ahead = order.slice(order.indexOf(id) + 1, order.indexOf(id) + 6);
    void (async () => {
      for (const later of ahead) await this.prepare(later).catch(() => null);
    })();
  }

  private frameHeight(): number {
    const { set, root } = this;
    const aspect = root.clientWidth / Math.max(1, root.clientHeight);
    if (set.view?.height)
      // On a tall screen, step back until the shoulders fit.
      return set.kind === 'room'
        ? clamp(500 / aspect, set.view.height, 1130)
        : set.view.height;
    if (set.kind === 'room') return Math.max(1270, 640 / aspect);
    return Math.min(set.height * 0.93, (set.width * 0.93) / aspect);
  }

  private frameY(): number {
    return (
      this.set.view?.y ?? (this.set.kind === 'room' ? 700 : this.set.height / 2)
    );
  }

  /** For tests: resolves once the next place is on screen. */
  async ready(): Promise<void> {
    while (this.next) {
      await new Promise((done) => setTimeout(done, 20));
      this.tick(1 / 30);
    }
  }

  private changePlace(dt: number): void {
    const { next } = this;
    if (this.from) {
      this.from.mix = Math.min(1, this.from.mix + dt / 1.8);
      if (this.from.mix >= 1) this.from = undefined;
    }
    if (!next) {
      this.curtain = Math.min(1, this.curtain + dt / 0.9);
      return;
    }
    if (next.how !== 'dissolve' && next.how !== 'cut')
      this.curtain = Math.max(0, this.curtain - dt / 0.5);
    if (next.ready && (next.how !== 'fade' || this.curtain === 0)) {
      this.next = undefined;
      this.arrive(next.id, next.how);
    }
  }

  // ---- Cues ----

  private readyClip(id: string): HTMLVideoElement | undefined {
    const video = this.clips.get(id);
    return video && video.readyState >= 4 ? video : undefined;
  }

  private perform(cue: Cue): void {
    const { sound, lightGoal } = this;
    switch (cue.do) {
      case 'say':
        return this.say(cue.who, cue.line);
      case 'mood':
        return this.actor(cue.who).setMood(cue.mood);
      case 'look':
        return this.actor(cue.who).look(cue.at, cue.s);
      case 'gesture': {
        this.actor(cue.who).play(cue.name);
        const place = this.sound.has(cue.who) ? cue.who : 'front';
        if (cue.name === 'exhale' || cue.name === 'gasp')
          sound.play(cue.name, place);
        if (
          cue.name === 'press' ||
          cue.name === 'shift' ||
          cue.name === 'leanIn'
        )
          sound.play('cloth', place);
        if (
          cue.name === 'prop' &&
          this.production.cast[cue.who]?.rig.prop?.turn
        )
          sound.play('keys', place);
        return;
      }
      case 'pose':
        // The swap itself waits for closed eyes, in draw().
        if (cue.pose === 'base') this.faces.delete(cue.who);
        else this.faces.set(cue.who, cue.pose);
        return this.actor(cue.who).blink();
      case 'set':
        return this.goTo(cue.id, cue.how ?? 'fade');
      case 'ambience':
        return sound.ambience(cue.id);
      case 'mark':
        return;
      case 'camera': {
        const place = this.set.places?.[cue.at];
        this.suggested = {
          x: this.set.stations?.[cue.at] ?? place?.x ?? 0,
          ...(this.set.kind !== 'room' && place ? { y: place.y } : {}),
          zoom: cue.zoom ?? 1,
        };
        return;
      }
      case 'sound':
        return sound.play(cue.id, cue.at);
      case 'learn':
        this.production.onFact?.(cue.fact);
        return;
      case 'caption':
        this.show(this.ui.caption, this.text(cue.line));
        this.captionTimer = cue.s;
        return;
      case 'take': {
        const video = this.readyClip(cue.clip);
        if (!video) return;
        video.currentTime = 0;
        void video.play().catch(() => undefined);
        this.takes.set(cue.who, {
          video,
          mix: 0,
          left: video.duration - 0.2,
        });
        return;
      }
      case 'light':
        if (cue.id === 'on') {
          Object.assign(lightGoal, { lamp: 1.14, dawn: 0, fade: 1 });
          this.flicker = 0.9;
          sound.play('lamp', 'front');
        } else if (cue.id === 'off') {
          Object.assign(lightGoal, { lamp: 0.02 });
          this.light.lamp = 0.02;
          sound.play('lamp', 'front');
        } else if (cue.id === 'open') lightGoal.fade = 1;
        else if (cue.id === 'swing') this.swingAge = 0;
        else if (cue.id === 'dip') this.flicker = 0.35;
        else if (cue.id === 'black') lightGoal.fade = 0;
        else if (cue.id === 'dawn') {
          Object.assign(lightGoal, { lamp: 0, dawn: 1, fade: 1 });
          Object.assign(this.light, { lamp: 0, dawn: 1 });
        }
        return;
      case 'custom':
        return this.custom(cue.id);
    }
  }

  private custom(id: string): void {
    this.production.onCustom?.(id);
    const [what, detail = ''] = id.split(':');
    if (what === 'write') {
      this.sound.play('pencil', this.sound.has(detail) ? detail : 'front');
      this.show(
        this.ui.page,
        typeset(this.production.written?.(this.settings.language) ?? ''),
      );
    } else if (what === 'page') {
      this.show(
        this.ui.page,
        typeset(this.production.written?.(this.settings.language) ?? ''),
      );
      this.ui.page.classList.add('done');
    } else if (what === 'read') this.read(detail);
    else if (what === 'read-away') this.ui.reading.classList.remove('on');
    else if (what === 'noted') {
      this.show(
        this.ui.note,
        this.settings.language === 'fr'
          ? 'Noté dans le carnet'
          : 'Written in the notebook',
      );
      this.noteTimer = 2.6;
    } else if (what === 'page-away')
      this.ui.page.classList.remove('on', 'done');
    else if (what === 'drive') {
      this.road.order(detail);
      if (detail === 'stop') this.sound.play('brake', 'front');
    } else if (what === 'music') this.sound.score(detail);
    else if (what === 'leave')
      for (const person of this.people)
        if (detail === 'all' || person.actor.id === detail) person.goal = 0;
  }

  private read(id: string): void {
    const { reading } = this.ui;
    const { language } = this.settings;
    const text = this.production.document?.(id, language);
    if (!text) return;
    const sheet = element('div', text.written ? 'written' : '');
    if (text.title) {
      const title = element('h2', '');
      title.textContent = typeset(text.title);
      sheet.append(title);
    }
    for (const words of text.paragraphs) {
      const node = element('p', '');
      node.textContent = typeset(words);
      sheet.append(node);
    }
    reading.replaceChildren(sheet);
    reading.lang = language;
    reading.scrollTop = 0;
    reading.classList.add('on');
    this.ui.live.textContent = sheet.textContent;
  }

  private finish(): void {
    this.ui.subtitle.classList.remove('on');
    this.ui.caption.classList.remove('on');
    this.callbacks.ended();
  }

  // ---- Frame ----

  private readonly frame = (now: number): void => {
    this.handle = requestAnimationFrame(this.frame);
    // Voices play in real time: a slow machine draws less, but the story
    // must not fall behind them.
    const dt = Math.min((now - this.last) / 1000, 1);
    this.last = now;
    this.readPad();
    if (this.paused || document.hidden) return;
    for (let left = dt; left > 0; left -= 0.1) this.tick(Math.min(left, 0.1));
    if (!this.set) return;
    this.draw();
    // Lower the resolution before the player notices a stutter.
    this.slow =
      dt > 0.03
        ? this.slow + (dt > 0.12 ? 9 : 1)
        : Math.max(0, this.slow - 0.5);
    if (this.slow > 45 && this.renderer.quality > 0.4) {
      this.renderer.quality -= 0.15;
      this.slow = 0;
    }
  };

  private gazePoint(): { x: number; y: number } {
    const { view, pointer, root } = this;
    if (
      pointer &&
      pointer.kind !== 'touch' &&
      !this.near &&
      this.turned === 0
    ) {
      const aspect = root.clientWidth / root.clientHeight;
      return {
        x: view.x + (pointer.x - 0.5) * view.height * aspect,
        y: view.y + (pointer.y - 0.5) * view.height,
      };
    }
    return { x: view.x, y: this.near ? 1240 : 330 };
  }

  private tick(dt: number): void {
    this.time += dt;
    const { view, light, lightGoal, ui } = this;
    this.changePlace(dt);
    // The next place is still on its way: say so instead of a black screen.
    this.late = this.next && !this.next.ready ? this.late + dt : 0;
    if (this.late > 1.5 !== ui.wait.classList.contains('on'))
      this.waits(this.late > 1.5);
    if (!this.set) {
      // Nothing on screen yet: the first cue opens the first place.
      if (!this.next) this.director.update(dt);
      return;
    }
    const { set } = this;
    const room = set.kind === 'room';

    // Where the player looks: the scene suggests, the player decides.
    const mouse = this.pointer && this.pointer.kind !== 'touch';
    const px = mouse ? this.pointer!.x * 2 - 1 : 0;
    const py = mouse ? this.pointer!.y * 2 - 1 : 0;
    const aspect = this.root.clientWidth / Math.max(1, this.root.clientHeight);
    const base = this.frameHeight();
    const height = (this.near ? base * 0.56 : base) / this.suggested.zoom;
    view.height = ease(view.height, height, room ? 1.5 : 1.1, dt);
    const calm = this.settings.calmCamera;
    let aim: number;
    if (room) {
      const edge = Math.max(0, Math.abs(px) - 0.62) / 0.38;
      const steer =
        Math.sign(px) * edge * edge * (3 - 2 * edge) * 1180 + this.stick * 1180;
      const stops = set.stops ?? [0];
      aim = clamp(
        this.suggested.x + this.turned + steer,
        Math.min(...stops),
        Math.max(...stops),
      );
      view.x = ease(view.x, aim, calm ? 2 : 3, dt);
      view.y = ease(
        view.y,
        this.near ? 1090 : this.frameY() - (this.suggested.zoom - 1) * 600,
        2.4,
        dt,
      );
    } else {
      const slackX = Math.max(0, set.width - view.height * aspect) / 2;
      const slackY = Math.max(0, set.height - view.height) / 2;
      aim = clamp(
        this.suggested.x + this.turned + (px + this.stick) * slackX * 0.8,
        -slackX,
        slackX,
      );
      const middle = set.height / 2;
      const y = clamp(
        (this.suggested.y ?? this.frameY()) + py * slackY * 0.5,
        middle - slackY,
        middle + slackY,
      );
      view.x = clamp(ease(view.x, aim, calm ? 1.6 : 2.2, dt), -slackX, slackX);
      view.y = clamp(
        ease(view.y, y, calm ? 1.6 : 2.2, dt),
        middle - slackY,
        middle + slackY,
      );
    }
    const drift = calm ? 0 : 1;
    view.sway = [
      (Math.sin(this.time * 0.31) * 0.5 + Math.sin(this.time * 0.83) * 0.22) *
        drift +
        px * 0.6 * drift,
      (Math.sin(this.time * 0.43 + 1) * 0.4 +
        Math.sin(this.time * 1.21) * 0.15) *
        drift +
        (room ? 0 : py * 0.4 * drift),
    ];
    if (set.kind === 'road') {
      this.road.update(dt, set.rain ?? 1);
      this.sound.drive(this.road.speed, this.road.takeWipe());
    }

    // The lamp hums, dips, and swings when the door slams.
    this.swingAge += dt;
    this.flicker = Math.max(0, this.flicker - dt);
    const hum =
      1 +
      Math.sin(this.time * 13.7) * 0.006 +
      Math.sin(this.time * 1.9) * 0.012;
    const stutter =
      this.flicker > 0 &&
      Math.sin(this.time * 61) + Math.sin(this.time * 37) > 0.35
        ? 0.45
        : 1;
    light.lamp = ease(light.lamp, lightGoal.lamp * hum * stutter, 16, dt);
    light.dawn = ease(light.dawn, lightGoal.dawn, 1.2, dt);
    light.fade = ease(light.fade, lightGoal.fade, 1.6, dt);
    light.swing =
      Math.sin(this.swingAge * 2.5) *
      Math.exp(-this.swingAge * 0.32) *
      0.2 *
      (this.settings.calmCamera ? 0.4 : 1);

    // Voices move jaws.
    if (this.speech) {
      this.speech.time += dt;
      if (this.speech.time >= this.speech.until) {
        this.speech = undefined;
        ui.subtitle.classList.remove('on');
      }
    }
    for (const person of this.people) {
      const mine =
        this.speech?.who === person.actor.id ? this.speech : undefined;
      person.actor.speak(
        mine ? (mine.levels[Math.floor(mine.time * 30)] ?? 0) : 0,
      );
      person.show = ease(person.show, person.goal, 2.2, dt);
      if (person.show < 0.01) person.show = 0;
    }
    for (const [who, take] of this.takes) {
      take.left -= dt;
      take.mix = clamp(
        take.mix + (take.left > 0.45 ? dt * 4 : -dt * 2.3),
        0,
        1,
      );
      if (take.left <= 0 && take.mix === 0) this.takes.delete(who);
    }

    if (this.captionTimer > 0 && (this.captionTimer -= dt) <= 0)
      ui.caption.classList.remove('on');
    if (this.noteTimer > 0 && (this.noteTimer -= dt) <= 0)
      ui.note.classList.remove('on');

    const gaze = this.gazePoint();
    const spots = this.production.scene.spots;
    const found = Object.entries(set.places ?? {}).find(
      ([id, place]) =>
        spots.some((spot) => spot.id === id) &&
        Math.hypot(place.x - gaze.x, place.y - gaze.y) < place.r &&
        this.light.lamp > 0.5,
    )?.[0];
    const away = Math.abs(aim - this.suggested.x) > 320 || this.near;
    this.director.observe(found, away, dt);
    ui.ring.classList.toggle('near', found !== undefined);
    // Time stops while a place is still on its way.
    if (!this.next) this.director.update(dt);
    this.placeMarks();
    this.placePage();
    this.sound.face(view.x / 1180);
  }

  private readonly poses = new Map<string, Pose>();
  private actedAt = 0;

  private draw(): void {
    const dt = Math.max(0, this.time - this.actedAt);
    this.actedAt = this.time;
    const people: Shown[] = this.people.map((person) => {
      let pose = this.poses.get(person.actor.id);
      // Long steps are split so that a slow frame never freezes a blink.
      for (let left = dt; left > 0; left -= 1 / 20)
        pose = person.actor.update(Math.min(left, 1 / 20));
      pose ??= person.actor.update(0);
      this.poses.set(person.actor.id, pose);
      const { actor, placement } = person;
      const def = this.production.cast[actor.id]!;
      const wanted =
        this.faces.get(actor.id) ?? def.tiles?.eyes[actor.attention];
      if (
        wanted !== this.shownFaces.get(actor.id) &&
        (pose.lids > 0.8 || !this.shownFaces.has(actor.id))
      )
        this.shownFaces.set(actor.id, wanted);
      const face = this.shownFaces.get(actor.id);
      if (face) {
        // The painted eyes already look that way: keep only the small moves.
        const [x, y] = def.actor.sees[actor.attention] ?? [0, 0];
        pose = {
          ...pose,
          gazeX: clamp(pose.gazeX - x, -0.35, 0.35),
          gazeY: clamp(pose.gazeY - y, -0.35, 0.35),
        };
      }
      const take = this.takes.get(actor.id);
      return {
        placement,
        person: def,
        pose,
        ...(face ? { face } : {}),
        show: person.show,
        ...(take ? { clip: { video: take.video, mix: take.mix } } : {}),
      };
    });
    people.sort(
      (a, b) => Number(a.placement.front) - Number(b.placement.front),
    );
    const { set, road } = this;
    const film = set.film ? this.films(set.film) : undefined;
    this.renderer.render(
      {
        set,
        image: this.image,
        ...(film ? { film } : {}),
        ...(this.from ? { from: this.from } : {}),
        ...(set.kind === 'road'
          ? {
              drive: {
                distance: road.distance,
                speed: road.speed,
                man: road.man,
                manImage: set.passer ?? '',
                wipe: road.wipe,
                behind: road.behind,
                brake: road.brake,
              },
            }
          : {}),
      },
      this.view,
      { ...this.light, fade: this.light.fade * this.curtain },
      people,
      this.time,
    );
  }

  /** The film of a place loops while it is on screen. */
  private films(id: string): HTMLVideoElement | undefined {
    const video = this.readyClip(id);
    if (video && video.paused && !video.ended)
      void video.play().catch(() => undefined);
    return video;
  }

  // ---- Input ----

  private readonly abort = new AbortController();

  private turn(direction: -1 | 1): void {
    const wide = this.set.width / 2;
    const stops = this.set.stops ?? [-wide, -wide / 2, 0, wide / 2, wide];
    const here = this.suggested.x + this.turned;
    const at = stops.reduce(
      (best, x, i) =>
        Math.abs(x - here) < Math.abs(stops[best]! - here) ? i : best,
      0,
    );
    const next = stops[clamp(at + direction, 0, stops.length - 1)]!;
    this.pointer = undefined;
    this.turned = next - this.suggested.x;
  }

  private moveChoice(direction: -1 | 1): void {
    const buttons = this.buttons();
    const at = buttons.indexOf(document.activeElement as HTMLElement);
    const next =
      at < 0 ? (direction > 0 ? 0 : buttons.length - 1) : at + direction;
    buttons[(next + buttons.length) % buttons.length]?.focus();
  }

  private listen(): void {
    const { signal } = this.abort;
    const { root } = this;
    root.addEventListener(
      'pointermove',
      (event) => {
        const box = root.getBoundingClientRect();
        const x = (event.clientX - box.left) / box.width;
        const y = (event.clientY - box.top) / box.height;
        if (event.pointerType === 'touch') {
          if (!this.drag) return;
          const shift = this.drag.x - x;
          if (Math.abs(shift) > 0.03) this.drag.moved = true;
          const wide = (this.view.height * box.width) / box.height;
          this.turned = clamp(
            this.drag.from + shift * Math.max(wide, 1100),
            -2400,
            2400,
          );
          return;
        }
        if (this.turned !== 0) this.turned = 0;
        this.pointer = { x, y, kind: event.pointerType };
        this.ui.ring.style.translate = `${event.clientX - box.left}px ${event.clientY - box.top}px`;
      },
      { signal },
    );
    root.addEventListener(
      'wheel',
      (event) => {
        if (Math.abs(event.deltaY) > 4 && this.set?.kind === 'room')
          this.near = event.deltaY < 0;
      },
      { signal, passive: true },
    );
    root.addEventListener(
      'pointerleave',
      () => {
        if (this.pointer) this.pointer = { ...this.pointer, x: 0.5 };
      },
      { signal },
    );
    root.addEventListener(
      'pointerdown',
      (event) => {
        if ((event.target as HTMLElement).closest('button')) return;
        if (event.pointerType !== 'touch') return this.director.advance();
        const x =
          (event.clientX - root.getBoundingClientRect().left) /
          root.clientWidth;
        this.pointer = undefined;
        this.drag = { x, from: this.turned, moved: false };
      },
      { signal },
    );
    const release = (event: PointerEvent) => {
      if (!this.drag) return;
      const { moved } = this.drag;
      this.drag = undefined;
      if (moved || event.type === 'pointercancel') {
        // Settle on whoever is closest.
        const here = this.suggested.x + this.turned;
        if (this.set.kind !== 'room') return;
        const stop = (this.set.stops ?? [0]).reduce((a, b) =>
          Math.abs(b - here) < Math.abs(a - here) ? b : a,
        );
        this.turned = stop - this.suggested.x;
      } else if (this.options.length > 0)
        this.near = this.set.kind === 'room' && !this.near;
      else this.director.advance();
    };
    root.addEventListener('pointerup', release, { signal });
    root.addEventListener('pointercancel', release, { signal });
    window.addEventListener(
      'keydown',
      (event) => {
        if (this.paused || event.ctrlKey || event.metaKey || event.altKey)
          return;
        const { key } = event;
        const number = Number(key);
        if (key === 'ArrowLeft') this.turn(-1);
        else if (key === 'ArrowRight') this.turn(1);
        else if (key === 'ArrowUp' && this.options.length > 0)
          this.moveChoice(-1);
        else if (key === 'ArrowDown' && this.options.length > 0)
          this.moveChoice(1);
        else if (
          key === 'e' ||
          (key === ' ' &&
            !(document.activeElement instanceof HTMLButtonElement))
        ) {
          if (event.repeat) return event.preventDefault();
          this.pointer = undefined;
          this.near = this.set.kind === 'room' && !this.near;
        } else if (key === 'Enter' && this.options.length === 0)
          this.director.advance();
        else if (number >= 1 && number <= this.options.length)
          this.choose(this.options[number - 1]!.id);
        else return;
        event.preventDefault();
      },
      { signal },
    );
    document.addEventListener(
      'visibilitychange',
      () => {
        if (!this.paused) this.sound.pause(document.hidden);
      },
      { signal },
    );
  }

  private readPad(): void {
    const pad = navigator.getGamepads?.().find((item) => item?.connected);
    if (!pad) {
      this.stick = 0;
      return;
    }
    const axis = [pad.axes[2] ?? 0, pad.axes[0] ?? 0].reduce(
      (a, b) => (Math.abs(b) > Math.abs(a) ? b : a),
      0,
    );
    this.stick = Math.abs(axis) > 0.18 ? axis : 0;
    if (this.stick !== 0) this.pointer = undefined;
    const now = pad.buttons.map((button) => button.pressed);
    const pressed = (i: number) => Boolean(now[i]) && !this.padButtons[i];
    if (!this.paused) {
      if (pressed(12)) this.moveChoice(-1);
      if (pressed(13)) this.moveChoice(1);
      if (pressed(14)) this.turn(-1);
      if (pressed(15)) this.turn(1);
      if (pressed(6) || pressed(7))
        this.near = this.set?.kind === 'room' && !this.near;
      if (pressed(0)) {
        const chosen = (document.activeElement as HTMLElement | null)?.dataset
          ?.id;
        if (this.options.length === 0) this.director.advance();
        else if (chosen) this.choose(chosen);
        else this.moveChoice(1);
      }
    }
    if (pressed(9))
      this.root.dispatchEvent(new CustomEvent('menu', { bubbles: true }));
    this.padButtons = now;
  }
}
