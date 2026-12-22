import {
  Actor,
  Director,
  type Cue,
  type Option,
  type Pose,
  type Spot,
} from '../../stage/src/index.ts';
import { RoomSound } from './audio.ts';
import type { Placement, Production, Rig } from './production.ts';
import { Renderer, type Light, type Shown, type View } from './renderer.ts';

type Look = { readonly image: string; readonly rig: Rig };

export type Language = 'fr' | 'en';

export interface Settings {
  language: Language;
  voices: boolean;
  calmCamera: boolean;
  largeText: boolean;
  volume: number;
}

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

export const loadImages = async (
  production: Production,
  progress: (done: number, all: number) => void,
): Promise<Map<string, HTMLImageElement>> => {
  const names = [
    ...new Set([
      production.backdrop.image,
      ...production.people.flatMap((p) => [
        p.image,
        ...Object.values(p.poses ?? {}).map((pose) => pose.image),
      ]),
    ]),
  ];
  const images = new Map<string, HTMLImageElement>();
  await Promise.all(
    names.map(async (name) => {
      const image = new Image();
      image.src = production.base + name;
      await image.decode();
      images.set(name, image);
      progress(images.size, names.length);
    }),
  );
  return images;
};

/** Runs one production: input, sound, pictures and words around a Director. */
export class Player {
  readonly root: HTMLElement;
  private readonly production: Production;
  private readonly settings: Settings;
  private readonly renderer: Renderer;
  private readonly sound: RoomSound;
  private readonly people: {
    placement: Placement;
    actor: Actor;
    show: number;
    goal: number;
    look: Look;
    next?: Look;
  }[];
  private readonly director: Director;
  private readonly view: View;
  private readonly light: Light = { lamp: 0, swing: 0, dawn: 0, fade: 0 };
  private readonly lightGoal: Light = { lamp: 0, swing: 0, dawn: 0, fade: 1 };
  private swingAge = 99;
  private flicker = 0;
  private suggested = { x: 0, zoom: 1 };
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
    | 'ring'
    | 'live',
    HTMLElement
  >;
  private readonly onEnd: () => void;

  constructor(
    root: HTMLElement,
    canvas: HTMLCanvasElement,
    production: Production,
    images: ReadonlyMap<string, HTMLImageElement>,
    settings: Settings,
    onEnd: () => void,
  ) {
    this.root = root;
    this.production = production;
    this.settings = settings;
    this.onEnd = onEnd;
    this.renderer = new Renderer(canvas, production, images);
    const spots = Object.fromEntries(
      Object.entries(production.stations).map(([id, x]) => [
        id,
        { x: x / 1180, z: 1.6 },
      ]),
    );
    this.sound = new RoomSound(spots);
    this.people = production.people.map((placement) => ({
      placement,
      actor: new Actor(placement.actor, { mood: placement.mood }),
      show: 1,
      goal: 1,
      look: placement,
    }));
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
      choices: make('choices'),
      rule: make('rule'),
      ring: make('ring'),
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
    this.director = new Director(production.scene, {
      lineLength: (line) => this.lineLength(line),
      clipLength: (clip) => this.readyClip(clip)?.duration,
      perform: (cue) => this.perform(cue),
      offer: (options) => this.offer(options),
      chosen: (option) => production.onChoice?.(option.id),
      noticed: (spot) => this.noticed(spot),
      ended: () => this.finish(),
    });
    this.listen();
  }

  async start(): Promise<void> {
    await this.sound.start();
    this.sound.setVolume(this.settings.volume);
    this.sound.mood('night');
    for (const id of Object.keys(this.production.voices))
      void this.sound
        .load(id, `${this.production.base}voice/${id}.mp3`)
        .catch(() => undefined);
    for (const [id, clip] of Object.entries(this.production.clips ?? {})) {
      const video = document.createElement('video');
      Object.assign(video, {
        muted: true,
        playsInline: true,
        preload: 'auto',
        src: this.production.base + clip.file,
      });
      this.clips.set(id, video);
    }
    this.last = performance.now();
    this.handle = requestAnimationFrame(this.frame);
  }

  stop(): void {
    cancelAnimationFrame(this.handle);
    this.abort.abort();
    void this.sound.context.close();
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
    this.sound.setVolume(this.settings.volume);
    this.root.classList.toggle('large', this.settings.largeText);
    if (this.options.length > 0) this.offer(this.options);
  }

  // ---- Words ----

  private text(line: string): string {
    return typeset(
      this.production.lines[line]?.[this.settings.language] ?? line,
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
    const place = who in this.production.stations ? who : 'front';
    const heard = voices && voice && this.sound.say(line, place);
    this.speech = {
      who,
      // Without a voice, lips stay closed rather than miming.
      levels: heard ? voice.level : [],
      time: 0,
      until: this.lineLength(line),
    };
    const name = this.production.names[who];
    this.ui.subtitle.replaceChildren();
    if (name) {
      const label = element('b', '');
      label.textContent = name;
      this.ui.subtitle.append(label);
    }
    this.ui.subtitle.append(this.text(line));
    this.ui.subtitle.lang = language;
    this.ui.subtitle.classList.add('on');
    this.ui.live.textContent = `${name ?? ''} : ${this.text(line)}`;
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
    const { choices, rule } = this.ui;
    const before = new Set(this.options.map((option) => option.id));
    const focused =
      document.activeElement instanceof HTMLElement
        ? document.activeElement.dataset.id
        : undefined;
    this.options = options;
    if (options.length === 0) {
      choices.classList.remove('on');
      rule.classList.remove('on');
      return;
    }
    choices.replaceChildren(
      ...options.map((option, i) => {
        const button = element('button', '');
        button.type = 'button';
        button.dataset.id = option.id;
        button.textContent = this.text(option.line);
        button.style.setProperty(
          '--i',
          before.has(option.id) ? '-9' : String(i),
        );
        button.onclick = () => this.choose(option.id);
        return button;
      }),
    );
    choices.classList.add('on');
    choices.lang = this.settings.language;
    if (focused)
      choices
        .querySelector<HTMLElement>(`[data-id="${CSS.escape(focused)}"]`)
        ?.focus();
    if (
      this.production.lines.rule &&
      before.size === 0 &&
      !this.root.dataset.told
    ) {
      this.root.dataset.told = 'yes';
      rule.textContent = this.text('rule');
      rule.classList.add('on');
    }
    this.sound.mood('quiet');
  }

  private choose(id: string): void {
    const buttons = [
      ...this.ui.choices.querySelectorAll<HTMLElement>('button'),
    ];
    for (const button of buttons)
      button.classList.toggle('picked', button.dataset.id === id);
    if (!this.director.choose(id)) return;
    this.turned = 0;
    this.near = false;
    this.ui.note.classList.remove('on');
    this.noteTimer = 0;
  }

  // ---- Cues ----

  private person(id: string) {
    const person = this.people.find((item) => item.actor.id === id);
    if (!person) throw new Error(`Nobody called "${id}"`);
    return person;
  }

  private readyClip(id: string): HTMLVideoElement | undefined {
    const video = this.clips.get(id);
    return video && video.readyState >= 4 ? video : undefined;
  }

  private perform(cue: Cue): void {
    const { sound, lightGoal } = this;
    switch (cue.do) {
      case 'say':
        this.sound.mood('talk');
        return this.say(cue.who, cue.line);
      case 'mood':
        return this.person(cue.who).actor.setMood(cue.mood);
      case 'look':
        return this.person(cue.who).actor.look(cue.at, cue.s);
      case 'gesture': {
        const { actor, placement } = this.person(cue.who);
        actor.play(cue.name);
        const place = cue.who in this.production.stations ? cue.who : 'front';
        if (cue.name === 'exhale' || cue.name === 'gasp')
          sound.play(cue.name, place);
        if (
          cue.name === 'press' ||
          cue.name === 'shift' ||
          cue.name === 'leanIn'
        )
          sound.play('cloth', place);
        if (cue.name === 'prop' && placement.rig.prop?.turn)
          sound.play('keys', place);
        return;
      }
      case 'pose': {
        const person = this.person(cue.who);
        const next =
          cue.pose === 'base'
            ? person.placement
            : person.placement.poses?.[cue.pose];
        // The swap itself waits for closed eyes, in draw().
        if (next && next.image !== person.look.image) {
          person.next = next;
          person.actor.blink();
        }
        return;
      }
      case 'camera':
        this.suggested = {
          x: this.production.stations[cue.at] ?? 0,
          zoom: cue.zoom ?? 1,
        };
        return;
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
        this.takes.set(cue.who, { video, mix: 0, left: video.duration });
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
        } else if (cue.id === 'swing') this.swingAge = 0;
        else if (cue.id === 'dip') this.flicker = 0.35;
        else if (cue.id === 'black') lightGoal.fade = 0;
        else if (cue.id === 'dawn') {
          Object.assign(lightGoal, { lamp: 0, dawn: 1, fade: 1 });
          Object.assign(this.light, { lamp: 0, dawn: 1 });
          sound.mood('dawn');
        }
        return;
      case 'custom':
        return this.custom(cue.id);
    }
  }

  private custom(id: string): void {
    if (id.startsWith('write:')) {
      this.sound.play('pencil', id.slice(6));
      this.show(
        this.ui.page,
        typeset(this.production.written?.(this.settings.language) ?? ''),
      );
    } else if (id === 'page-away') this.ui.page.classList.remove('on');
    else if (id.startsWith('leave:')) {
      const who = id.slice(6);
      for (const person of this.people)
        if (
          who === 'all' ||
          person.actor.id === who ||
          (who === 'back' && !person.placement.front)
        )
          person.goal = 0;
    }
  }

  private finish(): void {
    this.ui.subtitle.classList.remove('on');
    this.ui.caption.classList.remove('on');
    this.onEnd();
  }

  // ---- Frame ----

  private readonly frame = (now: number): void => {
    this.handle = requestAnimationFrame(this.frame);
    const dt = Math.min((now - this.last) / 1000, 0.1);
    this.last = now;
    this.readPad();
    if (this.paused || document.hidden) return;
    this.tick(dt);
    this.draw();
    // Lower the resolution before the player notices a stutter.
    this.slow = dt > 0.03 ? this.slow + 1 : Math.max(0, this.slow - 0.5);
    if (this.slow > 45 && this.renderer.quality > 0.5) {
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
    const { view, light, lightGoal, production, ui } = this;

    // Where the player looks: the scene suggests, the player decides.
    const px =
      this.pointer && this.pointer.kind !== 'touch'
        ? this.pointer.x * 2 - 1
        : 0;
    const edge = Math.max(0, Math.abs(px) - 0.62) / 0.38;
    const steer =
      Math.sign(px) * edge * edge * (3 - 2 * edge) * 1180 + this.stick * 1180;
    const limits = [
      Math.min(...production.stops),
      Math.max(...production.stops),
    ] as const;
    const aim = clamp(
      this.suggested.x + this.turned + steer,
      limits[0],
      limits[1],
    );
    view.x = ease(view.x, aim, this.settings.calmCamera ? 2 : 3, dt);
    const aspect = this.root.clientWidth / Math.max(1, this.root.clientHeight);
    const base = Math.max(1270, 640 / aspect);
    view.height = ease(
      view.height,
      (this.near ? base * 0.56 : base) / this.suggested.zoom,
      1.5,
      dt,
    );
    view.y = ease(
      view.y,
      this.near ? 1090 : 700 - (this.suggested.zoom - 1) * 600,
      2.4,
      dt,
    );
    const drift = this.settings.calmCamera ? 0 : 1;
    view.sway = [
      (Math.sin(this.time * 0.31) * 0.5 + Math.sin(this.time * 0.83) * 0.22) *
        drift +
        px * 0.6 * drift,
      (Math.sin(this.time * 0.43 + 1) * 0.4 +
        Math.sin(this.time * 1.21) * 0.15) *
        drift,
    ];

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
      take.mix = clamp(take.mix + (take.left > 0.25 ? dt : -dt) * 5, 0, 1);
      if (take.left <= 0 && take.mix === 0) this.takes.delete(who);
    }

    if (this.captionTimer > 0 && (this.captionTimer -= dt) <= 0)
      ui.caption.classList.remove('on');
    if (this.noteTimer > 0 && (this.noteTimer -= dt) <= 0)
      ui.note.classList.remove('on');

    const gaze = this.gazePoint();
    const found = Object.entries(production.places).find(
      ([, place]) =>
        Math.hypot(place.x - gaze.x, place.y - gaze.y) < place.r &&
        this.light.lamp > 0.5,
    )?.[0];
    const away = Math.abs(aim - this.suggested.x) > 320 || this.near;
    this.director.observe(found, away, dt);
    ui.ring.classList.toggle('near', found !== undefined);
    this.director.update(dt);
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
      if (person.next && pose.lids > 0.8) {
        person.look = person.next;
        delete person.next;
      }
      const take = this.takes.get(person.actor.id);
      return {
        placement: person.placement,
        pose,
        image: person.look.image,
        rig: person.look.rig,
        show: person.show,
        ...(take ? { clip: { video: take.video, mix: take.mix } } : {}),
      };
    });
    people.sort(
      (a, b) => Number(a.placement.front) - Number(b.placement.front),
    );
    this.renderer.render(this.view, this.light, people, this.time);
  }

  // ---- Input ----

  private readonly abort = new AbortController();

  private turn(direction: -1 | 1): void {
    const { stops } = this.production;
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
    const buttons = [
      ...this.ui.choices.querySelectorAll<HTMLElement>('button'),
    ];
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
        if (Math.abs(event.deltaY) > 4) this.near = event.deltaY < 0;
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
        const stop = this.production.stops.reduce((a, b) =>
          Math.abs(b - here) < Math.abs(a - here) ? b : a,
        );
        this.turned = stop - this.suggested.x;
      } else if (this.options.length > 0) this.near = !this.near;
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
          this.near = !this.near;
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
      if (pressed(6) || pressed(7)) this.near = !this.near;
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
