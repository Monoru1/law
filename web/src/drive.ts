/** The car on the road. Metres and seconds. */
export class Road {
  distance = 0;
  speed = 0;
  /** Distance to the man ahead. Negative: nobody there. */
  man = -1;
  /** Distance to the man behind. 0: nobody in the mirror. */
  behind = 0;
  brake = 0;
  /** Seconds since the wipers started a sweep. */
  wipe = 0;
  private goal = 0;
  private order_ = '';
  private wiped = false;

  order(name: string): void {
    this.order_ = name;
    if (name === 'start') {
      this.speed = 17;
      this.man = -1;
      this.behind = 0;
    } else if (name === 'man') this.man = 95;
  }

  /** True once per sweep, for the sound. */
  takeWipe(): boolean {
    const { wiped } = this;
    this.wiped = false;
    return wiped;
  }

  update(dt: number, rain: number): void {
    const { man } = this;
    // While the player thinks, the last metres stretch without ever ending.
    if (this.order_ === 'man') this.goal = Math.min(17, (man - 15) * 0.42);
    else if (this.order_ === 'slow') this.goal = Math.min(4, (man - 10) * 0.5);
    else if (this.order_ === 'stop') this.goal = 0;
    else this.goal = this.order_ === 'go' ? 16 : 17;
    const before = this.speed;
    const rate =
      this.order_ === 'stop' ? 2.4 : this.goal < this.speed ? 1.5 : 0.8;
    this.speed += (this.goal - this.speed) * (1 - Math.exp(-rate * dt));
    if (Math.abs(this.speed) < 0.02) this.speed = 0;
    const braking = before - this.speed > dt * 1.2 || this.order_ === 'stop';
    this.brake += ((braking ? 1 : 0) - this.brake) * Math.min(1, dt * 6);
    const step = this.speed * dt;
    this.distance += step;
    if (this.man > 0) {
      this.man -= step;
      if (this.man <= 0.9) {
        this.man = -1;
        this.behind = 1;
      }
    } else if (this.behind > 0) this.behind += step;
    this.wipe += dt / 0.95;
    if (this.wipe >= 1.35 / Math.max(rain, 0.4)) {
      this.wipe = 0;
      this.wiped = true;
    }
  }
}
