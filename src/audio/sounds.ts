import { glide, Signal } from './dsp';

/** Ringing metal: a few partials that do not form a chord, each fading at its own pace. */
function clang(seconds: number, base: number, ratios: readonly number[], decay: number): Signal {
  const out = Signal.silence(seconds);
  ratios.forEach((ratio, i) => {
    const tone = Signal.tone(seconds, base * ratio, 'sine', i * 0.37);
    out.add(tone.envelope(0.001, decay / (1 + i * 0.55)), 1 / (1 + i * 0.6));
  });
  return out;
}

/** Layers of an explosion: crack, body of fire, sub-bass punch, crackling debris, rumble. */
function explosion(seconds: number, size: number, seed: string): Signal {
  const low = 1 / size;
  const out = Signal.silence(seconds);
  out.add(Signal.noise(0.05, `${seed}a`).highpass(1200).envelope(0.0005, 0.012), 0.9);
  out.add(
    Signal.noise(seconds, `${seed}b`)
      .lowpass(glide(5200 * low + 900, 90, seconds * 0.45), 0.8)
      .envelope(0.004, seconds * 0.2, 0.03 * size),
    1.5,
  );
  out.add(
    Signal.tone(seconds, glide(95 * low + 38, 26, 0.35 * size)).envelope(0.003, 0.26 * size, 0.05),
    1.5,
  );
  out.add(
    Signal.crackle(seconds, (t) => 420 * Math.exp(-t / (seconds * 0.3)), `${seed}c`)
      .bandpass(1900, 0.9)
      .gain((t) => Math.min(1, t * 9)),
    2.4,
  );
  out.add(
    Signal.noise(seconds, `${seed}d`)
      .lowpass(130)
      .lowpass(130)
      .gain((t) => Math.min(1, t * 5) * Math.exp(-t / (seconds * 0.32))),
    2.6,
  );
  return out.saturate(2.4).finish(0.95);
}

function whoosh(seconds: number, from: number, to: number, q: number, seed: string): Signal {
  return Signal.noise(seconds, seed)
    .bandpass((t) => from + (to - from) * Math.sin((Math.PI * t) / seconds), q)
    .gain((t) => Math.sin((Math.PI * t) / seconds) ** 1.5);
}

/** All one-shot sounds by name. Each takes a variation number, so repeats never sound the same. */
export const SOUNDS = {
  pulseCannon: (v: number) =>
    Signal.tone(0.24, glide(1900 + v * 90, 190, 0.1), 'saw')
      .lowpass(glide(7000, 700, 0.14), 1.4)
      .envelope(0.001, 0.045)
      .add(
        Signal.noise(0.05, `pulse${String(v)}`)
          .highpass(2500)
          .envelope(0.0005, 0.01),
        0.5,
      )
      .add(Signal.tone(0.24, glide(170, 55, 0.09)).envelope(0.001, 0.06), 1.1)
      .saturate(1.8)
      .finish(0.8),
  gatlingRail: (v: number) =>
    Signal.noise(0.13, `rail${String(v)}`)
      .bandpass(1500 + v * 120, 0.8)
      .envelope(0.0005, 0.018)
      .add(Signal.tone(0.13, glide(240, 70, 0.05)).envelope(0.0005, 0.03), 1)
      .saturate(2.5)
      .finish(0.75),
  plasmaScatter: (v: number) =>
    Signal.tone(0.45, glide(820 + v * 40, 95, 0.2), 'square')
      .lowpass(glide(3800, 300, 0.25), 2)
      .envelope(0.002, 0.1)
      .add(
        Signal.noise(0.45, `scatter${String(v)}`)
          .lowpass(glide(6000, 400, 0.2))
          .envelope(0.001, 0.07),
        0.9,
      )
      .add(Signal.tone(0.45, glide(130, 40, 0.18)).envelope(0.001, 0.13), 1.4)
      .saturate(2)
      .finish(0.9),
  riftLance: (v: number) =>
    Signal.tone(0.9, glide(3200, 60, 0.32), 'saw')
      .lowpass(glide(9000, 260, 0.5), 2.2)
      .envelope(0.001, 0.2)
      .add(Signal.tone(0.9, glide(90, 28, 0.5)).envelope(0.002, 0.3), 1.6)
      .add(
        Signal.noise(0.9, `rift${String(v)}`)
          .highpass(3000)
          .envelope(0.0005, 0.05),
        0.6,
      )
      .saturate(2.2)
      .finish(0.95),
  alienBolt: (v: number) =>
    Signal.tone(0.3, (t) => (640 + v * 35) * Math.exp(-t * 7) + 130 + 90 * Math.sin(t * 420))
      .envelope(0.002, 0.07)
      .add(Signal.tone(0.3, glide(320, 110, 0.15), 'triangle').envelope(0.001, 0.08), 0.6)
      .saturate(2.4)
      .finish(0.6),
  missileLaunch: (v: number) =>
    whoosh(0.9, 260, 2100, 1.1, `missile${String(v)}`)
      .add(Signal.tone(0.9, glide(120, 60, 0.3)).envelope(0.004, 0.16), 0.8)
      .saturate(1.8)
      .finish(0.8),
  explosionSmall: (v: number) => explosion(1.1, 0.8, `xs${String(v)}`),
  explosionMedium: (v: number) => explosion(2.2, 1.4, `xm${String(v)}`),
  explosionLarge: (v: number) => explosion(4.4, 2.3, `xl${String(v)}`),
  explosionBoss: (v: number) => explosion(7.5, 3.2, `xb${String(v)}`),
  hitMetal: (v: number) =>
    clang(0.35, 640 + v * 70, [1, 1.47, 2.09, 2.56, 3.9], 0.07)
      .add(
        Signal.noise(0.35, `metal${String(v)}`)
          .bandpass(2600, 0.7)
          .envelope(0.0005, 0.018),
        1.6,
      )
      .saturate(1.6)
      .finish(0.7),
  hitDeflected: (v: number) =>
    clang(0.55, 1500 + v * 160, [1, 1.33, 2.41, 3.17], 0.16)
      .add(Signal.tone(0.55, glide(4200, 1500, 0.3)).envelope(0.001, 0.1), 0.4)
      .finish(0.55),
  hitShield: (v: number) =>
    Signal.tone(0.4, (t) => 900 + v * 60 + 380 * Math.sin(t * 240) * Math.exp(-t * 9))
      .envelope(0.001, 0.09)
      .add(
        Signal.noise(0.4, `shield${String(v)}`)
          .highpass(4200)
          .envelope(0.001, 0.05),
        0.6,
      )
      .finish(0.6),
  hitRock: (v: number) =>
    Signal.noise(0.45, `rock${String(v)}`)
      .lowpass(glide(2400, 260, 0.15))
      .envelope(0.001, 0.07)
      .add(
        Signal.crackle(0.45, (t) => 900 * Math.exp(-t * 8), `gravel${String(v)}`).bandpass(1100),
        3,
      )
      .finish(0.65),
  hitCrystal: (v: number) =>
    clang(0.7, 2100 + v * 230, [1, 1.52, 2.27, 2.93, 4.1], 0.16).finish(0.55),
  playerHit: (v: number) =>
    Signal.noise(0.7, `ouch${String(v)}`)
      .lowpass(glide(3600, 160, 0.2), 1.2)
      .envelope(0.001, 0.09)
      .add(clang(0.7, 210 + v * 24, [1, 1.38, 2.2, 3.4], 0.2), 0.8)
      .add(Signal.tone(0.7, glide(120, 38, 0.15)).envelope(0.001, 0.12), 1.5)
      .saturate(2.3)
      .finish(0.95),
  partBroken: () =>
    explosion(1.6, 1, 'part')
      .add(clang(1.6, 160, [1, 1.41, 1.93, 2.7, 3.6], 0.5), 0.8)
      .finish(0.95),
  crash: (v: number) =>
    Signal.noise(1.1, `crash${String(v)}`)
      .lowpass(glide(5200, 180, 0.4))
      .envelope(0.001, 0.14)
      .add(clang(1.1, 130 + v * 13, [1, 1.31, 1.87, 2.44, 3.3], 0.35), 0.9)
      .add(
        Signal.crackle(1.1, (t) => 700 * Math.exp(-t * 4), `shards${String(v)}`).bandpass(2300),
        2.5,
      )
      .saturate(2)
      .finish(0.95),
  scrape: (v: number) =>
    Signal.noise(0.28, `scrape${String(v)}`)
      .bandpass((t) => 1700 + v * 200 + 500 * Math.sin(t * 90), 2.5)
      .gain((t) => Math.sin((Math.PI * t) / 0.28))
      .finish(0.5),
  /** Rising double tone of the red telegraph: the one sound that always means danger. */
  warning: () => {
    const out = Signal.silence(0.62);
    for (const at of [0, 0.16, 0.32]) {
      const beep = Signal.tone(0.13, 740, 'square').lowpass(2600).envelope(0.004, 0.09);
      out
        .add(beep, 0.8, at)
        .add(Signal.tone(0.13, 1108, 'triangle').envelope(0.004, 0.09), 0.7, at);
    }
    return out.finish(0.75);
  },
  warningLocked: () =>
    Signal.tone(0.34, glide(1050, 1500, 0.3), 'square')
      .lowpass(3400)
      .gain((t) => (Math.sin(t * 2 * Math.PI * 26) > 0 ? 1 : 0.15) * Math.min(1, (0.34 - t) * 20))
      .finish(0.7),
  lockTick: () => Signal.tone(0.05, 1320, 'triangle').envelope(0.002, 0.02).finish(0.4),
  locked: () =>
    Signal.tone(0.26, 1760, 'triangle')
      .gain((t) => (t % 0.13 < 0.08 ? 1 : 0))
      .lowpass(5000)
      .finish(0.5),
  boost: () =>
    Signal.noise(1.3, 'boost')
      .lowpass((t) => 300 + 4200 * Math.exp(-((t - 0.12) ** 2) / 0.02) + 700 * Math.exp(-t * 2))
      .gain((t) => Math.min(1, t * 25) * Math.exp(-t / 0.4))
      .add(Signal.tone(1.3, glide(48, 92, 0.3)).envelope(0.02, 0.4), 1.5)
      .saturate(2)
      .finish(0.95),
  dodge: (v: number) => whoosh(0.42, 350, 2700 + v * 150, 1.4, `dodge${String(v)}`).finish(0.75),
  shieldDown: () =>
    Signal.tone(0.9, glide(1400, 70, 0.6), 'saw')
      .lowpass(glide(5000, 200, 0.7), 2.5)
      .envelope(0.002, 0.25)
      .add(Signal.crackle(0.9, (t) => 500 * Math.exp(-t * 5), 'fizz').highpass(2000), 2)
      .finish(0.8),
  shieldUp: () =>
    Signal.tone(0.8, glide(180, 720, 0.5), 'triangle')
      .gain((t) => Math.min(1, t * 8) * Math.exp(-Math.max(0, t - 0.45) / 0.1))
      .add(Signal.tone(0.8, glide(270, 1080, 0.5)).envelope(0.2, 0.2), 0.5)
      .finish(0.55),
  overheat: () =>
    Signal.noise(0.9, 'steam')
      .highpass(2600)
      .envelope(0.01, 0.25)
      .add(
        Signal.tone(0.9, glide(620, 300, 0.4), 'square')
          .lowpass(1500)
          .envelope(0.002, 0.15),
        0.5,
      )
      .finish(0.55),
  pickup: (v: number) => {
    const root = [880, 988, 1175][v % 3] ?? 880;
    return Signal.silence(0.35)
      .add(Signal.tone(0.2, root).envelope(0.002, 0.05), 0.8)
      .add(Signal.tone(0.28, root * 1.5).envelope(0.002, 0.08), 0.8, 0.06)
      .finish(0.4);
  },
  core: () => {
    const out = Signal.silence(1.6);
    [523, 659, 784, 1047, 1319].forEach((f, i) => {
      out.add(Signal.tone(1.2, f, 'triangle').envelope(0.004, 0.35), 0.6, i * 0.085);
    });
    return out.finish(0.6);
  },
  repairStep: (v: number) =>
    Signal.crackle(0.6, (t) => 1600 * Math.exp(-t * 4), `weld${String(v)}`)
      .highpass(1800)
      .add(Signal.tone(0.6, 520 + v * 130).envelope(0.01, 0.18), 0.35, 0.05)
      .finish(0.55),
  refuel: () =>
    Signal.tone(1.8, glide(70, 210, 1.7), 'saw')
      .lowpass(600)
      .gain((t) => Math.min(1, t * 4) * Math.min(1, (1.8 - t) * 5))
      .add(Signal.noise(1.8, 'flow').bandpass(900, 0.8).gain(0.4))
      .finish(0.5),
  docked: () =>
    clang(1.2, 92, [1, 1.6, 2.3, 3.1], 0.3)
      .add(
        Signal.noise(1.2, 'air')
          .highpass(1500)
          .gain((t) => Math.exp(-((t - 0.45) ** 2) / 0.02)),
        0.5,
      )
      .finish(0.8),
  emp: () =>
    Signal.tone(1.7, glide(2400, 32, 1), 'saw')
      .lowpass(glide(7000, 150, 1.1), 2)
      .envelope(0.002, 0.5)
      .add(Signal.crackle(1.7, (t) => 900 * Math.exp(-t * 2.5), 'arcs').highpass(1400), 2.5)
      .add(Signal.tone(1.7, glide(75, 26, 0.7)).envelope(0.004, 0.5), 1.6)
      .saturate(1.8)
      .finish(0.95),
  ability: () =>
    Signal.tone(0.7, glide(240, 960, 0.22), 'saw')
      .lowpass(glide(900, 5000, 0.25), 1.6)
      .envelope(0.01, 0.16, 0.1)
      .add(Signal.tone(0.7, glide(120, 60, 0.4)).envelope(0.004, 0.2), 1)
      .finish(0.7),
  beam: () =>
    Signal.tone(1.1, 74, 'saw')
      .add(Signal.tone(1.1, 111.5, 'saw'), 0.8)
      .add(Signal.noise(1.1, 'beam').bandpass(1800, 0.6), 0.9)
      .lowpass(glide(7500, 500, 0.8), 1.3)
      .envelope(0.003, 0.28, 0.16)
      .saturate(2.6)
      .finish(0.95),
  warp: () =>
    Signal.noise(3, 'warp')
      .bandpass(glide(160, 5200, 2.1), 1.8)
      .gain((t) => (t < 2.1 ? (t / 2.1) ** 2 : Math.exp(-(t - 2.1) / 0.12)))
      .add(
        Signal.tone(3, glide(50, 420, 2.1), 'saw')
          .lowpass(1200)
          .gain((t) => (t < 2.1 ? t / 3 : 0)),
        0.8,
      )
      .add(explosion(0.9, 1.6, 'jump'), 1.1, 2.08)
      .finish(0.95),
  alarm: () =>
    Signal.tone(0.5, (t) => (t < 0.25 ? 466 : 370), 'triangle')
      .gain((t) => Math.min(1, t * 40) * Math.min(1, (0.5 - t) * 30))
      .finish(0.35),
  radio: () => Signal.noise(0.16, 'radio').bandpass(1900, 1.4).envelope(0.004, 0.05).finish(0.25),
  uiHover: () => Signal.tone(0.05, 1480, 'sine').envelope(0.002, 0.014).finish(0.2),
  uiClick: () =>
    Signal.tone(0.09, glide(980, 620, 0.05), 'triangle')
      .envelope(0.001, 0.025)
      .finish(0.4),
  uiConfirm: () =>
    Signal.silence(0.4)
      .add(Signal.tone(0.3, 660, 'triangle').envelope(0.003, 0.08), 0.8)
      .add(Signal.tone(0.3, 990, 'triangle').envelope(0.003, 0.09), 0.8, 0.08)
      .finish(0.45),
  uiDeny: () =>
    Signal.tone(0.24, glide(240, 170, 0.2), 'square')
      .lowpass(900)
      .envelope(0.003, 0.09)
      .finish(0.4),
} as const satisfies Record<string, (variation: number) => Signal>;

export type SoundName = keyof typeof SOUNDS;

/** Sounds that repeat while something lasts. */
export const LOOPS = {
  engine: () =>
    Signal.noise(4.4, 'engine')
      .lowpass(190)
      .gain(3)
      .add(Signal.tone(4.4, 55, 'saw').lowpass(240), 0.5)
      .add(Signal.tone(4.4, 82.5, 'saw').lowpass(300), 0.25)
      .loop(0.4)
      .gain(0.4),
  boostLoop: () =>
    Signal.noise(4.4, 'afterburner')
      .bandpass(620, 0.5)
      .add(Signal.noise(4.4, 'afterburner low').lowpass(110), 4)
      .saturate(1.6)
      .loop(0.4)
      .gain(0.45),
  /** Fire of the star rushing past: a deep roar with a hiss on top. */
  storm: () =>
    Signal.noise(5.4, 'storm')
      .lowpass((t) => 420 + 180 * Math.sin((t / 5.4) * 4 * Math.PI))
      .gain(1.6)
      .add(Signal.noise(5.4, 'storm deep').lowpass(90), 4)
      .add(Signal.noise(5.4, 'storm hiss').highpass(3800), 0.16)
      .saturate(1.5)
      .loop(0.5)
      .gain(0.5),
  ambience: () =>
    Signal.noise(8.8, 'space')
      .bandpass((t) => 210 + 120 * Math.sin((t / 8.8) * 2 * Math.PI), 3)
      .add(Signal.tone(8.8, 36.7), 0.35)
      .loop(0.8)
      .gain(0.4),
} as const satisfies Record<string, () => Signal>;

export type LoopName = keyof typeof LOOPS;
