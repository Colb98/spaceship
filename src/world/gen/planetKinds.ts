import type {
  AtmosphereDescription,
  CloudDescription,
  PlanetKind,
  PlanetPalette,
  Rgb,
} from './types';

/** What a planet of one type looks like when the chapter says nothing else. */
export interface PlanetDefaults {
  palettes: readonly PlanetPalette[];
  atmosphere: AtmosphereDescription | null;
  clouds: CloudDescription | null;
  relief: number;
  seaLevel: number;
  craters: number;
  glow: number;
}

const BLACK: Rgb = [0, 0, 0];

export const PLANET_DEFAULTS: Readonly<Record<PlanetKind, PlanetDefaults>> = {
  rocky: {
    palettes: [
      {
        low: [0.055, 0.048, 0.044],
        mid: [0.17, 0.145, 0.125],
        high: [0.36, 0.33, 0.3],
        accent: [0.24, 0.15, 0.1],
        glow: BLACK,
      },
      {
        low: [0.04, 0.043, 0.05],
        mid: [0.12, 0.125, 0.135],
        high: [0.33, 0.34, 0.35],
        accent: [0.17, 0.14, 0.12],
        glow: BLACK,
      },
    ],
    atmosphere: null,
    clouds: null,
    relief: 0.0165,
    seaLevel: 0,
    craters: 1,
    glow: 0,
  },
  desert: {
    palettes: [
      {
        low: [0.16, 0.06, 0.028],
        mid: [0.42, 0.2, 0.085],
        high: [0.64, 0.42, 0.24],
        accent: [0.22, 0.09, 0.05],
        glow: [1, 0.62, 0.3],
      },
      {
        low: [0.17, 0.1, 0.055],
        mid: [0.44, 0.31, 0.17],
        high: [0.66, 0.54, 0.37],
        accent: [0.25, 0.13, 0.075],
        glow: [1, 0.62, 0.3],
      },
    ],
    atmosphere: { color: [0.85, 0.55, 0.34], density: 0.75, height: 0.05, haze: 0.45 },
    clouds: { color: [0.72, 0.5, 0.33], coverage: 0.16, speed: 0.0022 },
    relief: 0.015,
    seaLevel: 0,
    craters: 0.35,
    glow: 0.25,
  },
  lava: {
    palettes: [
      {
        low: [0.016, 0.013, 0.013],
        mid: [0.045, 0.036, 0.034],
        high: [0.12, 0.1, 0.095],
        accent: [0.16, 0.05, 0.025],
        glow: [1, 0.22, 0.035],
      },
    ],
    atmosphere: { color: [1, 0.33, 0.13], density: 0.3, height: 0.05, haze: 0.5 },
    clouds: { color: [0.1, 0.075, 0.07], coverage: 0.22, speed: 0.003 },
    relief: 0.015,
    seaLevel: 0.36,
    craters: 0.2,
    glow: 1,
  },
  ice: {
    palettes: [
      {
        low: [0.1, 0.24, 0.36],
        mid: [0.44, 0.58, 0.68],
        high: [0.82, 0.88, 0.92],
        accent: [0.3, 0.17, 0.11],
        glow: BLACK,
      },
    ],
    atmosphere: { color: [0.42, 0.68, 1], density: 0.4, height: 0.045, haze: 0.2 },
    clouds: { color: [0.85, 0.92, 1], coverage: 0.2, speed: 0.002 },
    relief: 0.011,
    seaLevel: 0,
    craters: 0.25,
    glow: 0,
  },
  ocean: {
    palettes: [
      {
        low: [0.004, 0.022, 0.055],
        mid: [0.045, 0.085, 0.024],
        high: [0.25, 0.19, 0.115],
        accent: [0.012, 0.16, 0.18],
        glow: [1, 0.66, 0.32],
      },
    ],
    atmosphere: { color: [0.25, 0.52, 1], density: 1, height: 0.055, haze: 0.22 },
    clouds: { color: [0.92, 0.95, 1], coverage: 0.5, speed: 0.0026 },
    relief: 0.012,
    seaLevel: 0.505,
    craters: 0,
    glow: 0.8,
  },
  gasGiant: {
    palettes: [
      {
        low: [0.2, 0.1, 0.055],
        mid: [0.52, 0.35, 0.21],
        high: [0.82, 0.71, 0.55],
        accent: [0.45, 0.13, 0.06],
        glow: [0.7, 0.8, 1],
      },
      {
        low: [0.045, 0.1, 0.17],
        mid: [0.17, 0.33, 0.44],
        high: [0.6, 0.72, 0.76],
        accent: [0.03, 0.09, 0.2],
        glow: [0.7, 0.8, 1],
      },
    ],
    atmosphere: { color: [0.9, 0.72, 0.52], density: 0.6, height: 0.04, haze: 0.4 },
    clouds: null,
    relief: 0.004,
    seaLevel: 0,
    craters: 0,
    glow: 0.4,
  },
  toxic: {
    palettes: [
      {
        low: [0.012, 0.035, 0.02],
        mid: [0.075, 0.07, 0.028],
        high: [0.3, 0.25, 0.1],
        accent: [0.13, 0.03, 0.04],
        glow: [0.35, 1, 0.22],
      },
    ],
    atmosphere: { color: [0.55, 0.85, 0.3], density: 0.62, height: 0.065, haze: 0.5 },
    clouds: { color: [0.62, 0.6, 0.3], coverage: 0.46, speed: 0.004 },
    relief: 0.012,
    seaLevel: 0.42,
    craters: 0,
    glow: 0.7,
  },
  crystal: {
    palettes: [
      {
        low: [0.03, 0.022, 0.05],
        mid: [0.14, 0.1, 0.23],
        high: [0.62, 0.55, 0.78],
        accent: [0.34, 0.12, 0.33],
        glow: [0.55, 0.35, 1],
      },
    ],
    atmosphere: { color: [0.55, 0.45, 1], density: 0.35, height: 0.045, haze: 0.25 },
    clouds: null,
    relief: 0.0165,
    seaLevel: 0,
    craters: 0.1,
    glow: 0.55,
  },
};
