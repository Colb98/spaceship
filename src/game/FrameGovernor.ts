/** Slower than this for a while and the picture is drawn with fewer pixels. */
const SLOW_SECONDS = 1 / 50;
const FAST_SECONDS = 1 / 58;
const STEP = 0.1;
const LOWEST = 0.6;
const PATIENCE_DOWN = 1.5;
const PATIENCE_UP = 12;

/** Keeps the frame rate by lowering the resolution, and raises it again when there is room. */
export class FrameGovernor {
  private scale = 1;
  private average = 1 / 60;
  private slowFor = 0;
  private fastFor = 0;
  /** Each time it had to go back down, the next try upwards waits longer. */
  private patience = PATIENCE_UP;

  constructor(private readonly apply: (scale: number) => void) {}

  update(frameSeconds: number): void {
    // A single long frame is loading or another program, not a slow graphics card.
    if (frameSeconds > 0.09) return;
    this.average += (frameSeconds - this.average) * 0.05;
    this.slowFor = this.average > SLOW_SECONDS ? this.slowFor + frameSeconds : 0;
    this.fastFor = this.average < FAST_SECONDS ? this.fastFor + frameSeconds : 0;
    if (this.slowFor > PATIENCE_DOWN && this.scale > LOWEST) {
      if (this.patience < 200) this.patience *= 1.6;
      this.set(this.scale - STEP);
    } else if (this.fastFor > this.patience && this.scale < 1) {
      this.set(this.scale + STEP);
    }
  }

  private set(scale: number): void {
    this.scale = Math.min(1, Math.max(LOWEST, scale));
    this.slowFor = 0;
    this.fastFor = 0;
    this.average = 1 / 60;
    this.apply(this.scale);
  }
}
