/** Plain vector, so a description can be serialised and compared. Vector3 fits it too. */
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Quat extends Vec3 {
  w: number;
}

/** Linear light, not sRGB. */
export type Rgb = readonly [number, number, number];

export type StarKind =
  'yellow' | 'blue' | 'red' | 'whiteDwarf' | 'neutron' | 'binary' | 'blackHole';

export type PlanetKind =
  'rocky' | 'lava' | 'ice' | 'ocean' | 'desert' | 'gasGiant' | 'toxic' | 'crystal';

export type ObstacleMaterial = 'rock' | 'ice' | 'crystal' | 'wreck';

/** One luminous body. The second star of a pair is its `companion`. */
export interface StarDescription {
  kind: StarKind;
  position: Vec3;
  /** Unit vector from the origin to the star. */
  direction: Vec3;
  distance: number;
  radius: number;
  /** Colour of the disc and of the light it sends out; the largest channel is 1. */
  color: Rgb;
  /** Strength of the directional light. */
  light: number;
  /** Radius of the visible corona in star radii. */
  corona: number;
  /** Matter spiralling into a black hole. */
  disc: AccretionDisc | null;
  companion: StarDescription | null;
}

export interface AccretionDisc {
  /** Unit normal of the disc plane. */
  normal: Vec3;
  /** Radii in horizon radii. */
  inner: number;
  outer: number;
  hot: Rgb;
  cool: Rgb;
}

/** Colours of a planet surface, from low ground to high ground, and what glows on it. */
export interface PlanetPalette {
  low: Rgb;
  mid: Rgb;
  high: Rgb;
  accent: Rgb;
  /** Lava, city lights or crystal veins; can be brighter than 1. */
  glow: Rgb;
}

export interface AtmosphereDescription {
  /** Colour scattered on the day side. The opposite colour remains in the light at the terminator. */
  color: Rgb;
  density: number;
  /** Thickness of the visible shell as a share of the planet radius. */
  height: number;
  /** Share of forward scattering haze. */
  haze: number;
}

export interface CloudDescription {
  color: Rgb;
  /** Share of the sky that is covered. */
  coverage: number;
  /** Radians per second. */
  speed: number;
}

export interface RingDescription {
  inner: number;
  outer: number;
  color: Rgb;
  tint: Rgb;
  opacity: number;
  seed: number;
}

export interface PlanetDescription {
  id: string;
  kind: PlanetKind;
  position: Vec3;
  radius: number;
  /** The planet this moon belongs to. */
  parentId: string | null;
  /** Unit spin axis. Rings lie in the plane across it. */
  axis: Vec3;
  /** Radians per second. */
  spin: number;
  palette: PlanetPalette;
  /** Offset into the noise that shapes the surface. */
  noiseOffset: Vec3;
  /** Lowest to highest ground as a share of the radius. Collision uses the plain sphere between. */
  relief: number;
  /** Liquid cover of the surface from 0 to 1 (oceans, lava seas, acid lakes). */
  seaLevel: number;
  /** Strength of craters from 0 to 1. */
  craters: number;
  /** Strength of the glow at night from 0 to 1. */
  glow: number;
  atmosphere: AtmosphereDescription | null;
  clouds: CloudDescription | null;
  rings: RingDescription | null;
}

/** A bank of gas in the sky. */
export interface NebulaLobe {
  direction: Vec3;
  /** Angular radius in radians. */
  size: number;
  strength: number;
}

/** A young star inside the nebula that lights the gas around it. */
export interface NebulaLight {
  direction: Vec3;
  /** Depth inside the nebula shell, from 0 (near side) to 1. */
  depth: number;
  color: Rgb;
  intensity: number;
}

export interface NebulaDescription {
  /** Colour of the darkest sky, thin gas, dense gas, and of the glow at its edges. */
  deep: Rgb;
  thin: Rgb;
  dense: Rgb;
  accent: Rgb;
  /** Overall brightness. */
  brightness: number;
  /** Share of the sky covered by gas, from 0 to 1. */
  coverage: number;
  /** Size of the largest billows; higher is finer. */
  scale: number;
  /** Strength of the domain warp. */
  turbulence: number;
  /** 0 is soft billows, 1 is thin threads. */
  filaments: number;
  /** Strength of dark dust lanes from 0 to 1. */
  dust: number;
  lobes: NebulaLobe[];
  lights: NebulaLight[];
  /** Milky-Way-like band across the sky. */
  band: { normal: Vec3; width: number; strength: number };
  /** Above 0 darkens the shadows and lifts the light. */
  contrast: number;
  /** A glowing crack in space. */
  rift: { direction: Vec3; along: Vec3; halfLength: number; width: number; color: Rgb } | null;
  /** Brightness and number of background stars, 1 is normal. */
  stars: number;
  noiseOffset: Vec3;
}

/** Thin gas in the mission area. Things fade into the colour of the sky behind them. */
export interface HazeDescription {
  color: Rgb;
  /** Distance in metres at which 63% of an object is hidden. */
  distance: number;
  /** Number of soft gas clouds that float in the mission area. */
  banks: number;
}

export interface BeltDescription {
  id: string;
  shape: 'belt' | 'field' | 'ring';
  material: ObstacleMaterial;
  center: Vec3;
  /** Unit normal of the belt plane. */
  normal: Vec3;
  innerRadius: number;
  outerRadius: number;
  thickness: number;
  count: number;
}

export interface ObstacleDescription {
  material: ObstacleMaterial;
  position: Vec3;
  rotation: Quat;
  radius: number;
  /** Which of the base shapes to draw. */
  variant: number;
  /** Damage it takes before breaking. Infinity for the big ones. */
  toughness: number;
}

/** Colours of the obstacles of one system. */
export interface ObstacleLook {
  base: Rgb;
  /** Second colour, for veins, dust and frost. */
  tint: Rgb;
  /** Light from inside: embers, spores, crystal cores. Black for none. */
  glow: Rgb;
  /** What lives or burns on the rocks. */
  rocks: 'bare' | 'embers' | 'growth';
}

export interface StationSite {
  id: string;
  kind: 'fuel' | 'repair';
  position: Vec3;
  /** Unit vector the dock opens to. */
  forward: Vec3;
}

/** Everything about one star system that both the simulation and the renderer need. */
export interface SystemDescription {
  id: string;
  chapter: number;
  name: string;
  seed: string;
  star: StarDescription;
  planets: PlanetDescription[];
  belts: BeltDescription[];
  obstacles: ObstacleDescription[];
  obstacleLook: ObstacleLook;
  nebula: NebulaDescription;
  haze: HazeDescription;
  stations: StationSite[];
  start: { position: Vec3; forward: Vec3 };
  /** Ambient light on ships and rocks, 1 is what the sky gives. */
  ambient: number;
}
