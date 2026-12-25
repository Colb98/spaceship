import { Color3 } from '@babylonjs/core/Maths/math.color';

import type { HullPaint } from './HullMaterial';

/**
 * The liveries of the game, as changes to `DEFAULT_PAINT`. Signal colours stay away from the
 * red of the telegraphs: that red means danger and nothing else.
 */
export const PAINTS = {
  /** Light grey over gunmetal with burnt orange, cyan neon. */
  player: {},
  /** Iridescent black-violet shell, magenta light. */
  alien: {
    shell: new Color3(0.055, 0.035, 0.085),
    veins: 1,
    strip: new Color3(0.86, 0.1, 1),
    stripIntensity: 7,
    engine: new Color3(0.5, 0.14, 1),
    engineIntensity: 7,
    grime: 0.2,
  },
  /** Repair yard: warm white and graphite, amber neon. */
  repair: {
    primary: new Color3(0.42, 0.41, 0.38),
    secondary: new Color3(0.07, 0.072, 0.078),
    accent: new Color3(0.72, 0.36, 0.03),
    strip: new Color3(1, 0.33, 0.025),
    stripIntensity: 4.5,
    lamp: new Color3(1, 0.76, 0.48),
    lampIntensity: 3.5,
    engine: new Color3(1, 0.45, 0.12),
    engineIntensity: 4,
    detailScale: 3,
    wear: 0.42,
    grime: 0.75,
  },
  /** Fuel station: cool grey tanks, cyan-blue neon. */
  fuel: {
    primary: new Color3(0.4, 0.43, 0.46),
    secondary: new Color3(0.05, 0.064, 0.085),
    accent: new Color3(0.03, 0.22, 0.42),
    strip: new Color3(0.05, 0.5, 1),
    stripIntensity: 5,
    lamp: new Color3(0.8, 0.9, 1),
    lampIntensity: 3.5,
    engineIntensity: 4,
    detailScale: 3,
    wear: 0.42,
    grime: 0.7,
  },
} satisfies Record<string, Partial<HullPaint>>;

export type PaintName = keyof typeof PAINTS;
