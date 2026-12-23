import { createRandom } from '../../stage/src/index.ts';

type Source = { readonly x: number; readonly z: number };

/** Continuous sounds. Each ambience gives them a level. */
const BEDS = {
  rain: ['window', 'bandpass', 2600, 0.5],
  gutter: ['window', 'lowpass', 420, 0.3],
  air: ['hall', 'lowpass', 180, 0.4],
  roof: ['front', 'bandpass', 1150, 0.5],
  open: ['front', 'highpass', 3200, 0.3],
  wind: ['hall', 'bandpass', 310, 1.6],
  water: ['front', 'bandpass', 900, 0.4],
  breath: ['front', 'bandpass', 620, 0.9],
} as const;
type Bed = keyof typeof BEDS;

interface Ambience {
  readonly beds: Partial<Record<Bed, number>>;
  readonly fridge?: number;
  readonly engine?: number;
  readonly clock?: boolean;
  readonly drip?: boolean;
  readonly birds?: boolean;
  /** 0 a small room, 1 the inside of a tower. */
  readonly hollow?: number;
  readonly score?: string;
}

/** Every place has a sound before it has a picture. */
const AMBIENCES: Readonly<Record<string, Ambience>> = {
  none: { beds: {} },
  title: { beds: { open: 0.012, gutter: 0.05, wind: 0.03 }, score: 'road' },
  car: { beds: { roof: 0.11, wind: 0.02 }, engine: 1, score: 'road' },
  bend: {
    beds: { open: 0.045, gutter: 0.1, wind: 0.05 },
    engine: 0.35,
    score: 'none',
  },
  porch: { beds: { open: 0.035, gutter: 0.16, rain: 0.03 }, score: 'house' },
  house: {
    beds: { rain: 0.018, gutter: 0.08, air: 0.07 },
    clock: true,
    score: 'house',
  },
  upstairs: {
    beds: { rain: 0.04, gutter: 0.1, wind: 0.02 },
    clock: true,
    score: 'house',
  },
  kitchen: {
    beds: { rain: 0.05, gutter: 0.12, air: 0.09, breath: 0.012 },
    fridge: 0.02,
    clock: true,
    drip: true,
    score: 'hearing',
  },
  crowd: {
    beds: { rain: 0.02, gutter: 0.06, air: 0.05, breath: 0.035 },
    fridge: 0.01,
    clock: true,
    score: 'hearing',
  },
  night: {
    beds: { rain: 0.03, gutter: 0.1, wind: 0.025 },
    clock: true,
    score: 'night',
  },
  dawn: {
    beds: { gutter: 0.05, wind: 0.02 },
    drip: true,
    birds: true,
    score: 'dawn',
  },
  empty: {
    beds: { gutter: 0.03, air: 0.05 },
    fridge: 0.05,
    clock: true,
    drip: true,
    score: 'none',
  },
  tank: { beds: { water: 0.16, wind: 0.03 }, birds: true, score: 'dawn' },
  lane: {
    beds: { wind: 0.05, gutter: 0.05, breath: 0.03 },
    drip: true,
    score: 'low',
  },
  hollow: {
    beds: { air: 0.12, wind: 0.02, breath: 0.03 },
    drip: true,
    hollow: 1,
    score: 'low',
  },
};

/** Slow chords, in semitones above D. Almost nothing, almost all the time. */
const SCORES: Readonly<
  Record<
    string,
    {
      readonly pad: readonly number[];
      readonly notes: readonly number[];
      readonly every: number;
      readonly level: number;
    }
  >
> = {
  none: { pad: [], notes: [], every: 99, level: 0 },
  road: { pad: [0, 7], notes: [12, 14, 19, 15], every: 9, level: 0.05 },
  house: { pad: [0, 12], notes: [24, 19, 22, 17], every: 11, level: 0.032 },
  hearing: { pad: [0], notes: [], every: 99, level: 0.03 },
  night: { pad: [0, 1], notes: [13], every: 17, level: 0.045 },
  dawn: { pad: [3, 10], notes: [22, 15, 19, 27], every: 8, level: 0.03 },
  low: { pad: [-12, -5, 1], notes: [1, 0], every: 13, level: 0.075 },
  verdict: { pad: [-12, 0, 6], notes: [6, 7], every: 7, level: 0.085 },
};

/**
 * Every sound of the room is synthesised, except voices. Each one has a
 * place: turning the head moves it around the listener.
 */
export class RoomSound {
  readonly context: AudioContext;
  private readonly master: GainNode;
  private readonly dry: GainNode;
  private readonly wet: GainNode;
  private readonly noise: AudioBuffer;
  private readonly random = createRandom(11);
  private readonly panners = new Map<
    string,
    { node: PannerNode; at: Source }
  >();
  private readonly beds = new Map<Bed, GainNode>();
  private readonly fridge: GainNode;
  private readonly engine: { gain: GainNode; tones: OscillatorNode[] };
  private readonly music: GainNode;
  private readonly rooms: { small: GainNode; hollow: GainNode };
  private readonly buffers = new Map<string, AudioBuffer>();
  private voice: AudioBufferSourceNode | undefined;
  private volume = 0.9;
  private now: Ambience = AMBIENCES.none!;
  private pad: { osc: OscillatorNode; gain: GainNode }[] = [];
  private playing = '';
  private quiet = false;
  private readonly timers: number[] = [];

  constructor() {
    const c = new AudioContext();
    this.context = c;
    this.master = c.createGain();
    this.master.gain.value = 0;
    const limiter = c.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.ratio.value = 6;
    this.master.connect(limiter).connect(c.destination);
    this.dry = c.createGain();
    this.dry.connect(this.master);
    this.wet = c.createGain();
    const send = (seconds: number, darkness: number, level: number) => {
      const room = c.createConvolver();
      room.buffer = this.makeRoom(seconds, darkness);
      const gain = c.createGain();
      gain.gain.value = level;
      this.wet.connect(room).connect(gain).connect(this.master);
      return gain;
    };
    this.rooms = { small: send(0.55, 0.4, 0.32), hollow: send(5.5, 0.5, 0) };
    this.music = c.createGain();
    this.music.gain.value = 0;
    this.music.connect(this.dry);
    this.music.connect(this.wet);

    this.noise = c.createBuffer(1, c.sampleRate * 4, c.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = this.random() * 2 - 1;

    this.station('front', { x: 0, z: 1.1 });
    this.station('hall', { x: 1.6, z: 2.4 });
    this.station('window', { x: -0.45, z: 1.7 });
    this.station('stove', { x: 0.4, z: 1.7 });
    for (const [id, [place, type, hertz, q]] of Object.entries(BEDS))
      this.beds.set(id as Bed, this.bed(place, type, hertz, q, 0));
    this.fridge = this.makeFridge();
    this.engine = this.makeEngine();
    this.dripLoop();
    this.clockLoop();
    this.birdLoop();
    this.noteLoop();
  }

  private station(id: string, at: Source): void {
    const known = this.panners.get(id);
    if (known) {
      this.panners.set(id, { node: known.node, at });
      return;
    }
    const node = this.context.createPanner();
    node.panningModel = 'HRTF';
    node.distanceModel = 'inverse';
    node.refDistance = 1;
    node.rolloffFactor = 0.7;
    node.connect(this.dry);
    node.connect(this.wet);
    this.panners.set(id, { node, at });
  }

  has(id: string): boolean {
    return this.panners.has(id) && this.here.has(id);
  }
  private here = new Set(['front', 'hall', 'window', 'stove']);

  /** The player is somewhere else: who is where, and what it sounds like. */
  place(ambience: string, stations: Readonly<Record<string, number>>): void {
    this.here = new Set(['front', 'hall', 'window', 'stove']);
    for (const [id, x] of Object.entries(stations)) {
      this.here.add(id);
      this.station(id, { x: x / 1180, z: 1.6 });
    }
    this.ambience(ambience);
  }

  ambience(name: string): void {
    this.now = AMBIENCES[name] ?? AMBIENCES.none!;
    const t = this.context.currentTime;
    const { now } = this;
    for (const [id, level] of this.beds)
      level.gain.setTargetAtTime(
        (now.beds[id] ?? 0) * (this.quiet ? 0.45 : 1),
        t,
        0.9,
      );
    this.fridge.gain.setTargetAtTime(
      (now.fridge ?? 0) * (this.quiet ? 4 : 1),
      t,
      this.quiet ? 0.5 : 1.2,
    );
    if (!now.engine) this.engine.gain.gain.setTargetAtTime(0, t, 0.4);
    const hollow = now.hollow ?? 0;
    this.rooms.hollow.gain.setTargetAtTime(hollow * 0.62, t, 0.4);
    this.rooms.small.gain.setTargetAtTime(0.32 * (1 - hollow), t, 0.4);
    this.score(now.score ?? 'none');
  }

  /** A held silence while someone decides: the rain steps back. */
  hold(quiet: boolean): void {
    if (quiet === this.quiet) return;
    this.quiet = quiet;
    const name = Object.entries(AMBIENCES).find(([, a]) => a === this.now)?.[0];
    if (name) this.ambience(name);
  }

  private makeEngine(): { gain: GainNode; tones: OscillatorNode[] } {
    const c = this.context;
    const gain = c.createGain();
    gain.gain.value = 0;
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 210;
    const tones = [1, 1.5, 2.02].map((ratio, i) => {
      const tone = c.createOscillator();
      tone.type = i === 0 ? 'sawtooth' : 'triangle';
      tone.frequency.value = 32 * ratio;
      const level = c.createGain();
      level.gain.value = [0.5, 0.35, 0.16][i]!;
      tone.connect(level).connect(filter);
      tone.start();
      return tone;
    });
    const road = c.createBufferSource();
    road.buffer = this.noise;
    road.loop = true;
    const low = c.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 260;
    const level = c.createGain();
    level.gain.value = 0.8;
    road.connect(low).connect(level).connect(filter);
    road.start();
    filter.connect(gain).connect(this.dry);
    return { gain, tones };
  }

  /** Engine, tyres and wipers follow the car. */
  drive(speed: number, wiped: boolean): void {
    const t = this.context.currentTime;
    const share = Math.min(1, speed / 17);
    this.engine.gain.gain.setTargetAtTime(
      (this.now.engine ?? 0) * (0.07 + share * 0.17),
      t,
      0.12,
    );
    this.engine.tones.forEach((tone, i) =>
      tone.frequency.setTargetAtTime(
        (27 + share * 23) * [1, 1.5, 2.02][i]!,
        t,
        0.15,
      ),
    );
    if (wiped) {
      this.burst('front', 380, 1.4, 0.42, 0.05);
      this.burst('front', 300, 1.4, 0.4, 0.04, 0.5);
      this.tone('front', 95, 70, 0.06, 0.09, 0.42);
    }
  }

  /** Changes the music without a seam. */
  score(name: string): void {
    if (name === this.playing) return;
    this.playing = name;
    const score = SCORES[name] ?? SCORES.none!;
    const c = this.context;
    const t = c.currentTime;
    for (const { osc, gain } of this.pad) {
      gain.gain.setTargetAtTime(0, t, 2.2);
      osc.stop(t + 14);
    }
    this.pad = score.pad.flatMap((semitone) =>
      [-4, 5].map((detune) => {
        const osc = c.createOscillator();
        osc.type = 'triangle';
        osc.frequency.value = 73.42 * 2 ** (semitone / 12);
        osc.detune.value = detune;
        const filter = c.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 340;
        const gain = c.createGain();
        gain.gain.value = 0;
        gain.gain.setTargetAtTime(
          score.level / Math.sqrt(score.pad.length),
          t,
          3.5,
        );
        osc.connect(filter).connect(gain).connect(this.music);
        osc.start();
        return { osc, gain };
      }),
    );
  }

  private noteLoop(): void {
    const next = () => {
      const score = SCORES[this.playing] ?? SCORES.none!;
      if (
        this.context.state === 'running' &&
        !this.quiet &&
        score.notes.length > 0
      ) {
        const semitone =
          score.notes[Math.floor(this.random() * score.notes.length)]!;
        this.piano(146.83 * 2 ** (semitone / 12), score.level * 1.5);
      }
      this.wait(next, score.every * (0.6 + this.random() * 0.9));
    };
    this.wait(next, 6);
  }

  /** A felt piano, far away. */
  private piano(hertz: number, level: number): void {
    const c = this.context;
    const t = c.currentTime;
    [1, 2.002, 3.01, 4.03].forEach((ratio, i) => {
      const osc = c.createOscillator();
      osc.frequency.value = hertz * ratio;
      const gain = c.createGain();
      const top = level * [1, 0.32, 0.12, 0.05][i]!;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(top, t + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.00005, t + 5.5 / (1 + i * 0.7));
      osc.connect(gain).connect(this.music);
      osc.start(t);
      osc.stop(t + 6);
    });
  }

  private birdLoop(): void {
    const next = () => {
      if (this.context.state === 'running' && this.now.birds)
        for (let i = 0; i < 2 + this.random() * 3; i++)
          this.tone(
            this.random() < 0.5 ? 'hall' : 'window',
            2900 + this.random() * 900,
            3500 + this.random() * 1300,
            0.07,
            0.012,
            i * 0.13,
          );
      this.wait(next, 3 + this.random() * 7);
    };
    this.wait(next, 3);
  }

  private wait(run: () => void, seconds: number): void {
    this.timers.push(window.setTimeout(run, seconds * 1000));
    if (this.timers.length > 60) this.timers.splice(0, 30);
  }

  private makeRoom(seconds: number, dark: number): AudioBuffer {
    const c = this.context;
    const buffer = c.createBuffer(2, c.sampleRate * seconds, c.sampleRate);
    for (let channel = 0; channel < 2; channel++) {
      const data = buffer.getChannelData(channel);
      let low = 0;
      for (let i = 0; i < data.length; i++) {
        const t = i / data.length;
        low += (this.random() * 2 - 1 - low) * (0.15 + dark - dark * t);
        data[i] = low * (1 - t) ** 3.2;
      }
    }
    return buffer;
  }

  private out(place: string): AudioNode {
    return this.panners.get(place)?.node ?? this.dry;
  }

  private bed(
    place: string,
    type: BiquadFilterType,
    hertz: number,
    q: number,
    gain: number,
  ): GainNode {
    const c = this.context;
    const source = c.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    const filter = c.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = hertz;
    filter.Q.value = q;
    const level = c.createGain();
    level.gain.value = gain;
    source.connect(filter).connect(level).connect(this.out(place));
    source.start(0, this.random() * 3);
    return level;
  }

  private makeFridge(): GainNode {
    const c = this.context;
    const level = c.createGain();
    level.gain.value = 0;
    for (const [hertz, gain] of [
      [50, 0.5],
      [100, 0.32],
      [151, 0.1],
      [249, 0.05],
    ] as const) {
      const tone = c.createOscillator();
      tone.frequency.value = hertz;
      const g = c.createGain();
      g.gain.value = gain;
      tone.connect(g).connect(level);
      tone.start();
    }
    level.connect(this.out('stove'));
    return level;
  }

  private later(seconds: number, run: () => void): void {
    setTimeout(() => {
      if (this.context.state === 'running') run();
    }, seconds * 1000);
  }

  private dripLoop(): void {
    const next = () => {
      if (this.context.state === 'running' && this.now.drip)
        this.play('drip', 'hall', 0.5);
      this.wait(next, 0.9 + this.random() * 3.8);
    };
    next();
  }

  private clockLoop(): void {
    let tick = false;
    const next = () => {
      tick = !tick;
      if (this.context.state === 'running' && this.now.clock)
        this.burst('hall', tick ? 1900 : 1500, 9, 0.012, 0.05);
      this.wait(next, 1);
    };
    next();
  }

  private burst(
    place: string,
    hertz: number,
    q: number,
    length: number,
    gain: number,
    delay = 0,
  ): void {
    const c = this.context;
    const t = c.currentTime + delay;
    const source = c.createBufferSource();
    source.buffer = this.noise;
    const filter = c.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = hertz;
    filter.Q.value = q;
    const level = c.createGain();
    level.gain.setValueAtTime(0, t);
    level.gain.linearRampToValueAtTime(
      gain * Math.sqrt(q),
      t + Math.min(0.012, length / 3),
    );
    level.gain.exponentialRampToValueAtTime(0.0001, t + length);
    source.connect(filter).connect(level).connect(this.out(place));
    source.start(t, this.random() * 3);
    source.stop(t + length + 0.05);
  }

  private tone(
    place: string,
    from: number,
    to: number,
    length: number,
    gain: number,
    delay = 0,
    type: OscillatorType = 'sine',
  ): void {
    const c = this.context;
    const t = c.currentTime + delay;
    const osc = c.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + length);
    const level = c.createGain();
    level.gain.setValueAtTime(0, t);
    level.gain.linearRampToValueAtTime(gain, t + 0.006);
    level.gain.exponentialRampToValueAtTime(0.0001, t + length);
    osc.connect(level).connect(this.out(place));
    osc.start(t);
    osc.stop(t + length + 0.05);
  }

  play(id: string, place = 'front', gain = 1): void {
    const r = this.random;
    switch (id) {
      case 'knock':
        for (const at of [0, 0.42, 0.8]) {
          this.tone(place, 130, 62, 0.16, 0.85 * gain, at);
          this.burst(place, 420, 1.2, 0.07, 0.5 * gain, at);
        }
        break;
      case 'door':
        this.tone(place, 78, 44, 0.5, 0.7 * gain);
        this.burst(place, 240, 0.8, 0.3, 0.4 * gain);
        for (let i = 0; i < 9; i++)
          this.burst(
            place,
            700 + i * 45,
            14,
            0.09,
            0.07 * gain,
            0.35 + i * 0.075,
          );
        break;
      case 'steps':
        for (let i = 0; i < 7; i++) {
          this.tone(
            place,
            95 + r() * 20,
            55,
            0.12,
            0.16 * gain,
            i * 0.4 + r() * 0.1,
          );
          this.burst(place, 1300, 0.7, 0.08, 0.03 * gain, i * 0.4 + 0.03);
        }
        break;
      case 'creak': {
        let at = 0;
        for (let i = 0; i < 16; i++) {
          this.burst(place, 480 + i * 22 + r() * 40, 18, 0.05, 0.05 * gain, at);
          at += 0.018 + r() * 0.03;
        }
        break;
      }
      case 'cloth':
        this.burst(place, 2400, 0.6, 0.28, 0.035 * gain);
        this.burst(place, 3400, 0.7, 0.2, 0.025 * gain, 0.14);
        break;
      case 'inhale':
        this.burst(place, 1500, 0.8, 0.7, 0.03 * gain);
        break;
      case 'exhale':
        this.burst(place, 900, 0.7, 1.2, 0.04 * gain);
        break;
      case 'gasp':
        this.burst(place, 2100, 0.9, 0.3, 0.08 * gain);
        break;
      case 'keys':
        for (let i = 0; i < 6; i++)
          this.tone(
            place,
            2600 + r() * 3400,
            2500 + r() * 3000,
            0.09 + r() * 0.16,
            0.022 * gain,
            i * 0.035 + r() * 0.03,
            'triangle',
          );
        break;
      case 'pencil':
        for (let i = 0; i < 26; i++)
          this.burst(
            place,
            3000 + r() * 1800,
            1.4,
            0.05 + r() * 0.07,
            0.03 * gain,
            i * 0.13 + r() * 0.06,
          );
        break;
      case 'chair':
        for (let i = 0; i < 22; i++)
          this.burst(place, 210 + r() * 90, 7, 0.06, 0.13 * gain, i * 0.026);
        this.tone(place, 120, 70, 0.14, 0.4 * gain, 0.62);
        break;
      case 'chair-street':
        this.burst(place, 330, 3, 0.05, 0.35 * gain);
        this.tone(place, 210, 120, 0.09, 0.35 * gain);
        this.burst(place, 480, 3, 0.05, 0.22 * gain, 0.11);
        break;
      case 'brake':
        for (let i = 0; i < 26; i++)
          this.burst(
            place,
            620 - i * 9 + r() * 90,
            5,
            0.09,
            0.07 * gain,
            i * 0.045,
          );
        this.burst(place, 190, 1, 0.5, 0.3 * gain, 1.1);
        break;
      case 'car-door':
        this.tone(place, 105, 48, 0.22, 0.7 * gain);
        this.burst(place, 900, 1.2, 0.05, 0.3 * gain);
        this.burst(place, 260, 1, 0.16, 0.35 * gain, 0.03);
        break;
      case 'grass':
        for (let i = 0; i < 9; i++)
          this.burst(
            place,
            3000 + r() * 1500,
            0.8,
            0.16,
            0.05 * gain,
            i * 0.42 + r() * 0.1,
          );
        break;
      case 'wet-steps':
        for (let i = 0; i < 6; i++) {
          this.burst(
            place,
            1500 + r() * 700,
            0.8,
            0.12,
            0.07 * gain,
            i * 0.52 + r() * 0.05,
          );
          this.tone(place, 90, 55, 0.08, 0.09 * gain, i * 0.52);
        }
        break;
      case 'stairs':
        for (let i = 0; i < 8; i++) {
          this.tone(place, 108 + i * 4, 58, 0.13, 0.22 * gain, i * 0.46);
          if (i % 3 === 1)
            for (let k = 0; k < 6; k++)
              this.burst(
                place,
                420 + k * 30,
                16,
                0.05,
                0.05 * gain,
                i * 0.46 + 0.06 + k * 0.03,
              );
        }
        break;
      case 'latch':
        this.burst(place, 1700, 5, 0.03, 0.25 * gain);
        this.burst(place, 1100, 5, 0.04, 0.2 * gain, 0.09);
        this.tone(place, 160, 90, 0.08, 0.16 * gain, 0.1);
        break;
      case 'beep':
        this.tone(place, 1000, 1000, 0.42, 0.07 * gain, 0, 'triangle');
        break;
      case 'tape':
        this.burst(place, 1700, 0.4, 1.2, 0.018 * gain);
        this.burst(place, 2600, 6, 0.02, 0.18 * gain);
        break;
      case 'drawer':
        for (let i = 0; i < 14; i++)
          this.burst(
            place,
            330 + i * 14 + r() * 50,
            6,
            0.05,
            0.09 * gain,
            i * 0.034,
          );
        this.tone(place, 130, 80, 0.1, 0.25 * gain, 0.5);
        break;
      case 'drag':
        // Furniture carried and dragged, somewhere outside.
        for (let i = 0; i < 46; i++)
          this.burst(
            place,
            240 + r() * 160 + (i % 12) * 14,
            6,
            0.07,
            0.1 * gain * (0.4 + r()),
            i * 0.036,
          );
        this.tone(place, 100, 55, 0.18, 0.4 * gain, 1.75);
        break;
      case 'sweep':
        for (const at of [0, 1.1, 2.3])
          this.burst(place, 2100, 0.6, 0.55, 0.03 * gain, at);
        break;
      case 'murmur':
        for (let i = 0; i < 34; i++)
          this.burst(
            place,
            210 + r() * 340,
            5,
            0.12 + r() * 0.1,
            0.035 * gain,
            i * 0.09 + r() * 0.05,
          );
        break;
      case 'bench':
        for (const at of [0, 0.7, 1.2]) {
          this.tone(place, 90 + r() * 30, 45, 0.2, 0.42 * gain, at);
          this.burst(place, 300, 2, 0.09, 0.25 * gain, at);
        }
        break;
      case 'heavy-door':
        for (let i = 0; i < 60; i++)
          this.burst(
            place,
            120 + i * 2.4 + r() * 26,
            13,
            0.12,
            0.15 * gain,
            i * 0.05,
          );
        this.tone(place, 52, 27, 2.6, 0.8 * gain, 3);
        this.burst(place, 140, 0.8, 0.9, 0.5 * gain, 3);
        break;
      case 'crowd-stand':
        for (let i = 0; i < 24; i++) {
          this.burst(place, 260 + r() * 260, 5, 0.09, 0.09 * gain, r() * 0.9);
          this.burst(place, 2200 + r() * 900, 0.7, 0.2, 0.02 * gain, r() * 1.2);
        }
        break;
      case 'heart':
        for (const at of [0, 0.26, 1.05, 1.31])
          this.tone(
            'front',
            58,
            36,
            0.2,
            (at % 1 < 0.1 ? 0.5 : 0.34) * gain,
            at,
          );
        break;
      case 'engines':
        for (let i = 0; i < 90; i++)
          this.burst(
            place,
            60 + (i % 5) * 13,
            4,
            0.2,
            0.12 * gain * Math.min(1, i / 60),
            i * 0.07,
          );
        break;
      case 'lamp':
        this.burst(place, 3400, 5, 0.03, 0.2 * gain);
        break;
      case 'drip':
        this.tone(place, 900 + r() * 500, 1700, 0.05, 0.035 * gain);
        break;
      case 'horn':
        for (const at of [0, 0.34])
          for (const hertz of [392, 494])
            this.tone(
              place,
              hertz,
              hertz * 0.995,
              0.17,
              0.09 * gain,
              at,
              'sawtooth',
            );
        break;
      case 'engine':
        for (let i = 0; i < 40; i++)
          this.burst(
            place,
            85 + (i % 3) * 14,
            5,
            0.12,
            0.14 * gain * Math.sin((Math.PI * i) / 40),
            i * 0.1,
          );
        break;
    }
  }

  async load(id: string, url: string): Promise<void> {
    const response = await fetch(url);
    if (!response.ok) return;
    this.buffers.set(
      id,
      await this.context.decodeAudioData(await response.arrayBuffer()),
    );
  }

  /** Returns false when the recording is not there: subtitles carry on alone. */
  say(id: string, place: string, gain = 1): boolean {
    const buffer = this.buffers.get(id);
    this.hush();
    if (!buffer) return false;
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    const level = this.context.createGain();
    level.gain.value = gain * this.voiceVolume;
    source.connect(level).connect(this.out(place));
    source.start();
    this.voice = source;
    return true;
  }

  hush(): void {
    this.voice?.stop();
    this.voice = undefined;
  }

  /** `x` is where the player faces, in the same units as the places. */
  face(x: number): void {
    const t = this.context.currentTime;
    for (const { node, at } of this.panners.values()) {
      const angle = (at.x - x) * (Math.PI / 3);
      node.positionX.setTargetAtTime(Math.sin(angle) * at.z, t, 0.05);
      node.positionZ.setTargetAtTime(-Math.cos(angle) * at.z, t, 0.05);
    }
  }

  private voiceVolume = 1;

  setVolumes(all: number, voice: number, music: number): void {
    this.volume = all;
    this.voiceVolume = voice;
    const t = this.context.currentTime;
    this.master.gain.setTargetAtTime(all, t, 0.08);
    this.music.gain.setTargetAtTime(music, t, 0.3);
  }

  close(): void {
    for (const timer of this.timers) clearTimeout(timer);
    void this.context.close();
  }

  async start(): Promise<void> {
    await this.context.resume();
    this.master.gain.setTargetAtTime(
      this.volume,
      this.context.currentTime,
      0.4,
    );
  }

  afterwards(seconds: number, id: string, place: string, gain = 1): void {
    this.later(seconds, () => this.play(id, place, gain));
  }

  /** Stop everything while the page is hidden or the game is paused. */
  pause(paused: boolean): void {
    void (paused ? this.context.suspend() : this.context.resume());
  }
}
