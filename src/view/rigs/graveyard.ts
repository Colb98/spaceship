import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { BlackBox } from '@/gameplay/BlackBox';
import { Collector, Ring, SentryGun, Turbine } from '@/gameplay/Derelict';
import { Gatherer } from '@/gameplay/enemies/Gatherer';
import { Husk, Revenant, RevenantDecoy, ScrapHeap } from '@/gameplay/enemies/Revenant';
import { Scavenger } from '@/gameplay/enemies/Scavenger';
import type { Entity } from '@/gameplay/Entity';
import { ReactorWreck } from '@/gameplay/HeatTrace';
import {
  clamp,
  damp,
  dampFactor,
  lookRotationToRef,
  rotateToRef,
  smoothstep,
} from '@/gameplay/mathUtils';
import { Prop } from '@/gameplay/Prop';
import type { World } from '@/gameplay/World';

import type { ModelInstance } from '../ModelLibrary';
import { pose, warm, works } from './pose';

/** Moves the models of chapter 6. Angles and parts are in docs/models.md. */
export function moveGraveyard(
  entity: Entity,
  model: ModelInstance,
  world: World,
  dt: number,
): void {
  if (entity instanceof Revenant) flyRevenant(entity, model, world, dt);
  else if (entity instanceof Husk) flyHusk(entity, model, world, dt);
  else if (entity instanceof RevenantDecoy) throwPicture(entity, model, world, dt);
  else if (entity instanceof ScrapHeap) stirHeap(entity, model, world, dt);
  else if (entity instanceof Scavenger) reachForLoot(entity, model, world, dt);
  else if (entity instanceof Gatherer) pickApart(entity, model, world, dt);
  else if (entity instanceof BlackBox) hangOnCable(entity, model, dt);
  else if (entity instanceof ReactorWreck) burnReactor(entity, model, world, dt);
  else if (entity instanceof Turbine) spinTurbine(entity, model, dt);
  else if (entity instanceof Ring) chargeGate(entity, model, world, dt);
  else if (entity instanceof Collector) spreadLeaves(entity, model, world, dt);
  else if (entity instanceof SentryGun) wakeGun(entity, model, world, dt);
  else if (entity instanceof Prop) movePart(entity, model, world);
}

// --- what a view remembers ------------------------------------------------------------------

/** Things the simulation has no use for: how long something has been there, how far it has turned. */
interface Memory {
  age: number;
  /** Seconds since his death, for the Revenant; charge for the gate; turn for the gun. */
  clock: number;
  /** 1 right after something happened, then dying away. */
  flash: number;
  /** Parts that were lost at least once. */
  readonly scars: Set<string>;
  /** Attitude that only the view gives to something that has none in the simulation. */
  readonly attitude: Quaternion;
  isPlaced: boolean;
}

const memories = new WeakMap<Entity, Memory>();

function recall(entity: Entity, dt: number): Memory {
  let memory = memories.get(entity);
  if (!memory) {
    memory = {
      age: 0,
      clock: 0,
      flash: 0,
      scars: new Set(),
      attitude: Quaternion.Identity(),
      isPlaced: false,
    };
    memories.set(entity, memory);
  }
  memory.age += dt;
  return memory;
}

/** Where a part rests, for parts that float away from their place. */
const places = new WeakMap<object, Vector3>();

/** Moves a part out of its place, in the space of the ship. */
function drift(model: ModelInstance, id: string, x: number, y: number, z: number): void {
  const node = model.parts.get(id)?.node;
  if (!node) return;
  let rest = places.get(node);
  if (!rest) places.set(node, (rest = node.position.clone()));
  node.position.set(rest.x + x, rest.y + y, rest.z + z);
}

/** Turns the whole model, on top of the attitude that the entity has. */
function turnRoot(model: ModelInstance, turn: Quaternion): void {
  model.root.rotationQuaternion?.multiplyInPlace(turn);
}

/** Uneven light, like a tube that is about to give up. 0 to 1. */
const flicker = (time: number, seed: number): number =>
  0.5 + 0.5 * Math.sin(time * 23 + seed) * Math.sin(time * 37 + seed * 1.7);

/**
 * Lines of light are thinner than a pixel from 200 m on, and these ships are dark among a thousand
 * dark wrecks. So their light grows with the distance to the player: 1 close by, `most` far away.
 */
function carry(entity: Entity, world: World, most: number): number {
  const { player } = world;
  if (!player) return 1;
  const gap = Vector3.Distance(player.position, entity.position);
  return 1 + (most - 1) * smoothstep(120, 480, gap);
}

// --- the Revenant ---------------------------------------------------------------------------

const REVENANT_PARTS = ['wing_l', 'wing_r', 'engine', 'claw'] as const;
/** Seconds after his death at which his body dissolves, shortly before he is somewhere else. */
const FADE = { from: 3.3, to: 4.5 } as const;

function flyRevenant(ace: Revenant, model: ModelInstance, world: World, dt: number): void {
  const memory = recall(ace, dt);
  const { mood, isGone } = ace;
  const { time } = world;

  if (isGone) memory.clock += dt;
  else if (memory.clock > 0) {
    // Back from the dead: he burns into the picture where he left it.
    memory.clock = 0;
    memory.flash = 1;
  }
  memory.flash = Math.max(0, memory.flash - dt / 1.4);
  const cloak = isGone ? 0.96 * smoothstep(FADE.from, FADE.to, memory.clock) : memory.flash * 0.9;

  for (const id of REVENANT_PARTS) {
    const isWhole = works(ace, id);
    if (!isWhole) memory.scars.add(id);
    // Rising repairs him without an event, so the state is what counts.
    model.parts.get(id)?.setVisible(isWhole);
    const patch = model.parts.get(`patch_${id}`);
    patch?.setVisible(isWhole && memory.scars.has(id));
    patch?.setDamage(0.5 * (1 - ace.parts.conditionOf(id)));
  }
  const jaw = model.parts.get('claw_jaw');
  jaw?.setVisible(works(ace, 'claw'));
  jaw?.setDamage(1 - ace.parts.conditionOf('claw'));
  // The canopy was cracked long before this fight.
  model.parts.get('canopy')?.setDamage(0.42 + 0.45 * (1 - ace.parts.conditionOf('hull')));

  // Dead he is dark, but for an ember where the pilot was.
  const calm = isGone ? 0 : mood === 'mend' ? 2.2 + 1.1 * Math.sin(time * 11) : 1;
  const weak = mood === 'reel' ? 0.15 + 1.1 * flicker(time, ace.id) : 1;
  const far = carry(ace, world, 3.4);
  const flare = 4 * memory.flash;
  for (const id of ['hull', 'engine', 'claw']) {
    warm(model, id, calm * weak * far + flare, dt, isGone ? 0.5 : 0.08);
  }
  const edge = mood === 'slash' ? 5 * Math.sqrt(far) : calm * weak * far;
  for (const id of ['wing_l', 'wing_r']) {
    // Slowly brighter while the corridor stands, and out in a moment.
    warm(model, id, edge + flare, dt, mood === 'slash' ? 0.45 : 0.15);
  }
  for (const id of REVENANT_PARTS) {
    const patch = model.parts.get(`patch_${id}`);
    patch?.setStripGlow(calm * weak * far + flare);
  }
  warm(
    model,
    'soul',
    isGone ? 0.25 + 0.15 * Math.sin(time * 2.1) : 1.2 * weak * far + flare,
    dt,
    0.4,
  );
  const pace = clamp(ace.velocity.length() / 230, 0.35, 1.7);
  model.parts.get('engine')?.setEngineGlow(isGone ? 0 : pace * weak);
  model.points.get('exhaust_tail')?.setEnabled(!isGone);
  if (cloak > 0 || memory.isPlaced) {
    for (const part of model.parts.values()) part.setCloak(cloak);
    memory.isPlaced = cloak > 0;
  }

  // The grab: it reaches for the wreck, tears at it, and gnaws on what it holds the rest of the time.
  const tug = Math.sin(time * 7) * Math.sin(time * 3.1);
  const reach = mood === 'mend' ? 0.34 + 0.2 * tug : mood === 'flee' ? 0.16 : isGone ? 0.3 : 0;
  pose(model, 'claw', mood === 'mend' ? 0.18 * Math.sin(time * 4.3) : 0, reach, 0, 0.16, dt);
  const bite =
    mood === 'mend' ? 0.35 + 0.35 * Math.sin(time * 9) : 0.05 + 0.05 * Math.sin(time * 2.3);
  const jawNode = jaw?.node;
  const claw = model.parts.get('claw')?.node;
  if (jawNode && claw) {
    // The jaw hangs on the arm, which is a part of its own: it goes where the arm takes it.
    let rest = places.get(jawNode);
    if (!rest) places.set(jawNode, (rest = jawNode.position.subtract(claw.position)));
    claw.rotationQuaternion ??= new Quaternion();
    rotateToRef(rest, claw.rotationQuaternion, jawNode.position).addInPlace(claw.position);
    jawNode.rotationQuaternion ??= new Quaternion();
    Quaternion.RotationAxisToRef(Vector3.RightReadOnly, isGone ? 0.7 : bite, turn);
    claw.rotationQuaternion.multiplyToRef(turn, jawNode.rotationQuaternion);
    const patch = model.parts.get('patch_claw')?.node;
    patch?.rotationQuaternion?.copyFrom(claw.rotationQuaternion);
  }

  if (isGone) {
    // A wreck again: it rolls on the way it was going.
    const t = memory.clock;
    Quaternion.RotationYawPitchRollToRef(0.12 * t, 0.2 * t, 0.42 * t, turn);
    turnRoot(model, turn);
  }
}

const HUSK_PIECES = {
  nose: { x: 0, y: 1.5, z: 9, swing: 1 },
  tail: { x: 0, y: -1, z: -9, swing: 1.3 },
  wing_r: { x: 9, y: -2, z: 1, swing: 1.6 },
  tip_l: { x: -8, y: 2, z: -2, swing: 2.4 },
} as const;

/** Five pieces in formation. They gather when it gets up, and work loose with every hit. */
function flyHusk(husk: Husk, model: ModelInstance, world: World, dt: number): void {
  const memory = recall(husk, dt);
  const apart = 1 - smoothstep(0, 1.3, memory.age);
  const damage = 1 - husk.parts.conditionOf('hull');
  const loose = 0.035 + 0.13 * damage;
  let i = husk.id;
  for (const [id, { x, y, z, swing }] of Object.entries(HUSK_PIECES)) {
    const t = world.time * (1.7 + (i % 3) * 0.4) + i * 2.1;
    const shake = loose * swing;
    const far = apart + 0.05 * damage;
    drift(
      model,
      id,
      x * far + shake * Math.sin(t),
      y * far + shake * Math.sin(t * 1.3),
      z * far + shake * Math.sin(t * 0.7),
    );
    const spin = apart * 2.2;
    pose(
      model,
      id,
      0.5 * shake * Math.sin(t * 0.9) + spin,
      0.4 * shake * Math.sin(t * 1.2),
      0.6 * shake * Math.sin(t) - spin,
      0.001,
      1,
    );
    model.parts.get(id)?.setDamage(damage);
    model.parts.get(id)?.setStripGlow(1);
    i++;
  }
  const pulse = 1 + 0.35 * Math.sin(world.time * 6 + husk.id);
  model.parts.get('soul')?.setStripGlow(pulse * carry(husk, world, 3) + 2.5 * apart);
  model.parts.get('tail')?.setEngineGlow(clamp(husk.velocity.length() / 180, 0.3, 1.5));
}

/** The picture opens out of the lens, shivers, and falls apart in its last second. */
const PICTURE_SECONDS = 6.5;

function throwPicture(decoy: RevenantDecoy, model: ModelInstance, world: World, dt: number): void {
  const memory = recall(decoy, dt);
  if (!memory.isPlaced) {
    // It shows him the way he was flying when he threw it.
    const ace = world.entities.find((entity) => entity instanceof Revenant);
    if (ace) memory.attitude.copyFrom(ace.rotation);
    memory.isPlaced = true;
  }
  model.root.rotationQuaternion?.copyFrom(memory.attitude);
  const ghost = model.parts.get('ghost');
  const { time } = world;
  if (ghost) {
    const size = smoothstep(0, 0.35, memory.age);
    ghost.node.scaling.setAll(0.03 + 0.97 * size);
    const end = smoothstep(PICTURE_SECONDS - 1.1, PICTURE_SECONDS, memory.age);
    // Now and then a frame is missing.
    const gap = Math.sin(time * 13 + decoy.id) * Math.sin(time * 4.7) > 0.72 ? 0.45 : 0;
    ghost.setCloak(clamp(0.14 + 0.12 * flicker(time, decoy.id) + gap + 0.8 * end, 0, 0.96));
    ghost.setStripGlow(0.62 * (1 - 0.5 * end));
  }
  pose(model, 'lens', time * 2.4, 0, 0, 0.001, 1);
  model.parts.get('lens')?.setStripGlow(1 + 0.4 * flicker(time, decoy.id + 3));
}

/** An ember where a pilot sat. It flares up while he takes what he needs. */
function stirHeap(heap: ScrapHeap, model: ModelInstance, world: World, dt: number): void {
  const ace = world.entities.find((entity) => entity instanceof Revenant);
  const isWanted = ace instanceof Revenant && ace.goal === heap;
  const isRobbed = isWanted && ace.mood === 'mend';
  const { time } = world;
  const glow = isRobbed
    ? 3.4 + 1.6 * Math.sin(time * 11)
    : isWanted
      ? 1.6 + 0.8 * Math.sin(time * 6)
      : 0.45 + 0.2 * Math.sin(time * 0.8 + heap.id);
  warm(model, 'soul', glow, dt, 0.12);
  model.parts.get('soul')?.setDamage(0.6 * (1 - heap.parts.conditionOf('hull')));
  if (!isRobbed) return;
  const pull = 0.012 * Math.sin(time * 31) + 0.02 * Math.sin(time * 9);
  Quaternion.RotationYawPitchRollToRef(pull, pull * 0.7, -pull, turn);
  turnRoot(model, turn);
}

// --- thieves and loot -----------------------------------------------------------------------

const GRASP = { folded: -0.12, ready: 0.62, holding: 0.08 } as const;

/** Claws that tear at a buoy or a station by turns, and fold up as soon as it has to run. */
function pickApart(thief: Gatherer, model: ModelInstance, world: World, dt: number): void {
  const beat = world.time * 5.2 + thief.id * 1.7;
  const isBusy = thief.isGathering;
  const right = isBusy ? 0.34 + 0.34 * Math.sin(beat) : GRASP.folded;
  const left = isBusy ? 0.34 + 0.34 * Math.sin(beat + 2.4) : GRASP.folded;
  pose(model, 'claw_r', right, 0.1 * right, 0, 0.06, dt);
  pose(model, 'claw_l', -left, 0.1 * left, 0, 0.06, dt);
  const glow = carry(thief, world, 2.4);
  for (const id of ['hull', 'engine', 'claw_l', 'claw_r']) model.parts.get(id)?.setStripGlow(glow);
}

function reachForLoot(thief: Scavenger, model: ModelInstance, world: World, dt: number): void {
  const box = world.entities.find((entity) => entity instanceof BlackBox);
  const gap = box ? Vector3.Distance(box.position, thief.position) : Infinity;
  const isHungry = box instanceof BlackBox && !box.isHeld && !thief.hasLoot;
  const open = thief.hasLoot
    ? GRASP.holding
    : isHungry && gap < 170
      ? GRASP.ready
      : GRASP.folded + 0.05 * Math.sin(world.time * 2 + thief.id);
  // Fingers that cannot keep still once there is something to take.
  const itch = isHungry && gap < 170 ? 0.07 * Math.sin(world.time * 13 + thief.id) : 0;
  pose(model, 'claw_r', open + itch, 0.1 * open, 0, 0.12, dt);
  pose(model, 'claw_l', -open + itch, 0.1 * open, 0, 0.12, dt);
  const glow = carry(thief, world, 2.4);
  for (const id of ['hull', 'engine', 'claw_l', 'claw_r']) model.parts.get(id)?.setStripGlow(glow);
  const engine = model.parts.get('engine');
  engine?.setEngineGlow(
    works(thief, 'engine') ? clamp(thief.velocity.length() / 190, 0.4, 1.7) : 0,
  );
}

/** The box hangs on its eye bolt, so that end looks up the cable. */
function hangOnCable(box: BlackBox, model: ModelInstance, dt: number): void {
  const memory = recall(box, dt);
  const { carrier } = box;
  if (carrier) {
    carrier.position.subtractToRef(box.position, way).normalize();
    Quaternion.FromUnitVectorsToRef(Vector3.UpReadOnly, way, goal);
    Quaternion.SlerpToRef(memory.attitude, goal, dampFactor(0.14, dt), memory.attitude);
  } else if (!box.isHeld) {
    Quaternion.RotationYawPitchRollToRef(0.25 * dt, 0.1 * dt, 0, turn);
    memory.attitude.multiplyInPlace(turn).normalize();
  }
  model.root.rotationQuaternion?.copyFrom(memory.attitude);
}

/** Small things without a class of their own: clamps, fuel cells. */
function movePart(prop: Prop, model: ModelInstance, world: World): void {
  if (prop.kind === 'prop_clamp') strainClamp(prop, model, world);
  else if (prop.kind === 'prop_fuel_cell') {
    // It tumbles, so that one of its four gauges always comes round.
    Quaternion.RotationYawPitchRollToRef(prop.id * 1.3 + world.time * 0.09, 0.4, 0.25, turn);
    turnRoot(model, turn);
    model.parts.get('gauge')?.setStripGlow(1.1 + 0.35 * Math.sin(world.time * 1.6 + prop.id));
  }
}

/** Radius of the clamp as it was modelled. */
const CLAMP_RADIUS = 7;
/** Longest strut between a clamp and the box it holds. */
const STRUT_REACH = 26;

/** Turns it towards what it holds, and lets the jaws give way with the damage. */
function strainClamp(prop: Prop, model: ModelInstance, world: World): void {
  const memory = recall(prop, 0);
  if (!memory.isPlaced) {
    memory.isPlaced = true;
    memory.clock = holdOn(prop, world, memory.attitude) ? 1 : 0;
  }
  model.root.scaling.setAll(prop.boundingRadius / CLAMP_RADIUS);
  model.root.rotationQuaternion?.copyFrom(memory.attitude);
  model.parts.get('tether')?.setVisible(memory.clock > 0);
  const damage = 1 - prop.parts.conditionOf('hull');
  const give = 0.75 * smoothstep(0.28, 1, damage);
  const creak = 0.02 * damage * Math.sin(world.time * 26 + prop.id);
  pose(model, 'jaw_r', give + creak, 0, 0.12 * give, 0.001, 1);
  pose(model, 'jaw_l', -0.7 * give + creak, 0, -0.1 * give, 0.001, 1);
  for (const id of ['jaw_r', 'jaw_l', 'tether']) model.parts.get(id)?.setDamage(damage);
}

/** Finds what a clamp has been put around. True for the black box, which needs the strut. */
function holdOn(prop: Prop, world: World, attitude: Quaternion): boolean {
  for (const entity of world.entities) {
    if (entity instanceof BlackBox && entity.isHeld) {
      entity.position.subtractToRef(prop.position, way);
      if (way.length() > STRUT_REACH) continue;
      const up =
        Math.abs(way.y) > 0.9 * way.length()
          ? Vector3.LeftHandedForwardReadOnly
          : Vector3.UpReadOnly;
      lookRotationToRef(way.normalize(), up, attitude);
      return true;
    }
    if (entity instanceof Collector && entity.jams.includes(prop)) {
      // It bites from the front over the joint between two leaves, across both of them.
      const side = Math.sign(
        prop.position
          .subtract(entity.position)
          .dot(rotateToRef(way.set(1, 0, 0), entity.rotation, way)),
      );
      way.set(side * Math.sin(LEAF.jammed), 0, -Math.cos(LEAF.jammed));
      axis.set(side * Math.cos(LEAF.jammed), 0, Math.sin(LEAF.jammed));
      lookRotationToRef(way, axis, turn);
      entity.rotation.multiplyToRef(turn, attitude);
      return false;
    }
  }
  return false;
}

// --- machines without power -----------------------------------------------------------------

const SHELLS = ['shell_1', 'shell_2', 'shell_3', 'shell_4', 'shell_5'] as const;

/** Cold it breathes like an ember. Hit, the shield opens like a flower and the fire comes out. */
function burnReactor(reactor: ReactorWreck, model: ModelInstance, world: World, dt: number): void {
  const { burnLeft, isBurning } = reactor;
  const { time } = world;
  const memory = recall(reactor, dt);
  // The last second and a half are the red warning: by then everything has given way.
  const last = isBurning ? smoothstep(3.2, 1.2, burnLeft) : 0;
  memory.flash = damp(memory.flash, isBurning ? 0.55 + 0.45 * last : 0, 0.3, dt);
  const shake = isBurning ? 0.015 + 0.03 * last : 0;
  for (const [i, id] of SHELLS.entries()) {
    const node = model.parts.get(id)?.node;
    if (!node) continue;
    // Each petal turns about its foot at the lower pole, straight away from the axis.
    axis.set(node.position.z, 0, -node.position.x).normalize();
    const angle = memory.flash * (0.5 + 0.09 * i) + shake * Math.sin(time * (31 + i * 5));
    node.rotationQuaternion ??= new Quaternion();
    Quaternion.RotationAxisToRef(axis, angle, node.rotationQuaternion);
  }
  const rage = 0.85 + 0.15 * Math.sin(time * 31) * Math.sin(time * 17);
  warm(
    model,
    'core',
    isBurning ? 4 * rage : 0.5 + 0.18 * Math.sin(time * 1.1 + reactor.id),
    dt,
    0.12,
  );
  const flare = model.parts.get('flare');
  flare?.setVisible(isBurning);
  flare?.setEngineGlow((1.3 + 1.2 * last) * rage * memory.flash);
  flare?.node.scaling.setAll(1 + 0.22 * memory.flash * rage + 0.35 * last);
}

function spinTurbine(turbine: Turbine, model: ModelInstance, dt: number): void {
  const wheel = model.parts.get('wheel')?.node;
  if (wheel) {
    wheel.rotationQuaternion ??= new Quaternion();
    Quaternion.RotationAxisToRef(
      Vector3.LeftHandedForwardReadOnly,
      turbine.angle,
      wheel.rotationQuaternion,
    );
  }
  // The generator feeds its own lamps: they tell the pilot what the last pass has brought.
  warm(model, 'wheel', 0.1 + 1.15 * turbine.spin, dt, 0.2);
  warm(model, 'stator', 0.04 + 1.1 * turbine.spin ** 1.5, dt, 0.35);
}

/** The rules of the gate in 6-3, which nobody but its lamps shows: range, fuel, seconds. */
const GATE = { range: 120, near: 900, fuel: 60, seconds: 18 } as const;
const ARMS = 8;
const ARCS = 6;

function chargeGate(gate: Ring, model: ModelInstance, world: World, dt: number): void {
  if (gate.kind !== 'prop_jump_gate') return;
  const memory = recall(gate, dt);
  const { player } = world;
  const { time } = world;
  const gap = player?.isAlive ? Vector3.Distance(player.position, gate.position) : Infinity;
  const isFed = player !== null && (player.flight.fuel >= GATE.fuel || memory.clock > 0);
  if (gap > GATE.range) memory.clock = Math.max(0, memory.clock - 0.5 * dt);
  else if (isFed) memory.clock = Math.min(GATE.seconds, memory.clock + dt);
  const charge = memory.clock / GATE.seconds;
  // It wakes up when a ship comes near, and holds its arms out to it once it charges.
  const wake = gap < GATE.near ? 0.3 : 0;
  memory.flash = damp(memory.flash, Math.max(wake, smoothstep(0, 0.2, charge)), 0.9, dt);
  for (let i = 1; i <= ARMS; i++) {
    const id = `vane_${String(i)}`;
    const node = model.parts.get(id)?.node;
    if (!node) continue;
    axis.set(-node.position.y, node.position.x, 0).normalize();
    // One after the other, like fingers.
    const open = clamp(memory.flash * 1.5 - 0.06 * i, 0, 1);
    node.rotationQuaternion ??= new Quaternion();
    Quaternion.RotationAxisToRef(axis, 1.75 * smoothstep(0, 1, open), node.rotationQuaternion);
    warm(model, id, 0.15 + 0.5 * wake + 2 * charge, dt, 0.3);
  }
  for (let i = 1; i <= ARCS; i++) {
    // Waiting, a light runs around it; charging, the arcs fill up one by one.
    const chase = Math.max(0, Math.cos(time * 1.3 - (i / ARCS) * 2 * Math.PI)) ** 4;
    const lit = clamp(charge * ARCS - (i - 1), 0, 1);
    const wait = (gap < GATE.near ? 0.55 : 0.4) + 0.9 * chase;
    warm(model, `arc_${String(i)}`, Math.max(wait * (1 - lit), 1.7 * lit), dt, 0.12);
  }
}

/** Radians by which the leaves of a collector are folded forward. */
const LEAF = { jammed: 0.72, folded: 1.28 } as const;
const LEAVES = [
  // Those next to the wreckage of `Collector.jam` stand half open around it.
  { id: 'vane_l1', side: -1, rest: LEAF.jammed },
  { id: 'vane_r1', side: 1, rest: LEAF.folded },
  { id: 'vane_l2', side: -1, rest: LEAF.jammed },
  { id: 'vane_r2', side: 1, rest: LEAF.folded },
  { id: 'vane_l3', side: -1, rest: LEAF.folded },
  { id: 'vane_r3', side: 1, rest: LEAF.jammed },
  { id: 'vane_l4', side: -1, rest: LEAF.folded },
  { id: 'vane_r4', side: 1, rest: LEAF.jammed },
] as const;

function spreadLeaves(collector: Collector, model: ModelInstance, world: World, dt: number): void {
  const memory = recall(collector, dt);
  const { openness, charge } = collector;
  if (charge > memory.clock) memory.flash = 1;
  memory.clock = charge;
  memory.flash = Math.max(0, memory.flash - dt / 2.2);
  for (const [i, { id, side, rest }] of LEAVES.entries()) {
    const open = smoothstep(0, 1, clamp(openness * 1.35 - 0.05 * i, 0, 1));
    pose(model, id, -side * rest * (1 - open), 0, 0, 0.05, dt);
    // Leaf after leaf fills with light, from the top down.
    const lit = clamp(charge * LEAVES.length - i, 0, 1);
    const hum = 0.06 * Math.sin(world.time * 5 + i);
    warm(model, id, 0.03 * openness + lit * (0.85 + hum) + 1.6 * memory.flash, dt, 0.25);
  }
  warm(model, 'charge', 0.08 * openness + 1.2 * charge + memory.flash, dt, 0.25);
}

function wakeGun(gun: SentryGun, model: ModelInstance, world: World, dt: number): void {
  const memory = recall(gun, dt);
  if (gun.isActive) memory.clock += dt;
  // Old tubes: they stutter for a second before they stay on.
  const isOn = gun.isActive && (memory.clock > 1.2 || flicker(world.time, gun.id) > 0.55);
  warm(model, 'lights', isOn ? 1 : 0, dt, 0.04);
  const isFiring =
    gun.isActive &&
    world.projectiles.pool.some(
      (shot) => shot.isActive && shot.ownerId === gun.id && shot.age < 0.3,
    );
  memory.flash = damp(
    memory.flash,
    isFiring ? 24 : gun.isActive ? 1.2 : 0,
    isFiring ? 0.15 : 0.7,
    dt,
  );
  const barrels = model.parts.get('barrels')?.node;
  if (!barrels) return;
  barrels.rotationQuaternion ??= new Quaternion();
  Quaternion.RotationAxisToRef(Vector3.LeftHandedForwardReadOnly, memory.flash * dt, turn);
  barrels.rotationQuaternion.multiplyInPlace(turn).normalize();
}

const way = new Vector3();
const axis = new Vector3();
const turn = new Quaternion();
const goal = new Quaternion();
