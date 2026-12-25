import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Scene } from '@babylonjs/core/scene';

import { lookRotationToRef } from '@/gameplay/mathUtils';
import type { World } from '@/gameplay/World';
import { discDensity, discFlowToRef } from '@/world/gen/places/accretionStorm';
import type { AccretionDisc } from '@/world/gen/places/accretionStorm';
import { generateStormClouds } from '@/world/gen/places/lightning';
import type { StormCloud } from '@/world/gen/places/lightning';
import { generateLivingTunnel } from '@/world/gen/places/livingTunnel';
import { addPlaceObstacles, AT_ORIGIN, toWorld } from '@/world/gen/places/place';
import type { Placement } from '@/world/gen/places/place';
import {
  carryPoint,
  GravityHazard,
  PortalHazard,
  portalObstacle,
  turnBetween,
} from '@/world/gen/places/portal';
import type { GravityWell, PortalPair } from '@/world/gen/places/portal';
import { findShelter } from '@/world/gen/places/solarStorm';
import type { SolarStorm, StormBlocker } from '@/world/gen/places/solarStorm';
import { generateMothership } from '@/world/gen/places/wreckMothership';
import type { ObstacleDescription } from '@/world/gen/types';
import { AccretionStormView } from '@/world/render/places/AccretionStormView';
import { GravityWellView } from '@/world/render/places/GravityWellView';
import { LightningView } from '@/world/render/places/LightningView';
import { LivingTunnelView } from '@/world/render/places/LivingTunnelView';
import { MothershipView } from '@/world/render/places/MothershipView';
import type { PlaceView } from '@/world/render/places/PlaceView';
import { PortalView } from '@/world/render/places/PortalView';
import { SolarStormView } from '@/world/render/places/SolarStormView';
import type { SystemView } from '@/world/render/SystemView';

export interface PlaceShot {
  position: Vector3;
  forward: Vector3;
}

export interface PlaceStage {
  view: PlaceView;
  shots: Record<string, PlaceShot>;
  /** Line that the scripted flight follows, in world space. */
  path: Vector3[];
}

/** A place, first as pure data, then on screen. */
export interface PlacePlan {
  clearings: { position: Vector3; radius: number }[];
  /** Adds what is solid. Runs before the system view is created. */
  populate(world: World): void;
  build(scene: Scene, system: SystemView): Promise<PlaceStage>;
}

/** Special places of later chapters, for the test page: `place=<name>`. */
export const PLACES: Readonly<Record<string, (options: URLSearchParams) => PlacePlan>> = {
  wreckMothership: planMothership,
  solarStorm: planSolarStorm,
  livingTunnel: planLivingTunnel,
  portal: planPortal,
  lightning: planLightning,
  accretionStorm: planAccretionStorm,
};

/** Pictures at a share of a path, looking along it, and a few metres off its middle. */
function alongPath(path: readonly Vector3[], share: number): PlaceShot {
  const at = share * (path.length - 1);
  const i = Math.min(path.length - 2, Math.floor(at));
  const from = path[i] ?? Vector3.Zero();
  const to = path[i + 1] ?? from;
  const ahead = path[Math.min(path.length - 1, i + 5)] ?? to;
  const position = Vector3.Lerp(from, to, at - i);
  return { position, forward: ahead.subtract(position).normalize() };
}

function sunOf(system: SystemView): { direction: Vector3; color: Color3 } {
  const { star } = system.description;
  return {
    direction: system.sunDirection,
    color: system.sunLight.diffuse.scale(star.light),
  };
}

function planMothership(options: URLSearchParams): PlacePlan {
  const ship = generateMothership(options.get('seed') ?? '6-1');
  const rotation = Quaternion.RotationYawPitchRoll(0.35, 0.06, 0);
  const start = ship.path[0] ?? Vector3.Zero();
  // The mouth of the tunnel lies ahead of the start point.
  const placement: Placement = {
    position: new Vector3(20, -30, 420).subtract(start.applyRotationQuaternion(rotation)),
    rotation,
  };
  const path = ship.path.map((point) => toWorld(placement, point));
  return {
    clearings: [{ position: placement.position, radius: ship.radius }],
    populate(world) {
      addPlaceObstacles(world, placement, ship.obstacles);
      for (const piece of ship.debris) addDebris(world, placement, piece);
    },
    async build(scene, system) {
      const view = await MothershipView.create(scene, ship, placement, sunOf(system));
      const at = Number(options.get('at') ?? '0.3');
      const shots: Record<string, PlaceShot> = {
        overview: { position: Vector3.Zero(), forward: Vector3.Forward() },
        tunnel: alongPath(path, at),
      };
      const middle = placement.position;
      const side = new Vector3(1, 0.25, -0.35).normalize();
      shots.side = { position: middle.add(side.scale(1100)), forward: side.negate() };
      const other = new Vector3(-0.8, 0.5, 0.75).normalize();
      shots.stern = { position: middle.add(other.scale(1250)), forward: other.negate() };
      return { view, shots, path };
    },
  };
}

/** `valve=<0..3>` shows a valve; `clock=<seconds>` freezes the time of the muscles. */
function planLivingTunnel(options: URLSearchParams): PlacePlan {
  const tunnel = generateLivingTunnel(options.get('seed') ?? '4-4');
  const rotation = Quaternion.RotationYawPitchRoll(0.3, -0.05, 0);
  const start = tunnel.path[0] ?? Vector3.Zero();
  const placement: Placement = {
    position: new Vector3(30, -20, 380).subtract(start.applyRotationQuaternion(rotation)),
    rotation,
  };
  const path = tunnel.path.map((point) => toWorld(placement, point));
  const frozen = options.get('clock');
  return {
    clearings: [{ position: placement.position, radius: tunnel.radius }],
    populate(world) {
      addPlaceObstacles(world, placement, tunnel.obstacles);
    },
    build(scene, system) {
      const flesh = new LivingTunnelView(
        scene,
        tunnel,
        placement,
        sunOf(system),
        system.environment,
      );
      let clock = 0;
      const view: PlaceView = {
        shelter: flesh.shelter,
        update(dt, focus) {
          clock += dt;
          flesh.time = frozen === null ? clock : Number(frozen);
          flesh.update(dt, focus);
        },
        dispose() {
          flesh.dispose();
        },
      };
      const valve = tunnel.valves[Number(options.get('valve') ?? '0')];
      const before = ((valve?.ring ?? 30) - 8) / (path.length - 1);
      const middle = placement.position;
      const side = new Vector3(1, 0.3, -0.5).normalize();
      const shots: Record<string, PlaceShot> = {
        overview: { position: Vector3.Zero(), forward: Vector3.Forward() },
        tunnel: alongPath(path, Number(options.get('at') ?? '0.3')),
        valve: alongPath(path, before),
        side: { position: middle.add(side.scale(1050)), forward: side.negate() },
      };
      return Promise.resolve({ view, shots, path });
    },
  };
}

function beyond({ position, forward }: PlaceShot, { a, b }: PortalPair): PlaceShot {
  const turn = turnBetween(a, b);
  const there = position.clone();
  carryPoint(a, b, turn, there);
  return { position: there, forward: forward.applyRotationQuaternion(turn) };
}

/** A pair of rings and a well. `open=<0..1>` sets the rings, `ripple=1` sends a wave. */
function planPortal(options: URLSearchParams): PlacePlan {
  const pair: PortalPair = {
    a: {
      position: new Vector3(20, 10, 260),
      rotation: Quaternion.RotationYawPitchRoll(0.12, -0.05, 0),
      radius: 60,
    },
    b: {
      position: new Vector3(-900, 260, 3200),
      rotation: Quaternion.RotationYawPitchRoll(2.3, 0.35, 0),
      radius: 60,
    },
  };
  const wells: GravityWell[] = [
    { position: new Vector3(420, 60, 1100), core: 46, reach: 900, strength: 90 },
  ];
  return {
    clearings: [
      { position: pair.a.position, radius: 200 },
      { position: pair.b.position, radius: 200 },
      ...wells.map(({ position }) => ({ position, radius: 260 })),
    ],
    populate(world) {
      // The far ring looks past a planet, so the picture in the near one shows something.
      const sun = world.bodies.find(({ id }) => id.startsWith('star'))?.position ?? Vector3.Zero();
      const lit = ({ position }: { position: Vector3 }): number =>
        Vector3.Dot(
          pair.b.position.subtract(position).normalize(),
          sun.subtract(position).normalize(),
        );
      const [planet] = world.bodies
        .filter(({ id }) => !id.startsWith('star'))
        .sort((p, q) => lit(q) - lit(p));
      if (planet) {
        const way = planet.position.subtract(pair.b.position).normalize();
        way.addInPlaceFromFloats(way.z * 0.3, 0.06, -way.x * 0.3).normalize();
        lookRotationToRef(way, Vector3.Up(), pair.b.rotation);
      }
      addPlaceObstacles(world, AT_ORIGIN, [portalObstacle(pair.a), portalObstacle(pair.b)]);
      world.hazards.push(new PortalHazard(pair), new GravityHazard(wells));
    },
    build(scene, system) {
      const window = system.createWindow();
      const color = new Color3(...system.description.nebula.accent);
      const strongest = Math.max(color.r, color.g, color.b, 1e-3);
      color.scaleInPlace(1 / strongest);
      const rings = new PortalView(scene, pair, window, { color });
      rings.openness = Number(options.get('open') ?? '1');
      if (options.has('ripple')) rings.ripple();
      const lenses = wells.map((well) => new GravityWellView(scene, well, window, color));
      const view: PlaceView = {
        update(dt, focus) {
          rings.update(dt, focus);
          for (const lens of lenses) lens.update(dt, focus);
        },
        dispose() {
          rings.dispose();
          for (const lens of lenses) lens.dispose();
        },
      };
      const lookAt = (from: Vector3, to: Vector3): PlaceShot => ({
        position: from,
        forward: to.subtract(from).normalize(),
      });
      const [well] = wells;
      const { a, b } = pair;
      const shots: Record<string, PlaceShot> = {
        front: lookAt(Vector3.Zero(), a.position),
        close: lookAt(a.position.add(new Vector3(-20, 8, -95)), a.position),
        aside: lookAt(a.position.add(new Vector3(-190, 40, -120)), a.position),
        back: lookAt(a.position.add(new Vector3(60, 30, 230)), a.position),
        // The same place seen from the other side: must match the picture in the near ring.
        beyond: beyond(lookAt(Vector3.Zero(), a.position), pair),
        other: lookAt(b.position.add(new Vector3(-160, 0, 190)), b.position),
        well: lookAt(
          (well?.position ?? a.position).add(new Vector3(-160, 0, -520)),
          well?.position ?? a.position,
        ),
        near: lookAt(
          (well?.position ?? a.position).add(new Vector3(40, 20, -190)),
          well?.position ?? a.position,
        ),
      };
      return Promise.resolve({ view, shots, path: [] });
    },
  };
}

/** `density=<0..1>` sets the storm; without it, it follows from the height over the disc. */
function planAccretionStorm(options: URLSearchParams): PlacePlan {
  let rocks: { position: Vector3; radius: number }[] = [];
  return {
    clearings: [],
    populate(world) {
      rocks = [...world.obstacles.all.values()].filter(({ radius }) => radius > 45);
      rocks.push(...world.bodies.filter(({ id }) => !id.startsWith('star')));
    },
    build(scene, system) {
      const { star } = system.description;
      const { x, y, z } = star.position;
      const normal = star.disc
        ? new Vector3(star.disc.normal.x, star.disc.normal.y, star.disc.normal.z)
        : Vector3.Up();
      // The disc passes through the start point, whatever its tilt.
      const hole = new Vector3(x, y, z);
      const center = hole.subtract(normal.scale(Vector3.Dot(hole, normal)));
      const disc: AccretionDisc = { center, normal, thickness: 1300, speed: 700 };
      const storm = new AccretionStormView(scene, disc, rocks, {
        hot: new Color3(...(star.disc?.hot ?? star.color)),
        cool: new Color3(...(star.disc?.cool ?? star.color)),
      });
      const fixed = options.get('density');
      const view: PlaceView = {
        shelter: storm.shelter,
        update(dt, focus) {
          storm.density = fixed === null ? discDensity(disc, focus) : Number(fixed);
          storm.update(dt, focus);
        },
        dispose() {
          storm.dispose();
        },
      };
      const flow = discFlowToRef(disc, Vector3.Zero(), new Vector3());
      const inwards = center.normalizeToNew();
      const shots: Record<string, PlaceShot> = {
        hole: { position: Vector3.Zero(), forward: inwards },
        along: { position: Vector3.Zero(), forward: flow.add(inwards.scale(0.25)).normalize() },
        against: { position: Vector3.Zero(), forward: flow.negate() },
        above: {
          position: normal.scale(1100),
          forward: inwards.subtract(normal.scale(0.35)).normalize(),
        },
      };
      return Promise.resolve({ view, shots, path: [] });
    },
  };
}

/** A strike lands every few seconds; `age=<seconds>` freezes one that long after it landed. */
function planLightning(options: URLSearchParams): PlacePlan {
  const seed = options.get('seed') ?? '7-1';
  const center = new Vector3(0, 0, 1700);
  const clouds = generateStormClouds(seed, { center, radius: 2700, count: 13, size: [360, 720] });
  let rocks: { position: Vector3; radius: number }[] = [];
  return {
    clearings: clouds.map(({ position, radius }) => ({ position, radius: radius * 0.8 })),
    populate(world) {
      rocks = [...world.obstacles.all.values()].filter(({ radius }) => radius > 45);
    },
    build(scene, system) {
      const storm = new LightningView(scene, clouds, rocks, {
        tone: new Color3(0.36, 0.39, 0.5),
        spark: new Color3(0.42, 0.56, 1),
        sun: sunOf(system),
        skyLight: system.environment,
      });
      const frozen = options.get('age');
      const [a, b] = nearestPair(clouds);
      let clock = 0;
      let wait = 1;
      const view: PlaceView = {
        shelter: storm.shelter,
        update(dt, focus) {
          clock += dt;
          wait -= dt;
          storm.time = clock;
          if (frozen === null) {
            if (wait <= 0) {
              storm.strike(a.position, b.position);
              wait = 2.4;
            }
          } else {
            storm.time = Number(frozen);
            if (wait > 0) {
              storm.time = 0;
              storm.strike(a.position, b.position);
              wait = -Infinity;
              storm.time = Number(frozen);
            }
          }
          storm.update(dt, focus);
          storm.flashes.forEach(({ position, color, range }, i) => {
            system.setFlash(i, position, color, range);
          });
        },
        dispose() {
          storm.dispose();
        },
      };
      const middle = Vector3.Center(a.position, b.position);
      const span = b.position.subtract(a.position).normalize();
      const side = Vector3.Cross(span, Vector3.Up()).normalize();
      const lookAt = (from: Vector3, to: Vector3): PlaceShot => ({
        position: from,
        forward: to.subtract(from).normalize(),
      });
      const shots: Record<string, PlaceShot> = {
        front: lookAt(Vector3.Zero(), center),
        bolt: lookAt(middle.add(side.scale(1700)), middle),
        close: lookAt(
          middle.add(side.scale(260)).add(span.scale(-420)),
          middle.add(span.scale(160)),
        ),
        inside: lookAt(a.position.add(side.scale(a.radius * 0.35)), middle),
        edge: lookAt(a.position.add(side.scale(a.radius * 1.5)), a.position),
      };
      return Promise.resolve({ view, shots, path: [] });
    },
  };
}

function nearestPair(clouds: readonly StormCloud[]): [StormCloud, StormCloud] {
  let best: [StormCloud, StormCloud] | null = null;
  let least = Infinity;
  for (const a of clouds) {
    for (const b of clouds) {
      const gap = Vector3.Distance(a.position, b.position);
      if (a === b || gap >= least) continue;
      least = gap;
      best = [a, b];
    }
  }
  if (!best) throw new Error('A storm needs two clouds');
  return best;
}

/** `progress=<0..1>` freezes the storm; without it a sweep takes 14 seconds and repeats. */
function planSolarStorm(options: URLSearchParams): PlacePlan {
  const frozen = options.get('progress');
  let blockers: StormBlocker[] = [];
  return {
    clearings: [],
    populate(world) {
      // Rocks near the start point, for hiding.
      const rocks = [
        [0, -30, 520, 190],
        [-520, 90, 1100, 260],
        [640, -160, 900, 150],
      ] as const;
      for (const [x, y, z, radius] of rocks) {
        world.obstacles.add({
          id: world.takeId(),
          position: new Vector3(x, y, z),
          rotation: Quaternion.RotationYawPitchRoll(x, y, z),
          radius,
          shapes: null,
          surface: 'rock',
          variant: Math.abs(z) % 12,
          toughness: Infinity,
        });
      }
      blockers = findShelter(world.obstacles.all.values(), world.bodies);
    },
    build(scene, system) {
      const direction = system.sunDirection.negate();
      const storm: SolarStorm = {
        direction,
        center: Vector3.Zero(),
        reach: 9000,
        thickness: 1500,
      };
      const storm3d = new SolarStormView(scene, storm, blockers);
      let clock = 0;
      const view: PlaceView = {
        shelter: storm3d.shelter,
        update(dt, focus) {
          clock += dt;
          storm3d.progress = frozen === null ? (clock / 14) % 1 : Number(frozen);
          storm3d.update(dt, focus);
          system.glareScale = 1 + storm3d.flare * 5;
          system.setWave(direction, storm3d.front, storm.thickness, storm3d.strength);
        },
        dispose() {
          storm3d.dispose();
        },
      };
      // Behind the first rock, looking past it towards the star.
      const rock = new Vector3(0, -30, 520);
      const behind = rock.add(direction.scale(520));
      const side = Vector3.Cross(direction, Vector3.Up()).normalize();
      const shots: Record<string, PlaceShot> = {
        sun: {
          position: new Vector3(0, 60, 0).add(side.scale(500)),
          forward: system.sunDirection.add(side.scale(0.35)).normalize(),
        },
        shelter: {
          position: behind,
          forward: system.sunDirection.add(side.scale(0.3)).normalize(),
        },
        across: {
          position: rock.add(side.scale(1500)).add(direction.scale(500)),
          forward: side.negate(),
        },
      };
      return Promise.resolve({ view, shots, path: [] });
    },
  };
}

function addDebris(
  world: World,
  placement: Readonly<Placement>,
  { position, rotation, radius, variant, toughness }: ObstacleDescription,
): void {
  world.obstacles.add({
    id: world.takeId(),
    position: toWorld(placement, new Vector3(position.x, position.y, position.z)),
    rotation: new Quaternion(rotation.x, rotation.y, rotation.z, rotation.w),
    radius,
    shapes: null,
    surface: 'metal',
    variant,
    toughness,
  });
}
