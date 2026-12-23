/** Pictures, voices and films, fetched shortly before they are needed. */
export type Picture = HTMLImageElement | ImageBitmap | HTMLCanvasElement;

export class Library {
  private readonly base: string;
  private readonly light: boolean;
  private readonly ready = new Map<string, Picture>();
  private readonly asked = new Map<string, Promise<Picture>>();
  /** Increases when the same name may point at a new picture. */
  constructor(base: string, light: boolean) {
    this.base = base;
    this.light = light;
  }

  get(name: string): Picture | undefined {
    return this.ready.get(name);
  }

  put(name: string, picture: Picture): void {
    this.ready.set(name, picture);
  }

  load(name: string): Promise<Picture> {
    const known = this.asked.get(name);
    if (known) return known;
    const work = this.fetch(name, 2);
    this.asked.set(name, work);
    // A failed download can be asked for again.
    work.catch(() => this.asked.delete(name));
    return work;
  }

  private async fetch(name: string, tries: number): Promise<Picture> {
    const image = new Image();
    image.src = this.base + name + (tries < 2 ? `?${tries}` : '');
    try {
      await image.decode();
    } catch (error) {
      if (tries === 0) throw error;
      await new Promise((done) => setTimeout(done, 700));
      return this.fetch(name, tries - 1);
    }
    let picture: Picture = image;
    // Light mode: half the pixels in each direction, a quarter of the memory.
    if (this.light && image.naturalWidth > 1400 && !name.includes('acteurs'))
      picture = await createImageBitmap(image, {
        resizeWidth: Math.round(image.naturalWidth / 2),
        resizeHeight: Math.round(image.naturalHeight / 2),
        resizeQuality: 'high',
      });
    this.ready.set(name, picture);
    return picture;
  }

  // ---- Voices and films ----

  private readonly files = new Map<string, Promise<Blob>>();
  private readonly waiting: (() => void)[] = [];
  private busy = 0;

  /** A whole file kept in memory. Few at a time: pictures come first. */
  file(name: string): Promise<Blob> {
    const known = this.files.get(name);
    if (known) return known;
    const work = this.download(name);
    this.files.set(name, work);
    work.catch(() => this.files.delete(name));
    return work;
  }

  private async download(name: string): Promise<Blob> {
    if (this.busy >= 4) await new Promise<void>((go) => this.waiting.push(go));
    this.busy++;
    try {
      for (let tries = 0; ; tries++)
        try {
          const response = await fetch(this.base + name);
          if (!response.ok) throw new Error(`${name}: ${response.status}`);
          return await response.blob();
        } catch (error) {
          if (tries === 3) throw error;
          await new Promise((done) => setTimeout(done, 600 * 2 ** tries));
        }
    } finally {
      this.busy--;
      this.waiting.shift()?.();
    }
  }

  forget(name: string): void {
    this.ready.delete(name);
    this.asked.delete(name);
  }
}
