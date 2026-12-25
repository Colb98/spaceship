import { Color3 } from '@babylonjs/core/Maths/math.color';

import type { HullPaint } from './HullMaterial';

/**
 * The liveries of the game, as changes to `DEFAULT_PAINT`. Signal colours stay away from the
 * red of the telegraphs: that red means danger and nothing else.
 */
export const PAINTS = {
  /** Light grey over gunmetal with burnt orange, cyan neon. */
  player: {},
  /** Missiles and other small human things: the player's colours, finer plating. */
  small: { detailScale: 0.4 },
  /** Navigation buoys: signal yellow over grey, amber flash. */
  buoy: {
    primary: new Color3(0.62, 0.38, 0.03),
    secondary: new Color3(0.09, 0.095, 0.105),
    accent: new Color3(0.42, 0.44, 0.45),
    signalIntensity: 12,
    detailScale: 0.8,
    wear: 0.62,
    grime: 0.8,
  },
  /** Wreckage: burnt and scratched, with a little charge left. */
  scrap: {
    strip: new Color3(0.2, 0.85, 1),
    wear: 0.85,
    grime: 1,
    detailScale: 0.7,
  },
  /** Iridescent black-violet shell, magenta light. */
  alien: {
    shell: new Color3(0.12, 0.075, 0.175),
    veins: 1,
    strip: new Color3(0.86, 0.1, 1),
    stripIntensity: 7,
    engine: new Color3(0.5, 0.14, 1),
    engineIntensity: 7,
    grime: 0.2,
  },
  /** Alien things of a few metres: mines, pickups. */
  alienSmall: {
    shell: new Color3(0.12, 0.075, 0.175),
    veins: 0.6,
    strip: new Color3(0.86, 0.1, 1),
    stripIntensity: 6,
    detailScale: 0.4,
  },
  /**
   * The phantom: smooth and nearly black. The strips are only embers; the game raises
   * `setStripGlow` to about 4 while it strikes.
   */
  alienPhantom: {
    shell: new Color3(0.045, 0.034, 0.075),
    veins: 0.25,
    strip: new Color3(0.62, 0.16, 1),
    stripIntensity: 1.8,
    engine: new Color3(0.4, 0.14, 1),
    engineIntensity: 2.4,
    detailScale: 3,
    grime: 0.2,
  },
  /** Bombers: a thicker hide with coarser plates, magenta heat. */
  alienHeavy: {
    shell: new Color3(0.095, 0.052, 0.125),
    veins: 0.6,
    strip: new Color3(0.95, 0.1, 0.82),
    stripIntensity: 6.5,
    engine: new Color3(0.56, 0.13, 1),
    engineIntensity: 7,
    detailScale: 2,
    grime: 0.3,
  },
  /** Lancers and everything that grows crystal: cold violet light in a darker shell. */
  alienCrystal: {
    shell: new Color3(0.085, 0.06, 0.18),
    veins: 0.45,
    strip: new Color3(0.52, 0.17, 1),
    stripIntensity: 7,
    engine: new Color3(0.36, 0.2, 1),
    engineIntensity: 7,
    detailScale: 1.5,
    grime: 0.2,
  },
  /** Stormcallers: slate shell, light like lightning, close to white. */
  alienStorm: {
    shell: new Color3(0.07, 0.075, 0.16),
    veins: 0.6,
    strip: new Color3(0.4, 0.42, 1),
    stripIntensity: 8,
    engine: new Color3(0.42, 0.2, 1),
    engineIntensity: 7,
    detailScale: 1.4,
    grime: 0.2,
  },
  /** Living flesh of the Verdant Maw: green light organs, rose gills (engine channel). */
  alienFlesh: {
    shell: new Color3(0.13, 0.14, 0.12),
    veins: 0.8,
    strip: new Color3(0.22, 1, 0.3),
    stripIntensity: 5.5,
    engine: new Color3(1, 0.2, 0.62),
    engineIntensity: 6,
    detailScale: 1.7,
    grime: 0.3,
  },
  /** Blinkers: hewn plates, smooth and black, around the ultraviolet light of a rift. */
  alienRift: {
    shell: new Color3(0.05, 0.045, 0.105),
    veins: 0.15,
    strip: new Color3(0.34, 0.2, 1),
    stripIntensity: 9,
    engine: new Color3(0.4, 0.24, 1),
    engineIntensity: 8,
    detailScale: 2.6,
    grime: 0.2,
  },
  /** The ace: black lacquer, clean, with hot pink light. Its gold is a surface of the model. */
  alienAce: {
    shell: new Color3(0.03, 0.022, 0.045),
    veins: 0,
    strip: new Color3(1, 0.2, 0.72),
    stripIntensity: 8,
    engine: new Color3(0.8, 0.26, 1),
    engineIntensity: 8,
    detailScale: 2.4,
    grime: 0.1,
  },
  /** The same shell on warships: larger plates, thinner light. */
  alienWarship: {
    shell: new Color3(0.05, 0.034, 0.08),
    veins: 0.35,
    strip: new Color3(0.86, 0.1, 1),
    stripIntensity: 6,
    engine: new Color3(0.5, 0.14, 1),
    engineIntensity: 6,
    grime: 0.35,
    detailScale: 4,
  },
  /** The Broodmother: older, nearly black, with a sickly magenta glow. */
  alienMother: {
    shell: new Color3(0.046, 0.03, 0.066),
    veins: 0.4,
    strip: new Color3(1, 0.09, 0.72),
    stripIntensity: 5,
    engine: new Color3(0.62, 0.12, 1),
    engineIntensity: 5,
    grime: 0.4,
    detailScale: 10,
  },
  /** The fleet of Cryo Veil: blue steel under hoarfrost (primary), cold light close to white. */
  alienFrost: {
    primary: new Color3(0.62, 0.71, 0.82),
    secondary: new Color3(0.105, 0.135, 0.18),
    paintMetallic: 0.35,
    shell: new Color3(0.26, 0.33, 0.45),
    veins: 0.5,
    strip: new Color3(0.5, 0.62, 1),
    stripIntensity: 6.5,
    engine: new Color3(0.36, 0.42, 1),
    engineIntensity: 7,
    lamp: new Color3(0.82, 0.9, 1),
    lampIntensity: 8,
    detailScale: 4,
    wear: 0.4,
    grime: 0.15,
  },
  /** The same on ships of the size of a fighter. The engine colour is that of the searchlight. */
  alienFrostSmall: {
    primary: new Color3(0.62, 0.71, 0.82),
    secondary: new Color3(0.105, 0.135, 0.18),
    paintMetallic: 0.35,
    shell: new Color3(0.26, 0.33, 0.45),
    veins: 0.4,
    strip: new Color3(0.5, 0.62, 1),
    stripIntensity: 6,
    engine: new Color3(0.72, 0.84, 1),
    engineIntensity: 9,
    detailScale: 2.6,
    wear: 0.4,
    grime: 0.15,
  },
  /**
   * The war machines of Ember Forge: cast iron, burnt brown and black, over molten orange. Small
   * lights (lamps) are magenta. Liquid metal and furnaces use the engine colour, which burns out
   * to white.
   */
  alienForge: {
    primary: new Color3(0.2, 0.135, 0.1),
    secondary: new Color3(0.1, 0.09, 0.092),
    accent: new Color3(0.3, 0.12, 0.02),
    marking: new Color3(0.4, 0.17, 0.04),
    paintMetallic: 0.75,
    shell: new Color3(0.07, 0.048, 0.044),
    veins: 0.9,
    strip: new Color3(1, 0.36, 0.06),
    stripIntensity: 7.5,
    engine: new Color3(1, 0.42, 0.09),
    engineIntensity: 7,
    lamp: new Color3(1, 0.2, 0.62),
    lampIntensity: 6,
    signal: new Color3(1, 0.3, 0.7),
    signalIntensity: 8,
    detailScale: 5,
    wear: 0.4,
    grime: 0.7,
  },
  /** What they throw: the same iron, with finer plates. */
  alienForgeSmall: {
    primary: new Color3(0.085, 0.062, 0.05),
    secondary: new Color3(0.036, 0.034, 0.036),
    paintMetallic: 0.75,
    shell: new Color3(0.07, 0.048, 0.044),
    veins: 1,
    strip: new Color3(1, 0.36, 0.06),
    stripIntensity: 7,
    engine: new Color3(1, 0.42, 0.09),
    engineIntensity: 8,
    detailScale: 2.2,
    wear: 0.45,
    grime: 0.6,
  },
  /**
   * Ice that flies about: snow on the broken edges (primary), and the light that is painted into
   * thin places, which goes by the colour of the strips. No panels: the texture is that large.
   */
  ice: {
    primary: new Color3(0.62, 0.72, 0.84),
    paintMetallic: 0,
    shell: new Color3(0.32, 0.6, 0.8),
    veins: 0.5,
    strip: new Color3(0.36, 0.72, 0.95),
    stripIntensity: 7.5,
    detailScale: 5.5,
    wear: 0,
    grime: 0,
  },
  /** The ice that holds a ship: clear and deep blue, not like what drifts about. Radius 1. */
  iceClear: {
    shell: new Color3(0.26, 0.5, 0.74),
    veins: 0.6,
    strip: new Color3(0.26, 0.66, 1),
    stripIntensity: 7,
    detailScale: 0.24,
  },
  /** Escape pods: white with orange bands, made to be found. */
  rescue: {
    primary: new Color3(0.72, 0.72, 0.69),
    secondary: new Color3(0.08, 0.085, 0.095),
    accent: new Color3(0.78, 0.25, 0.02),
    strip: new Color3(0.2, 0.85, 1),
    stripIntensity: 5,
    lamp: new Color3(1, 0.8, 0.5),
    lampIntensity: 6,
    signal: new Color3(1, 0.62, 0.12),
    signalIntensity: 22,
    detailScale: 0.8,
    wear: 0.55,
    grime: 0.7,
  },
  /** Sensor buoys and relays: white and blue-grey, cyan light. */
  sensor: {
    primary: new Color3(0.52, 0.55, 0.57),
    secondary: new Color3(0.055, 0.07, 0.09),
    accent: new Color3(0.02, 0.3, 0.42),
    strip: new Color3(0.12, 0.78, 1),
    stripIntensity: 7,
    signal: new Color3(0.3, 0.9, 1),
    signalIntensity: 12,
    detailScale: 0.9,
    wear: 0.5,
    grime: 0.6,
  },
  /** Freighters: cream and slate, repainted often, with green neon that no enemy has. */
  freighter: {
    primary: new Color3(0.44, 0.41, 0.34),
    secondary: new Color3(0.062, 0.078, 0.092),
    accent: new Color3(0.035, 0.22, 0.23),
    strip: new Color3(0.1, 1, 0.6),
    stripIntensity: 4.5,
    lamp: new Color3(1, 0.8, 0.52),
    lampIntensity: 4.5,
    engine: new Color3(0.3, 0.66, 1),
    detailScale: 1.8,
    wear: 0.72,
    grime: 0.95,
  },
  /** The same ship after days in the ice: rime on everything, the neon nearly out. */
  freighterFrost: {
    primary: new Color3(0.56, 0.64, 0.72),
    secondary: new Color3(0.2, 0.25, 0.32),
    accent: new Color3(0.2, 0.36, 0.44),
    strip: new Color3(0.1, 1, 0.6),
    stripIntensity: 1.6,
    lamp: new Color3(1, 0.72, 0.4),
    lampIntensity: 2.6,
    engine: new Color3(0.3, 0.66, 1),
    detailScale: 1.8,
    wear: 0.3,
    grime: 0.35,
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
