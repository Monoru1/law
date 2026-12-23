/** Pictures of the game, fetched when a place is about to be needed. */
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

  forget(name: string): void {
    this.ready.delete(name);
    this.asked.delete(name);
  }
}
