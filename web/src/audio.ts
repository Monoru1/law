import { createRandom } from '../../stage/src/index.ts';

type Source = { readonly x: number; readonly z: number };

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
  private readonly rain: GainNode;
  private readonly fridge: GainNode;
  private readonly buffers = new Map<string, AudioBuffer>();
  private voice: AudioBufferSourceNode | undefined;
  private volume = 0.9;

  constructor(places: Readonly<Record<string, Source>>) {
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
    this.wet.gain.value = 0.32;
    const room = c.createConvolver();
    room.buffer = this.makeRoom(0.55);
    this.wet.connect(room).connect(this.master);

    this.noise = c.createBuffer(1, c.sampleRate * 4, c.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = this.random() * 2 - 1;

    for (const [id, at] of Object.entries(places)) {
      const node = c.createPanner();
      node.panningModel = 'HRTF';
      node.distanceModel = 'inverse';
      node.refDistance = 1;
      node.rolloffFactor = 0.7;
      node.connect(this.dry);
      node.connect(this.wet);
      this.panners.set(id, { node, at });
    }
    this.rain = this.bed('window', 'bandpass', 2600, 0.5, 0.05);
    this.bed('window', 'lowpass', 420, 0.3, 0.12);
    this.bed('hall', 'lowpass', 180, 0.4, 0.09);
    this.fridge = this.makeFridge();
    this.dripLoop();
    this.clockLoop();
  }

  private makeRoom(seconds: number): AudioBuffer {
    const c = this.context;
    const buffer = c.createBuffer(2, c.sampleRate * seconds, c.sampleRate);
    for (let channel = 0; channel < 2; channel++) {
      const data = buffer.getChannelData(channel);
      let low = 0;
      for (let i = 0; i < data.length; i++) {
        const t = i / data.length;
        low += (this.random() * 2 - 1 - low) * (0.55 - 0.4 * t);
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

  /** The fridge starts, or the rain steps back. `quiet` is a held silence. */
  mood(kind: 'talk' | 'quiet' | 'night' | 'dawn'): void {
    const t = this.context.currentTime;
    const levels = {
      talk: [0.05, 0.02],
      quiet: [0.016, 0.1],
      night: [0.07, 0],
      dawn: [0.004, 0.03],
    } as const;
    const [rain, fridge] = levels[kind];
    this.rain.gain.setTargetAtTime(rain, t, 1.4);
    this.fridge.gain.setTargetAtTime(fridge, t, kind === 'quiet' ? 0.5 : 1.2);
  }

  private later(seconds: number, run: () => void): void {
    setTimeout(() => {
      if (this.context.state === 'running') run();
    }, seconds * 1000);
  }

  private dripLoop(): void {
    const next = () => {
      if (this.context.state === 'running') this.play('drip', 'hall', 0.5);
      setTimeout(next, 900 + this.random() * 3800);
    };
    next();
  }

  private clockLoop(): void {
    let tick = false;
    setInterval(() => {
      tick = !tick;
      if (this.context.state === 'running')
        this.burst('hall', tick ? 1900 : 1500, 9, 0.012, 0.05);
    }, 1000);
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
    level.gain.value = gain;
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

  setVolume(volume: number): void {
    this.volume = volume;
    this.master.gain.setTargetAtTime(volume, this.context.currentTime, 0.08);
  }

  async start(): Promise<void> {
    await this.context.resume();
    this.setVolume(this.volume);
  }

  afterwards(seconds: number, id: string, place: string, gain = 1): void {
    this.later(seconds, () => this.play(id, place, gain));
  }

  /** Stop everything while the page is hidden or the game is paused. */
  pause(paused: boolean): void {
    void (paused ? this.context.suspend() : this.context.resume());
  }
}
