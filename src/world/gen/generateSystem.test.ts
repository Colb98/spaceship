import { describe, expect, it } from 'vitest';

import { World } from '@/gameplay/World';

import { generateSystem } from './generateSystem';
import {
  MAX_OBSTACLE_RADIUS,
  MAX_OBSTACLES,
  MAX_PLANET_RADIUS,
  MAX_PLANETS,
  MIN_PLANET_RADIUS,
  MIN_PLANETS,
  OBSTACLE_VARIANTS,
  OUTER_RADIUS,
  PLAY_RADIUS,
  START_CLEARANCE,
  STATION_CLEARANCE,
} from './limits';
import { populateWorld } from './populateWorld';
import { SYSTEM_SPECS, systemSpec } from './systems';
import type { PlanetDescription, SystemDescription, Vec3 } from './types';
import { angleBetween, distance, length, normalize } from './vec';

const SEEDS = Array.from({ length: 24 }, (_, i) => `seed-${String(i)}`);

function reach(planet: PlanetDescription): number {
  return planet.radius * (planet.rings?.outer ?? 1);
}

/** Everything that makes a system unplayable or ugly, in words. */
function problemsOf(system: SystemDescription): string[] {
  const problems: string[] = [];
  const { planets, stations, obstacles, star, start } = system;
  if (planets.length < MIN_PLANETS || planets.length > MAX_PLANETS) {
    problems.push(`${String(planets.length)} planets`);
  }
  const stars = star.companion ? [star, star.companion] : [star];
  for (const [i, planet] of planets.entries()) {
    if (planet.radius < MIN_PLANET_RADIUS || planet.radius > MAX_PLANET_RADIUS) {
      problems.push(`${planet.id} has radius ${String(planet.radius)}`);
    }
    if (length(planet.position) + planet.radius > OUTER_RADIUS) {
      problems.push(`${planet.id} is too far out`);
    }
    for (const other of planets.slice(i + 1)) {
      const isMoon = other.parentId === planet.id;
      const room = isMoon ? reach(planet) + other.radius : planet.radius + other.radius;
      if (distance(planet.position, other.position) < room) {
        problems.push(`${planet.id} overlaps ${other.id}`);
      }
    }
    for (const sun of stars) {
      if (distance(planet.position, sun.position) < planet.radius + sun.radius) {
        problems.push(`${planet.id} is inside the star`);
      }
      const away = length(planet.position);
      const covered = Math.asin(planet.radius / away) + Math.asin(sun.radius / sun.distance);
      if (angleBetween(normalize(planet.position), sun.direction) < covered) {
        problems.push(`${planet.id} hides the star from the start point`);
      }
    }
  }
  const isBlocked = (point: Vec3, clearance: number): boolean =>
    planets.some((planet) => distance(point, planet.position) < planet.radius + clearance) ||
    obstacles.some((rock) => distance(point, rock.position) < rock.radius + clearance - 0.01);
  if (isBlocked(start.position, START_CLEARANCE)) problems.push('start point is blocked');
  if (stations.length < 2) problems.push('fewer than two stations');
  for (const site of stations) {
    if (isBlocked(site.position, STATION_CLEARANCE)) problems.push(`${site.id} is blocked`);
    if (length(site.position) > PLAY_RADIUS) problems.push(`${site.id} is out of reach`);
  }
  if (obstacles.length > MAX_OBSTACLES) problems.push(`${String(obstacles.length)} obstacles`);
  if (obstacles.length < 1000) problems.push('the belts are empty');
  for (const rock of obstacles) {
    if (rock.radius > MAX_OBSTACLE_RADIUS) problems.push('an obstacle is too large');
    if (length(rock.position) > PLAY_RADIUS) problems.push('an obstacle is out of reach');
    if (rock.variant < 0 || rock.variant >= OBSTACLE_VARIANTS) problems.push('unknown variant');
    for (const planet of planets) {
      if (distance(rock.position, planet.position) < rock.radius + planet.radius) {
        problems.push(`an obstacle is inside ${planet.id}`);
      }
    }
  }
  return problems;
}

describe('generateSystem', () => {
  it('gives the same system for the same seed', () => {
    for (const spec of SYSTEM_SPECS) {
      expect(generateSystem(spec, 'same')).toEqual(generateSystem(spec, 'same'));
    }
  });

  it('gives different systems for different seeds', () => {
    const spec = systemSpec(1);
    const a = generateSystem(spec, 'a');
    const b = generateSystem(spec, 'b');
    expect(a.obstacles[0]).not.toEqual(b.obstacles[0]);
    expect(a.planets[0]?.position).not.toEqual(b.planets[0]?.position);
  });

  it.each(SYSTEM_SPECS)('$name is valid for many seeds', (spec) => {
    for (const seed of SEEDS) {
      expect(problemsOf(generateSystem(spec, seed)), seed).toEqual([]);
    }
  });

  it.each(SYSTEM_SPECS)('$name keeps the planets its chapter needs', (spec) => {
    for (const seed of SEEDS) {
      const kinds = generateSystem(spec, seed).planets.map(({ kind }) => kind);
      for (const { kind } of spec.planets) expect(kinds).toContain(kind);
      const hasRings = spec.planets.some(({ rings }) => rings);
      if (hasRings) {
        expect(generateSystem(spec, seed).belts.length).toBe(spec.belts.length);
      }
    }
  });

  it('has one spec for each chapter', () => {
    expect(SYSTEM_SPECS.map(({ chapter }) => chapter)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(new Set(SYSTEM_SPECS.map(({ id }) => id)).size).toBe(10);
  });

  it('keeps obstacles apart', () => {
    const { obstacles } = generateSystem(systemSpec(2), 'apart');
    const near = obstacles.slice(0, 400);
    for (const [i, a] of near.entries()) {
      for (const b of near.slice(i + 1)) {
        expect(distance(a.position, b.position)).toBeGreaterThan(a.radius + b.radius);
      }
    }
  });
});

describe('populateWorld', () => {
  it('makes every planet, star and obstacle solid', () => {
    const system = generateSystem(systemSpec(8), 'solid');
    const world = new World('solid');
    populateWorld(world, system);
    expect(world.bodies.length).toBe(system.planets.length + 2);
    expect(world.obstacles.all.size).toBe(system.obstacles.length);
    const planet = system.planets[0];
    const body = world.bodies[0];
    expect(body?.radius).toBe(planet?.radius);
    expect(body?.position.x).toBe(planet?.position.x);
  });
});
