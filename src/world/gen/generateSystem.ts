import { Rng } from '@/core/Rng';

import { generateObstacles } from './generateObstacles';
import {
  MAX_PLANETS,
  OUTER_RADIUS,
  PLAY_RADIUS,
  STATION_CLEARANCE,
  SURFACE_CLEARANCE,
} from './limits';
import { PLANET_DEFAULTS } from './planetKinds';
import type { Bearing, PlanetSpec, Range, StarSpec, SystemSpec } from './spec';
import type {
  NebulaDescription,
  PlanetDescription,
  PlanetPalette,
  Rgb,
  StarDescription,
  StationSite,
  SystemDescription,
  Vec3,
} from './types';
import {
  add,
  angleBetween,
  bearingDirection,
  distance,
  leanedAxis,
  length,
  normalize,
  planeAxes,
  randomDirection,
  scale,
  vec,
} from './vec';

/** Free space between the surfaces of two planets, in metres. */
const PLANET_GAP = 1200;
const TRIES = 200;

/** Places a mission has fixed: the system is built around them. */
export interface SystemLayout {
  start: { position: Vec3; forward: Vec3 };
  stations: StationSite[];
  /** Kept free of obstacles. */
  clearings: readonly { position: Vec3; radius: number }[];
}

/** Builds a star system. The same spec, seed and layout always give the same result. */
export function generateSystem(
  spec: SystemSpec,
  seed: string,
  layout?: SystemLayout,
): SystemDescription {
  const rng = new Rng(`${spec.id}/${seed}`);
  const star = createStar(spec.star, rng.fork('star'));
  const planets = createPlanets(spec, star, rng.fork('planets'));
  const stations = layout?.stations ?? createStations(spec, planets, rng.fork('stations'));
  const start = layout?.start ?? { position: vec(0, 0, 0), forward: vec(0, 0, 1) };
  const { belts, obstacles } = generateObstacles(
    spec.belts,
    planets,
    stations,
    start.position,
    rng.fork('belts'),
    layout?.clearings,
  );
  return {
    id: spec.id,
    chapter: spec.chapter,
    name: spec.name,
    seed,
    star,
    planets,
    belts,
    obstacles,
    obstacleLook: spec.obstacleLook,
    nebula: createNebula(spec, rng.fork('nebula')),
    haze: spec.haze,
    stations,
    start,
    ambient: spec.ambient,
  };
}

function draw(rng: Rng, [min, max]: Range): number {
  return rng.range(min, max);
}

/** The spec fixes the composition; the seed moves everything a little inside it. */
function jitter(rng: Rng, bearing: Bearing, degrees: number): Bearing {
  return {
    yaw: bearing.yaw + rng.range(-degrees, degrees),
    pitch: bearing.pitch + rng.range(-degrees, degrees) * 0.6,
  };
}

function createStar(spec: StarSpec, rng: Rng): StarDescription {
  const direction = bearingDirection(jitter(rng, spec, 2));
  const far = draw(rng, spec.distance);
  const star: StarDescription = {
    kind: spec.kind,
    position: scale(direction, far),
    direction,
    distance: far,
    radius: draw(rng, spec.radius),
    color: spec.color,
    light: spec.light,
    corona: spec.corona,
    disc: null,
    companion: null,
  };
  if (spec.disc) {
    const { tilt, roll, ...disc } = spec.disc;
    // Tilt 0 shows the disc face on, 90 edge on.
    const [right, up] = planeAxes(scale(direction, -1));
    const t = ((tilt + rng.range(-1.5, 1.5)) * Math.PI) / 180;
    const r = (roll * Math.PI) / 180;
    const across = add(scale(right, Math.sin(r)), scale(up, Math.cos(r)));
    star.disc = {
      ...disc,
      normal: normalize(add(scale(direction, -Math.cos(t)), scale(across, Math.sin(t)))),
    };
  }
  if (spec.companion) {
    const { companion } = spec;
    const toCompanion = bearingDirection(jitter(rng, companion, 2));
    star.companion = {
      ...star,
      position: scale(toCompanion, far * 1.02),
      direction: toCompanion,
      distance: far * 1.02,
      radius: companion.radius * rng.range(0.95, 1.05),
      color: companion.color,
      light: companion.light,
      companion: null,
    };
  }
  return star;
}

function createPlanets(spec: SystemSpec, star: StarDescription, rng: Rng): PlanetDescription[] {
  const planets: PlanetDescription[] = [];
  const stars = star.companion ? [star, star.companion] : [star];
  spec.planets.forEach((planet, index) => {
    const own = rng.fork(`planet-${String(index)}`);
    const radius = draw(own, planet.radius);
    const position = findPlace(planet, planet.distance, radius, planets, stars, own);
    if (!position) return;
    const created = createPlanet(planet, radius, position, planets.length, null, own);
    planets.push(created);
    for (let i = 0; i < (planet.moons ?? 0); i++) {
      if (planets.length >= MAX_PLANETS) break;
      const moon = createMoon(created, planets, stars, own.fork(`moon-${String(i)}`));
      if (moon) planets.push(moon);
    }
  });
  const extras = rng.int(spec.extras.count[0], spec.extras.count[1]);
  for (let i = 0; i < extras && planets.length < MAX_PLANETS; i++) {
    const own = rng.fork(`extra-${String(i)}`);
    const kind = own.pick(spec.extras.kinds);
    const radius = own.range(kind === 'gasGiant' ? 3000 : 1100, kind === 'gasGiant' ? 3900 : 2400);
    for (let attempt = 0; attempt < TRIES; attempt++) {
      const bearing = { yaw: own.range(60, 300), pitch: own.range(-35, 35) };
      const planet: PlanetSpec = {
        kind,
        radius: [radius, radius],
        distance: [24000, 50000],
        ...bearing,
      };
      const position = scale(bearingDirection(bearing), draw(own, planet.distance));
      if (!isFree(position, radius, planets, stars)) continue;
      planets.push(createPlanet(planet, radius, position, planets.length, null, own));
      break;
    }
  }
  return planets;
}

/** Radius that belongs to a planet including its rings. */
function reachOf(planet: PlanetDescription): number {
  return planet.radius * (planet.rings?.outer ?? 1);
}

function isFree(
  position: Vec3,
  radius: number,
  planets: readonly PlanetDescription[],
  stars: readonly StarDescription[],
): boolean {
  const far = length(position);
  if (far + radius > OUTER_RADIUS || far < radius + SURFACE_CLEARANCE) return false;
  for (const planet of planets) {
    if (distance(position, planet.position) < reachOf(planet) + radius + PLANET_GAP) return false;
  }
  for (const star of stars) {
    if (distance(position, star.position) < star.radius * 1.6 + radius) return false;
    // A planet in front of the star would leave the start point in the dark.
    const separation = angleBetween(normalize(position), star.direction);
    const covered = Math.asin(radius / far) + Math.asin(star.radius / star.distance);
    if (separation < covered + 0.05) return false;
  }
  return true;
}

function findPlace(
  bearing: Bearing,
  range: Range,
  radius: number,
  planets: readonly PlanetDescription[],
  stars: readonly StarDescription[],
  rng: Rng,
): Vec3 | null {
  for (let attempt = 0; attempt < TRIES; attempt++) {
    // Looks further and further away from the wanted place when it is taken.
    const spread = 2 + attempt * 0.35;
    const direction = bearingDirection(jitter(rng, bearing, spread));
    const position = scale(direction, draw(rng, range) * (1 + attempt * 0.002));
    if (isFree(position, radius, planets, stars)) return position;
  }
  return null;
}

function createMoon(
  parent: PlanetDescription,
  planets: readonly PlanetDescription[],
  stars: readonly StarDescription[],
  rng: Rng,
): PlanetDescription | null {
  const radius = rng.range(1000, 1350);
  const others = planets.filter((planet) => planet !== parent);
  const nearest = reachOf(parent) + radius + PLANET_GAP;
  for (let attempt = 0; attempt < TRIES; attempt++) {
    const away = nearest * rng.range(1.02, 1.5 + attempt * 0.01);
    const position = add(parent.position, scale(randomDirection(rng), away));
    if (!isFree(position, radius, others, stars)) continue;
    const spec: PlanetSpec = {
      kind: parent.kind === 'ice' ? 'ice' : 'rocky',
      radius: [radius, radius],
      distance: [away, away],
      yaw: 0,
      pitch: 0,
      craters: 1,
      atmosphere: null,
      clouds: null,
    };
    return createPlanet(spec, radius, position, planets.length, parent.id, rng);
  }
  return null;
}

function createPlanet(
  spec: PlanetSpec,
  radius: number,
  position: Vec3,
  index: number,
  parentId: string | null,
  rng: Rng,
): PlanetDescription {
  const defaults = PLANET_DEFAULTS[spec.kind];
  const tilt = spec.tilt ?? [rng.range(-25, 25), rng.range(-25, 25)];
  const atmosphere =
    spec.atmosphere === null || (!defaults.atmosphere && !spec.atmosphere)
      ? null
      : {
          color: [0.4, 0.6, 1] as Rgb,
          density: 0.6,
          height: 0.05,
          haze: 0.3,
          ...defaults.atmosphere,
          ...spec.atmosphere,
        };
  return {
    id: `planet-${String(index)}`,
    kind: spec.kind,
    position,
    radius,
    parentId,
    axis: leanedAxis(tilt[0], tilt[1]),
    spin: (spec.kind === 'gasGiant' ? 0.0022 : 0.0009) * rng.range(0.7, 1.3),
    palette: shadePalette({ ...rng.pick(defaults.palettes), ...spec.palette }, rng),
    noiseOffset: vec(rng.range(-60, 60), rng.range(-60, 60), rng.range(-60, 60)),
    relief: defaults.relief * rng.range(0.85, 1.15),
    seaLevel: spec.seaLevel ?? defaults.seaLevel,
    craters: spec.craters ?? defaults.craters,
    glow: spec.glow ?? defaults.glow,
    atmosphere,
    clouds:
      spec.clouds === null || !defaults.clouds ? null : { ...defaults.clouds, ...spec.clouds },
    rings: spec.rings ? { ...spec.rings, seed: rng.range(0, 1000) } : null,
  };
}

/** Moves a palette slightly in brightness, so planets of one type are not twins. */
function shadePalette(palette: PlanetPalette, rng: Rng): PlanetPalette {
  const shift = (color: Rgb): Rgb => {
    const factor = rng.range(0.9, 1.1);
    return [color[0] * factor, color[1] * factor, color[2] * factor];
  };
  return {
    low: shift(palette.low),
    mid: shift(palette.mid),
    high: shift(palette.high),
    accent: shift(palette.accent),
    glow: palette.glow,
  };
}

function createStations(
  spec: SystemSpec,
  planets: readonly PlanetDescription[],
  rng: Rng,
): StationSite[] {
  const sites: StationSite[] = [];
  spec.stations.forEach((kind, index) => {
    for (let attempt = 0; attempt < TRIES * 2; attempt++) {
      // The first site lies ahead of the start point, where a new player will find it.
      const bearing =
        index === 0
          ? { yaw: rng.range(-32, 32), pitch: rng.range(-10, 10) }
          : { yaw: rng.range(40, 320), pitch: rng.range(-18, 18) };
      const away = index === 0 ? rng.range(2600, 3800) : rng.range(4500, 10500);
      const position = scale(bearingDirection(bearing), away);
      if (length(position) > PLAY_RADIUS) continue;
      const isBlocked =
        planets.some(
          (planet) => distance(position, planet.position) < planet.radius + SURFACE_CLEARANCE,
        ) || sites.some((site) => distance(position, site.position) < 5 * STATION_CLEARANCE);
      if (isBlocked) continue;
      const forward = normalize(add(scale(position, -1 / away), scale(randomDirection(rng), 0.35)));
      sites.push({ id: `station-${String(index)}`, kind, position, forward });
      break;
    }
  });
  return sites;
}

function createNebula({ nebula }: SystemSpec, rng: Rng): NebulaDescription {
  const { lobes, lights, band, rift, ...rest } = nebula;
  return {
    ...rest,
    lobes: lobes.map(({ yaw, pitch, size, strength }) => ({
      direction: bearingDirection(jitter(rng, { yaw, pitch }, 8)),
      size: size * rng.range(0.92, 1.1),
      strength,
    })),
    lights: lights.map(({ yaw, pitch, ...light }) => ({
      ...light,
      direction: bearingDirection(jitter(rng, { yaw, pitch }, 3)),
    })),
    band: {
      normal: bearingDirection(jitter(rng, band, 6)),
      width: band.width,
      strength: band.strength,
    },
    rift: rift ? createRift(rift) : null,
    noiseOffset: vec(rng.range(-50, 50), rng.range(-50, 50), rng.range(-50, 50)),
  };
}

function createRift(rift: NonNullable<SystemSpec['nebula']['rift']>): NebulaDescription['rift'] {
  const direction = bearingDirection(rift);
  const [right, up] = planeAxes(direction);
  const roll = (rift.roll * Math.PI) / 180;
  return {
    direction,
    along: add(scale(up, Math.cos(roll)), scale(right, Math.sin(roll))),
    halfLength: rift.halfLength,
    width: rift.width,
    color: rift.color,
  };
}
