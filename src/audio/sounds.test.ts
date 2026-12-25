import { describe, expect, it } from 'vitest';

import { SAMPLE_RATE } from './dsp';
import { LOOPS, SOUNDS } from './sounds';

const peakOf = (samples: Float32Array): number =>
  samples.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);

describe('synthesised sounds', () => {
  it.each(Object.entries(SOUNDS))('%s is audible, clean and ends in silence', (_name, make) => {
    const { samples } = make(1);
    const peak = peakOf(samples);
    expect(samples.every(Number.isFinite)).toBe(true);
    expect(peak).toBeGreaterThan(0.15);
    expect(peak).toBeLessThanOrEqual(1);
    expect(Math.abs(samples[samples.length - 1] ?? 1)).toBeLessThan(0.001);
    // No constant offset: it would click at the start and the end.
    const mean = samples.reduce((sum, sample) => sum + sample, 0) / samples.length;
    expect(Math.abs(mean)).toBeLessThan(0.03);
  });

  it.each(Object.entries(LOOPS))('%s repeats without a click', (_name, make) => {
    const { samples } = make();
    const first = samples[0] ?? 0;
    const last = samples[samples.length - 1] ?? 0;
    let steepest = 0;
    for (let i = 1; i < samples.length; i++) {
      steepest = Math.max(steepest, Math.abs((samples[i] ?? 0) - (samples[i - 1] ?? 0)));
    }
    expect(Math.abs(first - last)).toBeLessThanOrEqual(steepest * 1.5);
    expect(samples.length / SAMPLE_RATE).toBeGreaterThan(3);
  });
});
