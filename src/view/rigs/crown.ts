import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { AdriftShip, BurningTank } from '@/gameplay/AdriftShip';
import { CLAMP_IDS, CrownAnchor } from '@/gameplay/enemies/CrownAnchor';
import { Eclipse, GENERATOR_IDS } from '@/gameplay/enemies/Eclipse';
import { EclipseHulk } from '@/gameplay/enemies/EclipseHulk';
import type { Entity } from '@/gameplay/Entity';
import { clamp, damp, smoothstep } from '@/gameplay/mathUtils';
import type { World } from '@/gameplay/World';

import type { ModelInstance, ModelPart } from '../ModelLibrary';
import { pose, warm, works } from './pose';

/** Moves the models of chapter 10. Angles and parts are in docs/models.md. */
export function moveCrown(entity: Entity, model: ModelInstance, world: World, dt: number): void {
  if (entity instanceof Eclipse) moveEclipse(entity, model, world, dt);
  else if (entity instanceof EclipseHulk) moveHulk(entity, model, dt);
  else if (entity instanceof CrownAnchor) strainAnchor(entity, model, world, dt);
  else if (entity instanceof BurningTank) heatTank(entity, model, world, dt);
}

// --- what the rig and the effects share -------------------------------------------------------

/** How far the show of her main gun has come. The effects around her follow the same numbers. */
export interface EclipseMood {
  /** Light that has run in from the rim to the eye, 0 to 1. */
  drunk: number;
  /** 1 right after a shot, dying away. */
  recoil: number;
  /** Buds of the generators: 0 shut, 1 open. */
  bloom: number;
  /** How far the iris of the eye stands open. */
  iris: number;
  /** Seconds since each shell broke loose, or -1 while it holds, and where it hung until then. */
  readonly falls: number[];
  readonly places: Vector3[];
  /** Turns of the rings around the heart. */
  orbit: number;
}

const moods = new WeakMap<Entity, EclipseMood>();

export function moodOf(entity: Entity): EclipseMood {
  let mood = moods.get(entity);
  if (!mood) {
    mood = {
      drunk: 0,
      recoil: 0,
      bloom: 0,
      iris: 0,
      falls: GENERATOR_IDS.map(() => -1),
      places: GENERATOR_IDS.map(() => new Vector3()),
      orbit: 0,
    };
    moods.set(entity, mood);
  }
  return mood;
}

/** Angle of a generator and its shell around her axis, as in the simulation. */
export const segmentAngle = (index: number): number => ((30 + 60 * index) * Math.PI) / 180;

// --- Eclipse ------------------------------------------------------------------------------------

/**
 * Parts in the order in which their windows go out: the gun draws the light from the stern to the
 * rim. It comes back the other way.
 */
const BLACKOUT: readonly (readonly [test: RegExp, order: number])[] = [
  [/^pod_/, 0],
  [/^spine_/, 0.08],
  [/^hull$/, 0.2],
  [/^stern_/, 0.36],
  [/^shell_/, 0.58],
  [/^back_/, 0.78],
  [/^(arm|rays|guard)_/, 0.86],
  [/^corona$/, 1],
];
const orders = new Map<string, number | null>();

function orderOf(name: string): number | null {
  let order = orders.get(name);
  if (order === undefined) {
    order = BLACKOUT.find(([test]) => test.test(name))?.[1] ?? null;
    orders.set(name, order);
  }
  return order;
}

const CHANNELS = ['channel_1', 'channel_2', 'channel_3', 'channel_4'] as const;
const PETALS = ['a', 'b', 'c', 'd'] as const;
const IRIS_BLADES = 8;
/** Radians that open a petal of a bud, and a blade of the eye. */
const PETAL_TURN = 1.32;
const BLADE_TURN = 0.84;
/** Metres around her eye within which a beam comes from it. */
const EYE_REACH = 8;
/** The way an arm grows out of the disc: out from the axis, and a little to the stern. */
const STEM = { out: 0.958, back: -0.287 } as const;

/** A shell first swings open about its front edge, then tears off, tumbles away, and is ash. */
const FALL = { hinge: 1.5, dissolve: 8.5, end: 11.5, swing: 0.95 } as const;

function moveEclipse(eclipse: Eclipse, model: ModelInstance, world: World, dt: number): void {
  const mood = moodOf(eclipse);
  const { time } = world;
  const { darkness } = eclipse;

  // The next beam from her eye: how much of its light has already arrived there.
  let charge = 0;
  let isAiming = false;
  for (const { ownerId, shape, startsAt, landsAt } of world.telegraphs.active) {
    if (ownerId !== eclipse.id || shape.kind !== 'beam') continue;
    if (Vector3.Distance(shape.origin, eclipse.muzzle) > EYE_REACH * 4) continue;
    isAiming = true;
    if (!eclipse.isBare) continue;
    charge = Math.max(charge, clamp((time - startsAt) / Math.max(landsAt - startsAt, 0.1), 0, 1));
  }
  if (charge < mood.drunk - 0.3) mood.recoil = 1;
  mood.recoil = Math.max(0, mood.recoil - dt / 0.5);
  mood.drunk = damp(mood.drunk, charge, charge > mood.drunk ? 0.05 : 0.22, dt);
  mood.bloom = damp(mood.bloom, eclipse.isBare ? 1 : 0, eclipse.isBare ? 0.28 : 0.4, dt);
  mood.iris = damp(mood.iris, isAiming ? 1 : 0, isAiming ? 0.22 : 0.5, dt);

  for (const part of model.parts.values()) {
    const order = orderOf(part.name);
    if (order === null) continue;
    const lit = 1 - smoothstep(order * 0.62, order * 0.62 + 0.38, darkness);
    part.setStripGlow(order === 1 ? 1.7 * lit : lit);
  }

  // Waves of light run in from the rim, one ring of lines after the other.
  for (const [i, id] of CHANNELS.entries()) {
    const here = smoothstep(i * 0.17, i * 0.17 + 0.22, mood.drunk);
    const wave = 0.62 + 0.38 * Math.sin(time * 13 + i * 1.5);
    const glow = here * wave * (1.1 + 1.5 * mood.drunk) + 2.2 * mood.recoil;
    const channel = model.parts.get(id);
    channel?.setStripGlow(glow);
    // Dark glass still shines a little. The face has to be black.
    channel?.setVisible(glow > 0.01);
  }
  model.parts
    .get('eye')
    ?.setEngineGlow(0.12 + 0.5 * mood.iris + 3.4 * mood.drunk ** 3 + 3 * mood.recoil);
  for (let i = 1; i <= IRIS_BLADES; i++) {
    // A last breath before the shot: the blades close in again and fly open.
    const open = mood.iris * (1 - 0.35 * smoothstep(0.55, 0.9, mood.drunk) + 0.35 * mood.recoil);
    pose(model, `iris_${String(i)}`, 0, 0, -BLADE_TURN * clamp(open, 0, 1), 0.02, dt);
  }

  for (const [i, id] of GENERATOR_IDS.entries()) bloomBud(eclipse, model, mood, i, id, time, dt);
  for (let i = 0; i < GENERATOR_IDS.length; i++) dropShell(eclipse, model, mood, i, dt);

  // The orrery: calm while she is whole, faster once her heart lies open, nearly still in the dark.
  const isOpen = eclipse.phase >= 3;
  mood.orbit += dt * (isOpen ? 0.9 : 0.26) * (1 - 0.8 * darkness);
  turnOrbits(model, mood.orbit);
  // Only the ground of the fire: its face is drawn by the corona, at the scale of a star.
  warm(model, 'core', (isOpen ? 0.3 : 0.22) * (1 - 0.72 * darkness), dt, 0.12);
}

/** Four petals around the orb. Shut it is a point of her crown, open a flower of light. */
function bloomBud(
  eclipse: Eclipse,
  model: ModelInstance,
  mood: EclipseMood,
  index: number,
  id: string,
  time: number,
  dt: number,
): void {
  const isWhole = works(eclipse, id);
  const orb = model.parts.get(id);
  const damage = 1 - eclipse.parts.conditionOf(id);
  if (orb && isWhole) {
    const shiver = damage * 0.8 * Math.sin(time * 31 + index);
    orb.setStripGlow(1.1 + 4.4 * mood.bloom + shiver);
  }
  const angle = segmentAngle(index);
  stem.set(Math.sin(angle) * STEM.out, Math.cos(angle) * STEM.out, STEM.back);
  // Shuts later than its neighbours, one after the other around the rim.
  const open = clamp(mood.bloom * 1.25 - (index % 3) * 0.08, 0, 1);
  for (const [j, letter] of PETALS.entries()) {
    const petal = model.parts.get(`guard_${String(index + 1)}_${letter}`);
    if (!petal) continue;
    petal.setVisible(isWhole);
    if (!isWhole) continue;
    petal.setDamage(damp(petal.damage, damage * 0.6, 0.2, dt));
    // Away from the stem, about the hinge at its foot.
    petalWay(stem, (j * Math.PI) / 2, side);
    Vector3.CrossToRef(stem, side, hinge);
    petal.node.rotationQuaternion ??= new Quaternion();
    Quaternion.RotationAxisToRef(
      hinge.normalize(),
      PETAL_TURN * open,
      petal.node.rotationQuaternion,
    );
  }
}

/**
 * Direction out of an axis at a turn about it. A turn of 0 is as close to the bow as the axis
 * allows: the frame of `shipkit.look`, in which the scripts place petals and fingers.
 */
function petalWay(axis: Vector3, turn: number, result: Vector3): Vector3 {
  Vector3.CrossToRef(Vector3.LeftHandedForwardReadOnly, axis, across);
  across.normalize();
  Vector3.CrossToRef(axis, across, ahead);
  result.copyFrom(across).scaleInPlace(-Math.sin(turn));
  return result.addInPlace(ahead.scaleInPlace(Math.cos(turn)));
}

/** Where a point of a shell has gone since the shell broke loose, in the space of the ship. */
export function onFallingShellToRef(
  { falls, places }: EclipseMood,
  index: number,
  point: Vector3,
  result: Vector3,
): Vector3 {
  const rest = places[index];
  const age = falls[index] ?? -1;
  if (!rest || age < 0) return result.copyFrom(point);
  shellPoseToRef(age, index, rest, moved, tilt);
  point.subtractToRef(rest, result);
  rotate(result, tilt, result);
  return result.addInPlace(rest).addInPlace(moved);
}

/** Pose of a shell: how far it has moved from its place, and its turn. */
function shellPoseToRef(
  age: number,
  index: number,
  rest: Vector3,
  move: Vector3,
  turn: Quaternion,
): void {
  const angle = segmentAngle(index);
  out.set(Math.sin(angle), Math.cos(angle), 0);
  Vector3.CrossToRef(Vector3.LeftHandedForwardReadOnly, out, side);
  const swung = FALL.swing * smoothstep(0, FALL.hinge, age) ** 1.4;
  const free = Math.max(0, age - FALL.hinge * 0.75);
  const tumble = swung + free * 0.11 + free * free * 0.006;
  // Forward edge up, stern edge out: like the petal of a flower.
  Quaternion.RotationAxisToRef(side, -tumble, turn);
  Quaternion.RotationAxisToRef(out, free * free * 0.004 * (index % 2 === 0 ? 1 : -1), spin);
  turn.multiplyInPlace(spin);
  // While it swings, the front edge stays where it is.
  lever.copyFrom(rest).subtractInPlace(front.copyFrom(out).scaleInPlace(118).addInPlace(BOW));
  rotate(lever, turn, move).addInPlace(front).subtractInPlace(rest);
  out.scaleToRef(free * 13 + free * free * 1.1, lever);
  move.addInPlace(lever);
  move.z -= free * 7;
}

function dropShell(
  eclipse: Eclipse,
  model: ModelInstance,
  mood: EclipseMood,
  index: number,
  dt: number,
): void {
  const shell = model.parts.get(`shell_${String(index + 1)}`);
  if (!shell) return;
  const before = mood.falls[index] ?? -1;
  if (before < 0) {
    if (!eclipse.isSegmentGone(index)) return;
    mood.places[index]?.copyFrom(shell.node.position);
  }
  const age = before < 0 ? 0 : before + dt;
  mood.falls[index] = age;
  const rest = mood.places[index];
  if (!rest || age > FALL.end) {
    shell.setVisible(false);
    return;
  }
  shell.node.rotationQuaternion ??= new Quaternion();
  shellPoseToRef(age, index, rest, moved, shell.node.rotationQuaternion);
  shell.node.position.copyFrom(rest).addInPlace(moved);
  shell.setDamage(0.3 + 0.55 * smoothstep(0, 5, age));
  // Its windows go out in fits.
  const fits = 0.5 + 0.5 * Math.sin(age * 21) * Math.sin(age * 34 + index);
  shell.setStripGlow(Math.max(0, 1 - age / 2.6) * fits);
  if (age > FALL.dissolve) shell.setCloak(smoothstep(FALL.dissolve, FALL.end, age));
}

function turnOrbits(model: ModelInstance, orbit: number): void {
  pose(model, 'orbit_1', orbit, 0.42, 0, 0.001, 1);
  pose(model, 'orbit_2', 0.9, orbit * 1.37, 0, 0.001, 1);
  pose(model, 'orbit_3', -orbit * 1.8, 1.1, orbit * 0.6, 0.001, 1);
}

// --- her wreck ------------------------------------------------------------------------------------

/** Where the pieces of the wreck hung before they came loose. */
const rests = new WeakMap<ModelPart, Vector3>();

/** Seconds of her own time after her death. */
interface Decay {
  age: number;
}
const decays = new WeakMap<Entity, Decay>();
/** Up to `blaze` light bursts through the cracks, then all of it falls back into her heart. */
export const HULK_TIMES = { shows: 0.32, blaze: 1.25, dark: 1.5, burst: 1.66 } as const;

/** Her own clock, which runs down with her. */
export function decayOf(entity: Entity): Decay {
  let decay = decays.get(entity);
  if (!decay) decays.set(entity, (decay = { age: 0 }));
  return decay;
}

function moveHulk(hulk: EclipseHulk, model: ModelInstance, dt: number): void {
  const decay = decayOf(hulk);
  decay.age += dt * hulk.pace;
  const { age } = decay;
  const isShown = age >= HULK_TIMES.shows;
  const blaze =
    smoothstep(HULK_TIMES.shows, HULK_TIMES.blaze, age) *
    (1 - smoothstep(HULK_TIMES.blaze, HULK_TIMES.dark, age));
  const loose = Math.max(0, age - HULK_TIMES.dark);
  for (const part of model.parts.values()) {
    part.setVisible(isShown);
    const isGlow = part.name.startsWith('cracks_');
    part.setDamage(isGlow || part.name === 'core' ? 0 : WRECKED);
    if (isGlow) {
      const ember = 0.55 + 0.25 * Math.sin(age * 1.9) + 0.12 * Math.sin(age * 5.3);
      const cooled = Math.max(0.35, 1 - loose / 60);
      part.setStripGlow(9 * blaze + (age > HULK_TIMES.dark ? ember * cooled * 1.5 : 0));
    } else if (part.name === 'core') {
      // The last embers of a star, breathing as slowly as her time still allows.
      const breath = 0.32 + 0.16 * Math.sin(age * 1.9);
      part.setStripGlow(8 * blaze + breath * smoothstep(1.6, 3, age));
    } else
      part.setStripGlow(age < HULK_TIMES.dark ? 1.5 * blaze : 0.35 * flicker(age, part.radius));
    const way = SHARDS[part.name.replace('cracks_', 'shard_')];
    if (!way || loose <= 0) continue;
    // Pieces that nothing holds any more part from her, as slowly as her time allows.
    let rest = rests.get(part);
    if (!rest) rests.set(part, (rest = part.node.position.clone()));
    const gone = 14 * (1 - Math.exp(-loose / 2.2)) + loose * 1.05;
    part.node.position.set(rest.x + way.x * gone, rest.y + way.y * gone, rest.z + way.z * gone);
    const turned = loose * 0.011 + 0.05 * (1 - Math.exp(-loose / 3));
    Quaternion.RotationYawPitchRollToRef(way.y * turned, -way.x * turned, way.z * turned, spin);
    part.node.rotationQuaternion ??= new Quaternion();
    part.node.rotationQuaternion.copyFrom(spin);
  }
}

/** Burnt, with holes in the plates, but not so far that whole plates are gone. */
const WRECKED = 0.62;
/** Which way the pieces of the wreck drift, for each metre that the slowest one does. */
const SHARDS: Readonly<Record<string, Vector3>> = {
  shard_a: new Vector3(-0.75, 0.55, 0.9),
  shard_b: new Vector3(1.35, 0.35, 0.55),
  shard_c: new Vector3(0.25, -1.5, 1.1),
  tail: new Vector3(0.35, -0.3, -1.5),
  pod: new Vector3(1.9, 0.5, -0.4),
};

const flicker = (age: number, seed: number): number => {
  const beat = Math.sin(age * 9 + seed) * Math.sin(age * 14.3 + seed * 1.7);
  return beat > 0.35 ? 1 : 0.12;
};

// --- the crown anchor -------------------------------------------------------------------------------

const FINGERS = ['a', 'b', 'c', 'd'] as const;
/** Radians by which the fingers of a clamp open. */
const FINGER_TURN = 1.62;
const grips = new WeakMap<Entity, { open: number }>();

/** How far the clamps of an anchor stand open, 0 to 1. The effects follow it. */
export function gripOf(entity: Entity): { open: number } {
  let grip = grips.get(entity);
  if (!grip) grips.set(entity, (grip = { open: 0 }));
  return grip;
}

function strainAnchor(anchor: CrownAnchor, model: ModelInstance, world: World, dt: number): void {
  const grip = gripOf(anchor);
  const wanted = anchor.isStrained ? 1 : 0;
  // Torn open in a moment; it takes strength to close them again.
  grip.open = damp(grip.open, wanted, wanted > grip.open ? 0.12 : 0.55, dt);
  const { time } = world;
  const isDoomed = anchor.isCollapsing;
  const calm = anchor.isAsleep ? 0 : 0.5 + 0.18 * Math.sin(time * 1.3);
  const hum = isDoomed ? 3 + Math.sin(time * 27) : calm + 1.2 * grip.open;
  warm(model, 'hull', hum, dt, isDoomed ? 0.5 : 0.2);
  for (const part of model.parts.values()) {
    if (part.name.startsWith('span_')) part.setStripGlow(model.parts.get('hull')?.stripGlow ?? 0);
  }
  for (const [i, id] of CLAMP_IDS.entries()) {
    const isWhole = works(anchor, id);
    const damage = 1 - anchor.parts.conditionOf(id);
    // The closer to its end, the more it shakes.
    const tremble = grip.open * (0.02 + 0.06 * damage) * Math.sin(time * 43 + i * 2);
    const glow = anchor.isAsleep ? 0 : 0.12 + 4.2 * grip.open + damage * Math.sin(time * 19 + i);
    model.parts.get(id)?.setStripGlow(Math.max(0, glow));
    const angle = (i * 2 * Math.PI) / 3;
    // A hand that reaches in for the well.
    stem.set(-Math.sin(angle), -Math.cos(angle), 0);
    for (const [j, letter] of FINGERS.entries()) {
      const finger = model.parts.get(`finger_${String(i + 1)}_${letter}`);
      if (!finger) continue;
      finger.setVisible(isWhole);
      if (!isWhole) continue;
      finger.setDamage(damp(finger.damage, damage * 0.7, 0.2, dt));
      finger.setStripGlow(Math.max(0, glow));
      // On the diagonals, so that no finger covers the light from the front or from behind.
      petalWay(stem, ((j + 0.5) * Math.PI) / 2, side);
      Vector3.CrossToRef(stem, side, hinge);
      finger.node.rotationQuaternion ??= new Quaternion();
      Quaternion.RotationAxisToRef(
        hinge.normalize(),
        FINGER_TURN * grip.open + tremble,
        finger.node.rotationQuaternion,
      );
    }
  }
}

// --- the burning tank ---------------------------------------------------------------------------------

/** Fuse of the ship that a tank sits on, 0 far from the end to 1 at the end. */
export function heatOf(tank: BurningTank, world: World): number {
  for (const ship of world.entities) {
    if (!(ship instanceof AdriftShip) || ship.tank !== tank) continue;
    return clamp(1 - (ship.fuse ?? 0) / FUSE_SECONDS, 0, 1);
  }
  return 0.5;
}
/** From this many seconds on, one can see it coming. */
const FUSE_SECONDS = 60;

function heatTank(tank: BurningTank, model: ModelInstance, world: World, dt: number): void {
  const heat = heatOf(tank, world);
  const beat = 0.75 + 0.25 * Math.sin(world.time * (5 + 16 * heat * heat));
  warm(model, 'hull', (0.8 + 3.4 * heat) * beat, dt, 0.04);
}

// --- vectors ----------------------------------------------------------------------------------------

function rotate(v: Vector3, q: Quaternion, result: Vector3): Vector3 {
  return v.rotateByQuaternionToRef(q, result);
}

/** Front edge of the shells, along her axis. */
const BOW = new Vector3(0, 0, 48);
const stem = new Vector3();
const side = new Vector3();
const hinge = new Vector3();
const across = new Vector3();
const ahead = new Vector3();
const out = new Vector3();
const front = new Vector3();
const lever = new Vector3();
const moved = new Vector3();
const spin = new Quaternion();
const tilt = new Quaternion();
