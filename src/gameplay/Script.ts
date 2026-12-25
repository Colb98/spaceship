/**
 * What a script waits for: a number of seconds, a condition, or another script that runs to
 * its end first.
 */
export type Wait = number | (() => boolean) | Script;

/** A sequence over simulation time, written as a generator: `yield 2; yield () => isDone;`. */
export type Script = Generator<Wait, void>;

/** Runs scripts step by step. Boss attacks and missions read like a list of what happens. */
export class ScriptRunner {
  private stack: Script[] = [];
  private wait: number | (() => boolean) = 0;

  get isRunning(): boolean {
    return this.stack.length > 0;
  }

  /** Replaces the running script. */
  start(script: Script): void {
    this.stop();
    this.stack = [script];
  }

  /** Ends the script at once. `finally` blocks in it still run. */
  stop(): void {
    const { stack } = this;
    this.stack = [];
    this.wait = 0;
    while (stack.length > 0) stack.pop()?.return();
  }

  step(dt: number): void {
    if (typeof this.wait === 'number') {
      this.wait -= dt;
      if (this.wait > 1e-9) return;
    } else if (!this.wait()) {
      return;
    }
    this.wait = 0;
    // A script may start several things in the same step, but it cannot loop without waiting.
    for (let guard = 0; guard < 1000; guard++) {
      const script = this.stack[this.stack.length - 1];
      if (!script) return;
      const { done, value } = script.next();
      // The script may have replaced or stopped itself through the runner.
      if (this.stack[this.stack.length - 1] !== script) return;
      if (done) {
        this.stack.pop();
      } else if (typeof value === 'object') {
        this.stack.push(value);
      } else {
        this.wait = value;
        if (typeof value === 'function' ? !value() : value > 0) return;
      }
    }
    throw new Error('Script runs in a circle without waiting');
  }
}
