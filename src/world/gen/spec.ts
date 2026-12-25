import type {
  AccretionDisc,
  AtmosphereDescription,
  CloudDescription,
  HazeDescription,
  NebulaDescription,
  ObstacleLook,
  ObstacleMaterial,
  PlanetKind,
  PlanetPalette,
  Rgb,
  StarKind,
} from './types';

/** Lowest and highest value of a random draw. */
export type Range = readonly [number, number];

/**
 * Place in the sky seen from the start point, in degrees. The player starts looking at yaw 0,
 * pitch 0; positive yaw is to the right.
 */
export interface Bearing {
  yaw: number;
  pitch: number;
}

export interface StarSpec extends Bearing {
  kind: StarKind;
  color: Rgb;
  radius: Range;
  distance: Range;
  light: number;
  corona: number;
  disc?: Pick<AccretionDisc, 'inner' | 'outer' | 'hot' | 'cool'> & { tilt: number; roll: number };
  /** Second star of a pair, placed next to the first. */
  companion?: { color: Rgb; radius: number; yaw: number; pitch: number; light: number };
}

export interface PlanetSpec extends Bearing {
  kind: PlanetKind;
  radius: Range;
  /** Distance of the centre from the start point. */
  distance: Range;
  palette?: Partial<PlanetPalette>;
  /** `null` removes what the planet type has by default. */
  atmosphere?: Partial<AtmosphereDescription> | null;
  clouds?: Partial<CloudDescription> | null;
  rings?: { inner: number; outer: number; color: Rgb; tint: Rgb; opacity: number };
  /** Lean of the spin axis in degrees: away from the viewer and to the right. */
  tilt?: readonly [number, number];
  seaLevel?: number;
  craters?: number;
  glow?: number;
  moons?: number;
}

export interface BeltSpec {
  shape: 'belt' | 'field' | 'ring';
  material: ObstacleMaterial;
  count: number;
  /** Radii of the pieces in metres; small ones are far more common. */
  size: Range;
  /** Number of pieces so large that they work as cover, and their radii. */
  giants?: { count: number; size: Range };
  /** Centre seen from the start point. A `ring` belt sits in the rings of the first ringed planet. */
  yaw?: number;
  pitch?: number;
  distance?: number;
  /** Radii of the ring or, for a field, its half size. */
  inner?: number;
  outer?: number;
  thickness?: number;
  /** Lean of the belt plane in degrees. */
  tilt?: readonly [number, number];
  /** 0 spreads evenly, 1 gathers most pieces in clumps with open lanes between them. */
  clumping?: number;
}

export type NebulaSpec = Omit<
  NebulaDescription,
  'lobes' | 'lights' | 'band' | 'rift' | 'noiseOffset'
> & {
  lobes: readonly (Bearing & { size: number; strength: number })[];
  lights: readonly (Bearing & { depth: number; color: Rgb; intensity: number })[];
  /** The band runs along the great circle across this bearing. */
  band: Bearing & { width: number; strength: number };
  /** `roll` turns the crack; at 0 it stands upright. Angles in degrees. */
  rift?: Bearing & { roll: number; halfLength: number; width: number; color: Rgb };
};

/** What a chapter fixes by hand. The seed decides everything else. */
export interface SystemSpec {
  id: string;
  chapter: number;
  name: string;
  star: StarSpec;
  /** Planets every seed has, with their place in the picture. */
  planets: readonly PlanetSpec[];
  /** Planets drawn at random to fill the sky. */
  extras: { count: readonly [number, number]; kinds: readonly PlanetKind[] };
  belts: readonly BeltSpec[];
  obstacleLook: ObstacleLook;
  nebula: NebulaSpec;
  haze: HazeDescription;
  stations: readonly ('fuel' | 'repair')[];
  ambient: number;
}
