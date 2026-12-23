import type { Pose } from '../../stage/src/index.ts';
import type { Library, Picture } from './library.ts';
import type { PersonDef, Placement, SetDef } from './production.ts';
import {
  dustFragment,
  dustVertex,
  finishFragment,
  personFragment,
  personVertex,
  plateFragment,
  quadVertex,
  roadFragment,
} from './shaders.ts';

export interface View {
  x: number;
  y: number;
  /** World units from top to bottom of the screen. */
  height: number;
  sway: readonly [number, number];
}

export interface Light {
  lamp: number;
  swing: number;
  dawn: number;
  fade: number;
}

export interface Shown {
  readonly placement: Placement;
  readonly person: PersonDef;
  readonly pose: Pose;
  /** Tile painted over the eyes or the whole face. */
  readonly face?: string;
  readonly show: number;
  readonly clip?: { readonly video: HTMLVideoElement; readonly mix: number };
}

/** What is seen of the road. Lengths in metres. */
export interface Drive {
  readonly distance: number;
  readonly speed: number;
  /** How far ahead the man stands. Negative: nobody. */
  readonly man: number;
  readonly manImage: string;
  /** Seconds since the wipers last started. */
  readonly wipe: number;
  /** How far behind the man is. 0: nothing in the mirror. */
  readonly behind: number;
  readonly brake: number;
}

export interface Frame {
  readonly set: SetDef;
  /** Name of the picture, once overlays are painted. */
  readonly image: string;
  readonly film?: HTMLVideoElement;
  /** Previous picture, while the new one appears over it. */
  readonly from?: { readonly image: string; readonly mix: number };
  readonly drive?: Drive;
}

const IMAGE = [1086, 1448] as const;

class Program {
  readonly id: WebGLProgram;
  private readonly found = new Map<string, WebGLUniformLocation | null>();
  private readonly gl: WebGL2RenderingContext;

  constructor(gl: WebGL2RenderingContext, vertex: string, fragment: string) {
    this.gl = gl;
    this.id = gl.createProgram()!;
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (
        !gl.getShaderParameter(shader, gl.COMPILE_STATUS) &&
        !gl.isContextLost()
      )
        throw new Error(gl.getShaderInfoLog(shader) ?? 'Shader error');
      gl.attachShader(this.id, shader);
    }
    gl.bindAttribLocation(this.id, 0, 'a');
    gl.linkProgram(this.id);
    if (!gl.getProgramParameter(this.id, gl.LINK_STATUS) && !gl.isContextLost())
      throw new Error(gl.getProgramInfoLog(this.id) ?? 'Link error');
  }

  set(name: string, ...values: readonly number[]): void {
    if (!this.found.has(name))
      this.found.set(name, this.gl.getUniformLocation(this.id, name));
    const at = this.found.get(name) ?? null;
    const [a = 0, b = 0, c = 0, d = 0] = values;
    if (values.length === 1) this.gl.uniform1f(at, a);
    else if (values.length === 2) this.gl.uniform2f(at, a, b);
    else if (values.length === 3) this.gl.uniform3f(at, a, b, c);
    else this.gl.uniform4f(at, a, b, c, d);
  }

  integer(name: string, value: number): void {
    this.gl.uniform1i(this.gl.getUniformLocation(this.id, name), value);
  }
}

export class Renderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly library: Library;
  private readonly budget: number;
  private gl!: WebGL2RenderingContext;
  private programs!: Record<
    'plate' | 'road' | 'person' | 'dust' | 'finish',
    Program
  >;
  private textures = new Map<
    string,
    { texture: WebGLTexture; source: Picture; weight: number; used: number }
  >();
  private clip!: WebGLTexture;
  private film!: WebGLTexture;
  private blank!: WebGLTexture;
  private frames = 0;
  private quad!: WebGLBuffer;
  private dust!: WebGLBuffer;
  private readonly particles = 90;
  /** Lowered automatically on slow machines. */
  quality = 1;

  constructor(
    canvas: HTMLCanvasElement,
    library: Library,
    /** Graphics memory for pictures, in megabytes. */
    budget = 260,
  ) {
    this.canvas = canvas;
    this.library = library;
    this.budget = budget;
    this.setUp();
    const { signal } = this.life;
    canvas.addEventListener(
      'webglcontextlost',
      (event) => event.preventDefault(),
      { signal },
    );
    canvas.addEventListener('webglcontextrestored', () => this.setUp(), {
      signal,
    });
  }

  private readonly life = new AbortController();

  /** Gives the graphics memory back: the canvas is about to serve again. */
  dispose(): void {
    this.life.abort();
    const { gl } = this;
    for (const { texture } of this.textures.values()) gl.deleteTexture(texture);
    for (const texture of [this.clip, this.film, this.blank])
      gl.deleteTexture(texture);
    for (const program of Object.values(this.programs))
      gl.deleteProgram(program.id);
    gl.deleteBuffer(this.quad);
    gl.deleteBuffer(this.dust);
    this.textures.clear();
  }

  private setUp(): void {
    const gl = this.canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
    });
    if (!gl) throw new Error('WebGL 2 is not available');
    this.gl = gl;
    this.programs = {
      plate: new Program(gl, quadVertex, plateFragment),
      road: new Program(gl, quadVertex, roadFragment),
      person: new Program(gl, personVertex, personFragment),
      dust: new Program(gl, dustVertex, dustFragment),
      finish: new Program(gl, quadVertex, finishFragment),
    };
    this.quad = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW,
    );
    this.dust = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dust);
    const seeds = Float32Array.from(
      { length: this.particles * 3 },
      (_, i) => (i * 0.61803 + (i % 7) * 0.137) % 1,
    );
    gl.bufferData(gl.ARRAY_BUFFER, seeds, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    this.textures = new Map();
    const small = () => {
      const texture = this.makeTexture();
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        1,
        1,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        new Uint8Array(4),
      );
      return texture;
    };
    this.clip = small();
    this.film = small();
    this.blank = small();
  }

  /** Sends a picture to the graphics card, and lets go of the oldest ones. */
  private texture(name: string | undefined): WebGLTexture {
    const { gl } = this;
    const source = name === undefined ? undefined : this.library.get(name);
    if (name === undefined || !source) return this.blank;
    const known = this.textures.get(name);
    if (known?.source === source) {
      known.used = this.frames;
      return known.texture;
    }
    if (known) gl.deleteTexture(known.texture);
    gl.activeTexture(gl.TEXTURE7);
    const texture = this.makeTexture();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      gl.LINEAR_MIPMAP_LINEAR,
    );
    const weight = (source.width * source.height * 4 * 1.34) / 1e6;
    this.textures.set(name, { texture, source, weight, used: this.frames });
    let total = [...this.textures.values()].reduce(
      (sum, t) => sum + t.weight,
      0,
    );
    for (const [other, item] of [...this.textures].sort(
      (a, b) => a[1].used - b[1].used,
    )) {
      if (total <= this.budget || item.used >= this.frames - 2) break;
      gl.deleteTexture(item.texture);
      this.textures.delete(other);
      total -= item.weight;
    }
    return texture;
  }

  /** Prepares a picture before it is needed, to avoid a hitch. */
  warm(name: string): void {
    if (!this.gl.isContextLost()) this.texture(name);
  }

  private bind(unit: number, texture: WebGLTexture): void {
    this.gl.activeTexture(this.gl.TEXTURE0 + unit);
    this.gl.bindTexture(this.gl.TEXTURE_2D, texture);
  }

  private bindVideo(
    unit: number,
    texture: WebGLTexture,
    video: HTMLVideoElement,
  ): void {
    const { gl } = this;
    this.bind(unit, texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  }

  private makeTexture(): WebGLTexture {
    const { gl } = this;
    const texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return texture;
  }

  private begin(
    program: Program,
    view: View,
    light: Light,
    time: number,
  ): void {
    this.gl.useProgram(program.id);
    program.set('uCam', view.x, view.y, view.height);
    program.set('uView', this.canvas.width, this.canvas.height);
    program.set('uSway', view.sway[0], view.sway[1]);
    program.set('uLamp', light.lamp);
    program.set('uSwing', light.swing);
    program.set('uDawn', light.dawn);
    program.set('uTime', time);
  }

  private drawQuad(): void {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  render(
    frame: Frame,
    view: View,
    light: Light,
    people: readonly Shown[],
    time: number,
  ): void {
    const { gl, canvas } = this;
    if (gl.isContextLost()) return;
    this.frames++;
    const { set } = frame;
    const ratio = Math.min(devicePixelRatio || 1, 2) * this.quality;
    const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
    const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    gl.disable(gl.BLEND);
    // A picture that is already lit only needs its own flicker.
    const still = { ...light, swing: 0, dawn: 0 };
    if (frame.drive) this.drawRoad(frame, frame.drive, view, time);
    else
      this.drawPlate(
        frame,
        view,
        set.kind === 'room'
          ? { ...light, dawn: 0, lamp: set.day ? 1 : light.lamp }
          : still,
        time,
      );

    const { person, dust, finish } = this.programs;
    gl.enable(gl.BLEND);
    if (people.length > 0) {
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      this.begin(person, view, light, time);
      person.integer('uTex', 0);
      person.integer('uClip', 1);
      person.integer('uTiles', 2);
      const halfWidth = (view.height * width) / height / 2;
      for (const item of people) {
        const { placement } = item;
        const reach = (IMAGE[0] * placement.scale) / 2 + 60;
        if (
          item.show <= 0 ||
          Math.abs(placement.x - view.x) > halfWidth + reach
        )
          continue;
        this.drawPerson(person, item);
      }
    }
    if (set.kind === 'room' && this.quality > 0.6) {
      gl.blendFunc(gl.ONE, gl.ONE);
      this.begin(dust, view, light, time);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.dust);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.POINTS, 0, this.particles);
    }
    gl.blendFunc(gl.ONE, gl.SRC_ALPHA);
    this.begin(finish, view, light, time);
    finish.set('uFade', light.fade);
    finish.set('uGrain', 0.05);
    finish.set('uEdge', set.kind === 'room' ? 1 : 0.55);
    this.drawQuad();
  }

  private drawPlate(
    frame: Frame,
    view: View,
    light: Light,
    time: number,
  ): void {
    const { set } = frame;
    const { plate } = this.programs;
    const room = set.kind === 'room';
    const image = this.texture(frame.image);
    const from = this.texture(frame.from?.image ?? frame.image);
    const depth = this.texture(set.depth);
    this.begin(plate, view, light, time);
    if (frame.film && frame.film.readyState >= 2)
      this.bindVideo(0, this.film, frame.film);
    else this.bind(0, image);
    this.bind(1, from);
    this.bind(2, depth);
    plate.integer('uTex', 0);
    plate.integer('uPrev', 1);
    plate.integer('uDepth', 2);
    plate.set('uMix', frame.from ? frame.from.mix : 1);
    plate.set('uSize', set.width, set.height);
    plate.set('uTable', set.tableY ?? 1e6);
    plate.set('uRelief', set.depth && this.library.get(set.depth) ? 34 : 0);
    plate.set('uDim', room ? 1 : 0);
    plate.set('uSoft', 0);
    plate.set('uRain', set.rain ?? 0);
    plate.set('uMist', set.mist ?? 0);
    plate.set('uWater', set.water ?? 0);
    plate.set('uCrowd', ...(set.crowd ?? [0, 0, 0, 0]));
    const panes = set.windows ?? [];
    plate.integer('uPanes', panes.length);
    panes.forEach((pane, i) => plate.set(`uGlass[${i}]`, ...pane));
    for (let i = 0; i < 4; i++)
      plate.set(`uGlow[${i}]`, ...(set.glows?.[i] ?? [0, 0, 0, 0]));
    this.drawQuad();
  }

  private drawRoad(frame: Frame, drive: Drive, view: View, time: number): void {
    const { road } = this.programs;
    const car = this.texture(frame.image);
    const man = this.texture(drive.manImage);
    this.begin(road, view, { lamp: 1, swing: 0, dawn: 0, fade: 1 }, time);
    this.bind(0, car);
    this.bind(1, man);
    road.integer('uTex', 0);
    road.integer('uMan', 1);
    road.set('uSize', frame.set.width, frame.set.height);
    road.set('uDist', drive.distance);
    road.set('uSpeed', drive.speed);
    road.set('uManZ', drive.man);
    road.set('uWipe', drive.wipe);
    road.set('uRain', frame.set.rain ?? 1);
    road.set('uBehind', drive.behind);
    road.set('uBrake', drive.brake);
    this.drawQuad();
  }

  private drawPerson(
    program: Program,
    { placement, person, pose, face, show, clip }: Shown,
  ): void {
    const { rig, tiles } = person;
    const image = this.texture(person.image);
    const atlas = this.texture(tiles?.image);

    this.bind(0, image);
    this.bind(2, atlas);
    const painted = tiles && this.library.get(tiles.image) ? tiles : undefined;
    program.set(
      'uTileBox',
      ...(painted
        ? [painted.x, painted.y, painted.size, painted.names.length]
        : [0, 0, 1, 1]),
    );
    const eyes = face && painted ? painted.names.indexOf(face) : -1;
    const lips = painted ? painted.names.indexOf('open') : -1;
    const open = Math.min(1, Math.max(0, (pose.jaw - 0.12) / 0.5));
    program.set('uTile', eyes, 1, lips, open * open * (3 - 2 * open));
    if (clip && clip.mix > 0 && clip.video.readyState >= 2) {
      this.bindVideo(1, this.clip, clip.video);
      program.set('uClipMix', clip.mix);
    } else program.set('uClipMix', 0);
    program.set('uImage', IMAGE[0], IMAGE[1]);
    program.set(
      'uPlace',
      placement.x,
      placement.y,
      placement.scale,
      placement.flip ? -1 : 1,
    );
    program.set('uDepth', placement.front ? 0 : 0.6);
    program.set('uLight', placement.light);
    program.set('uBlur', placement.blur);
    program.set('uShow', show);
    program.set('uSeated', placement.front ? 1 : 0);
    rig.eyes.forEach((eye, i) => {
      program.set(`uEye[${i}]`, ...eye.c, ...eye.ax);
      program.set(`uLid[${i}]`, eye.w, eye.up, eye.low, eye.top);
    });
    rig.brows.forEach((brow, i) => program.set(`uBrow[${i}]`, ...brow));
    rig.inner.forEach((brow, i) => program.set(`uInner[${i}]`, ...brow));
    program.set('uNose', ...rig.nose);
    program.set('uChin', ...rig.chin);
    program.set('uHead', ...rig.head);
    program.set('uMouth', ...rig.mouth.c, ...rig.mouth.ax);
    program.set('uLip', rig.mouth.w, rig.mouth.sag, rig.mouth.chin);
    program.set('uHands', ...rig.hands[0], ...rig.hands[1]);
    program.set('uGazePx', ...rig.gaze);
    const { prop } = rig;
    program.set(
      'uProp',
      ...(prop ? [...prop.c, prop.r, prop.turn] : [0, 0, 0, 0]),
    );
    program.set(
      'uPropMove',
      ...(prop ? [...prop.pivot, ...prop.slide] : [0, 0, 0, 0]),
    );
    const flip = placement.flip ? -1 : 1;
    program.set('uHeadMove', pose.headX * flip, pose.headY);
    program.set('uGaze', pose.gazeX * flip, pose.gazeY);
    program.set('uBreath', pose.breath);
    program.set('uRoll', pose.roll * flip);
    program.set('uLids', pose.lids);
    program.set('uBrowUp', pose.brow);
    program.set('uJaw', pose.jaw);
    program.set('uSmile', pose.mouth);
    program.set('uSwallow', pose.swallow);
    program.set('uLean', pose.lean);
    program.set('uTremor', pose.tremor);
    program.set('uPress', pose.press);
    program.set('uHeld', pose.prop);
    this.drawQuad();
  }
}
