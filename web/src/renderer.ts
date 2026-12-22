import type { Pose } from '../../stage/src/index.ts';
import type { Placement, Production, Rig } from './production.ts';
import {
  backdropFragment,
  dustFragment,
  dustVertex,
  finishFragment,
  personFragment,
  personVertex,
  quadVertex,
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
  readonly pose: Pose;
  readonly image: string;
  readonly rig: Rig;
  readonly show: number;
  readonly clip?: { readonly video: HTMLVideoElement; readonly mix: number };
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
  private readonly production: Production;
  private readonly images: ReadonlyMap<string, ImageBitmap | HTMLImageElement>;
  private gl!: WebGL2RenderingContext;
  private programs!: Record<'backdrop' | 'person' | 'dust' | 'finish', Program>;
  private textures = new Map<string, WebGLTexture>();
  private clip!: WebGLTexture;
  private quad!: WebGLBuffer;
  private dust!: WebGLBuffer;
  private readonly particles = 90;
  /** Lowered automatically on slow machines. */
  quality = 1;

  constructor(
    canvas: HTMLCanvasElement,
    production: Production,
    images: ReadonlyMap<string, ImageBitmap | HTMLImageElement>,
  ) {
    this.canvas = canvas;
    this.production = production;
    this.images = images;
    this.setUp();
    canvas.addEventListener('webglcontextlost', (event) =>
      event.preventDefault(),
    );
    canvas.addEventListener('webglcontextrestored', () => this.setUp());
  }

  private setUp(): void {
    const gl = this.canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
    });
    if (!gl) throw new Error('WebGL 2 is not available');
    this.gl = gl;
    this.programs = {
      backdrop: new Program(gl, quadVertex, backdropFragment),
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
    for (const [name, image] of this.images) {
      const texture = this.makeTexture();
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        image,
      );
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(
        gl.TEXTURE_2D,
        gl.TEXTURE_MIN_FILTER,
        gl.LINEAR_MIPMAP_LINEAR,
      );
      this.textures.set(name, texture);
    }
    this.clip = this.makeTexture();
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
    view: View,
    light: Light,
    people: readonly Shown[],
    time: number,
  ): void {
    const { gl, canvas, production } = this;
    if (gl.isContextLost()) return;
    const ratio = Math.min(devicePixelRatio || 1, 2) * this.quality;
    const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
    const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    gl.disable(gl.BLEND);

    const { backdrop, person, dust, finish } = this.programs;
    this.begin(backdrop, view, light, time);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(
      gl.TEXTURE_2D,
      this.textures.get(production.backdrop.image)!,
    );
    backdrop.set(
      'uSize',
      production.backdrop.width,
      production.backdrop.height,
    );
    backdrop.set('uTable', production.tableY);
    backdrop.integer('uPanes', production.windows.length);
    production.windows.forEach((pane, i) =>
      backdrop.set(`uGlass[${i}]`, ...pane),
    );
    this.drawQuad();

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.begin(person, view, light, time);
    person.integer('uClip', 1);
    const halfWidth = (view.height * width) / height / 2;
    for (const item of people) {
      const { placement } = item;
      const reach = (IMAGE[0] * placement.scale) / 2 + 60;
      if (item.show <= 0 || Math.abs(placement.x - view.x) > halfWidth + reach)
        continue;
      this.drawPerson(person, item);
    }

    gl.blendFunc(gl.ONE, gl.ONE);
    this.begin(dust, view, light, time);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dust);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.POINTS, 0, this.particles);

    gl.blendFunc(gl.ONE, gl.SRC_ALPHA);
    this.begin(finish, view, light, time);
    finish.set('uFade', light.fade);
    finish.set('uGrain', 0.05);
    this.drawQuad();
  }

  private drawPerson(
    program: Program,
    { placement, pose, image, rig, show, clip }: Shown,
  ): void {
    const { gl } = this;

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.textures.get(image)!);
    if (clip && clip.mix > 0 && clip.video.readyState >= 2) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.clip);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        clip.video,
      );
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
