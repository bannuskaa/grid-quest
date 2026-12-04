export interface Steppable {
  done: boolean;
}

export interface RunnerHooks<T> {
  /** Called once per animation frame with the latest step (and after Step). */
  onFrame: (step: T) => void;
  /** Called once when the generator finishes. */
  onDone: (step: T) => void;
  /** Called when play/pause state changes. */
  onState?: (playing: boolean) => void;
}

/**
 * Drives any algorithm generator: Play pulls k "ticks" per animation frame
 * (k = speed), Step pulls exactly one next(), Reset drops the generator.
 * A tick is one yield, or for Q-learning one whole episode (see `isTick`).
 */
export class Runner<T extends Steppable> {
  speed = 10;
  /** Wall-clock milliseconds spent inside the generator (not animation time). */
  ms = 0;
  last?: T;
  private gen?: Generator<T>;
  private isTick: (s: T) => boolean = () => true;
  private raf = 0;
  private playing = false;
  private finished = false;

  constructor(private hooks: RunnerHooks<T>) {}

  get isPlaying(): boolean {
    return this.playing;
  }

  get isLoaded(): boolean {
    return !!this.gen && !this.finished;
  }

  get isFinished(): boolean {
    return this.finished;
  }

  load(gen: Generator<T>, isTick: (s: T) => boolean = () => true): void {
    this.reset();
    this.gen = gen;
    this.isTick = isTick;
  }

  play(): void {
    if (!this.gen || this.finished || this.playing) return;
    this.playing = true;
    this.hooks.onState?.(true);
    this.raf = requestAnimationFrame(this.loop);
  }

  pause(): void {
    if (!this.playing) return;
    this.playing = false;
    cancelAnimationFrame(this.raf);
    this.hooks.onState?.(false);
  }

  /** Advance exactly one yield of the generator. */
  step(): void {
    this.pause();
    if (this.pull()) this.hooks.onFrame(this.last!);
  }

  /** Run to the end immediately. */
  finish(): void {
    this.pause();
    while (this.pull());
    if (this.last) this.hooks.onFrame(this.last);
  }

  reset(): void {
    this.pause();
    this.gen = undefined;
    this.last = undefined;
    this.finished = false;
    this.ms = 0;
  }

  /** Pull one yield. Returns false when there is nothing more to pull. */
  private pull(): boolean {
    if (!this.gen || this.finished) return false;
    const t0 = performance.now();
    const r = this.gen.next();
    this.ms += performance.now() - t0;
    if (r.done) {
      this.finish_();
      return false;
    }
    this.last = r.value;
    if (r.value.done) this.finish_();
    return true;
  }

  private finish_(): void {
    if (this.finished) return;
    this.finished = true;
    this.playing = false;
    cancelAnimationFrame(this.raf);
    this.hooks.onState?.(false);
    if (this.last) this.hooks.onDone(this.last);
  }

  private loop = (): void => {
    if (!this.playing) return;
    for (let k = 0; k < this.speed && !this.finished; k++) {
      // One tick = pull until isTick says this yield closes a unit (or the run ends).
      while (this.pull() && !this.isTick(this.last!));
    }
    if (this.last) this.hooks.onFrame(this.last);
    if (this.playing) this.raf = requestAnimationFrame(this.loop);
  };
}
