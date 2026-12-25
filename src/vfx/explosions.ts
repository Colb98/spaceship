import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { SurfaceKind } from '@/contracts/surfaces';

import type { EffectKit } from './EffectKit';
import { FlipbookLayer } from './flipbooks';
import { GlowKind } from './Glows';
import { glitter, ichor } from './impacts';
import {
  burstingSparks,
  chunks,
  debrisKindOf,
  dust,
  flash,
  setScaled,
  sparkFan,
  surfaceColor,
  WARM,
} from './recipes';

export interface Blast {
  birth: number;
  position: Vector3;
  velocity: Vector3;
  /** Radius of what explodes, in metres. */
  size: number;
  surface: SurfaceKind;
  /** 0 to 1: leaves out debris and lingering smoke, for the small bursts of a chain. */
  richness?: number;
  /** The fire must fill exactly this size, because a warning announced it. */
  isExact?: boolean;
}

/** Hulls larger than this burn along their length before they burst. */
const CHAIN_SIZE = 14;
/** Hulls larger than this burst in several places, one after the other. */
const CLUSTER_SIZE = 20;
const LONGEST_CHAIN = 2.6;

/**
 * Seconds between the death of a hull and its main explosion. Small ships burst at once. The
 * view of a large ship should keep the hull visible for this long.
 */
export function chainSeconds(size: number): number {
  if (size < CHAIN_SIZE) return 0;
  return Math.min(LONGEST_CHAIN, 0.55 + 0.29 * Math.sqrt(size - CHAIN_SIZE + 1));
}

/** Larger fires burn longer: seconds that the fireball of a hull of this size lasts. */
export function fireSeconds(size: number): number {
  return 0.95 * Math.max(size, 0.5) ** 0.3;
}

/**
 * A complete explosion in staggered layers: flash and light, shock wave, rolling fireballs,
 * sparks, burning debris with smoke trails, and embers in the smoke that stays behind.
 */
export function emitExplosion(kit: EffectKit, wanted: Blast): void {
  const { surface } = wanted;
  // Kills usually happen far away, where life size would be a disappointment.
  // Large hulls are impressive enough as they are.
  const small = Math.min(1, Math.max(0, (30 - wanted.size) / 18));
  const gain = wanted.isExact ? 1 : Math.min(1.4, kit.gainAt(wanted.position) ** 0.4);
  const blast = { ...wanted, size: wanted.size * (1 + (gain - 1) * small) };
  if (surface === 'flesh') emitFleshBurst(kit, blast);
  else if (surface === 'crystal' || surface === 'ice') emitShatter(kit, blast);
  else emitFireball(kit, blast);
}

function emitFireball(kit: EffectKit, blast: Blast): void {
  const { rng, glows, puffs, lights } = kit;
  const { birth, position, velocity, size, richness = 1 } = blast;
  const seconds = fireSeconds(size);
  const root = Math.sqrt(size);

  const glare = size > 20 ? 2.6 : 3.4;
  flash(
    kit,
    birth,
    position,
    velocity,
    size * glare,
    FLASH,
    6,
    Math.min(0.17, 0.05 + 0.014 * root),
  );
  const glow = glows.spec;
  glow.kind = GlowKind.Soft;
  glow.position.copyFrom(position);
  glow.drift.copyFrom(velocity);
  glow.life = 0.75 * seconds;
  glow.startSize = size * 4.5;
  glow.endSize = size * 6;
  glow.fade = 1.8;
  setScaled(glow.tint, WARM, 0.26);
  glows.emit(birth);
  glow.kind = GlowKind.Shell;
  glow.life = 0.34 * seconds;
  glow.startSize = size * 0.8;
  glow.endSize = size * 6.5;
  glow.fade = 2;
  setScaled(glow.tint, HOT, 0.42 * richness);
  glows.emit(birth);
  glow.kind = GlowKind.Streak;
  glow.life = 0.16 + 0.03 * root;
  glow.startSize = size * 9;
  glow.endSize = size * 13;
  setScaled(glow.tint, FLASH, 0.9 * richness);
  glows.emit(birth);
  // In front of the fire, seen from the camera: inside of it the light would burn a hole into
  // the nearest hull and leave everything else dark.
  toEye.copyFrom(kit.frame.eye).subtractInPlace(position).normalize();
  toEye.scaleToRef(size * 0.8, offset).addInPlace(position);
  lights.flash(birth, offset, velocity, WARM, 130 * size * size + 500, 0.95 * seconds, 0.3);

  kit.distortion?.shock(
    birth,
    position,
    velocity,
    size * 0.8,
    size * (8 + 6 / root) * (0.5 + 0.5 * richness),
    0.42 * seconds + 0.12,
    richness,
  );

  // The fire keeps some of the speed of the ship and is left behind slowly.
  velocity.scaleToRef(0.75, gasDrift);
  const isVolume = burnsAsVolume(kit, blast);
  if (isVolume) addVolumes(kit, blast, seconds);
  const lobes = kit.count((5 + Math.min(7, root * 1.1)) * (0.45 + 0.55 * richness));
  for (let i = 0; i < lobes; i++) {
    const lobe = LOBES[i] ?? LOBES[0];
    if (!lobe) break;
    kit.anyDirectionToRef(lobe.offset).scaleInPlace(size * rng.range(0.35, 1.05));
    lobe.depth = Vector3.Dot(lobe.offset, toEye);
  }
  // The last one sits in the middle and is the largest.
  const heart = LOBES[lobes];
  if (heart) {
    heart.offset.setAll(0);
    heart.depth = 0;
  }
  const used = LOBES.slice(0, lobes + 1).sort((a, b) => a.depth - b.depth);
  const { spec } = puffs;
  for (const lobe of isVolume ? [] : used) {
    const isHeart = lobe === heart;
    const wait = isHeart ? 0 : rng.next() ** 1.5 * 0.2 * seconds;
    spec.layer =
      rng.next() < (isHeart ? 0.8 : 0.5) ? FlipbookLayer.FireballA : FlipbookLayer.FireballB;
    spec.position.copyFrom(position).addInPlace(lobe.offset);
    lobe.offset.scaleToRef(isHeart ? 0 : 1.5 / seconds, spec.velocity);
    spec.drift.copyFrom(gasDrift);
    spec.drag = 1.7;
    spec.life = seconds * (isHeart ? 1.45 : rng.range(0.9, 1.5)) * (size > 20 ? 0.75 : 1);
    const girth = size * (isHeart ? 1.55 : rng.range(0.75, 1.25));
    spec.startSize = girth * 1.25;
    spec.endSize = girth * 2.35;
    spec.angle = rng.range(0, Math.PI * 2);
    spec.spin = rng.range(-0.25, 0.25) / seconds;
    spec.from = 0;
    spec.to = 0.92;
    spec.isMirrored = rng.next() < 0.5;
    const shade = rng.range(0.75, 1.2);
    spec.tint.set(0.05 * shade, 0.046 * shade, 0.045 * shade);
    spec.opacity = 0.96;
    spec.heat = rng.range(1, 1.25);
    spec.cooling = 0.16;
    spec.power = 13;
    spec.erosion = 0.92;
    puffs.emit(birth + wait);
  }

  sparkFan(kit, birth, position, velocity, {
    count: (110 + 90 * root) * (0.4 + 0.6 * richness),
    direction: UP,
    spread: EVERYWHERE,
    slowest: size * 1.2 + 4,
    fastest: 30 * size ** 0.72 + 30,
    shortest: 0.22 * seconds,
    longest: 1.3 * seconds,
    width: 0.0125 * size ** 0.62,
    heat: 1.12,
    drag: 1.9,
    curl: 0.09,
    scatter: size * 0.5,
  });
  burstingSparks(
    kit,
    birth,
    position,
    velocity,
    UP,
    EVERYWHERE,
    kit.count((4 + root * 1.6) * richness),
    24 * size ** 0.7 + 20,
    0.012 * size ** 0.6,
  );
  if (richness < 0.6) return;

  // Embers drift in the smoke long after the bang.
  sparkFan(kit, birth + 0.1 * seconds, position, gasDrift, {
    count: 40 + 26 * root,
    direction: UP,
    spread: EVERYWHERE,
    slowest: size * 0.4,
    fastest: size * 3.4 + 6,
    shortest: 1.3 * seconds,
    longest: 3.2 * seconds,
    width: 0.011 * size ** 0.6,
    heat: 0.78,
    drag: 1.3,
    curl: 0.3,
    scatter: size,
  });
  chunks(kit, birth, position, velocity, {
    kind: debrisKindOf('metal'),
    count: 12 + 7 * root,
    direction: UP,
    spread: EVERYWHERE,
    speed: 9 * size ** 0.68 + 12,
    size: 0.17 * size ** 0.72,
    life: 2.6 + 0.35 * root,
    tint: surfaceColor('metal'),
    heat: 0.95,
    scatter: size * 0.7,
    trails: Math.min(11, Math.round(3.5 + root * 1.1)),
    trailFrom: size,
  });

  // What is left: dark smoke with a heart that glows for a while.
  const remains = isVolume ? 0 : kit.count(3 + Math.min(4, root * 0.6));
  const thinning = size > 20 ? 0.6 : 1;
  for (let i = 0; i < remains; i++) {
    kit.anyDirectionToRef(offset).scaleInPlace(size * rng.range(0.3, 1.1));
    spec.layer = i % 2 === 0 ? FlipbookLayer.FireballB : FlipbookLayer.FireballA;
    spec.position.copyFrom(position).addInPlace(offset);
    offset.scaleToRef(0.5 / seconds, spec.velocity);
    spec.drift.copyFrom(gasDrift);
    spec.drag = 0.9;
    // The smoke of large hulls would hide the fight for too long if it kept to scale.
    spec.life = Math.min(3.2, seconds * rng.range(1.7, 2.6));
    spec.startSize = size * 1.7;
    spec.endSize = size * rng.range(2.3, 3) * thinning;
    spec.angle = rng.range(0, Math.PI * 2);
    spec.spin = rng.range(-0.12, 0.12);
    spec.from = 0.3;
    spec.to = 1;
    spec.isMirrored = rng.next() < 0.5;
    spec.tint.set(0.045, 0.043, 0.046);
    spec.opacity = 0.55 * thinning;
    spec.heat = 0.8;
    spec.cooling = 0.8;
    spec.power = 5;
    spec.erosion = 1;
    // Late enough not to cover the fire while it is at its best.
    puffs.emit(birth + seconds * rng.range(0.5, 0.85));
  }
}

/** Close explosions are worth a volume; from afar nobody can tell it from sprites. */
function burnsAsVolume(
  { fireballs, frame }: EffectKit,
  { position, size, richness = 1 }: Blast,
): boolean {
  if (!fireballs?.hasRoom || richness < 0.6) return false;
  return Vector3.Distance(position, frame.eye) < 60 + size * 9;
}

/** One ball of fire, or a cluster that goes off piece by piece for the hull of a large ship. */
function addVolumes(kit: EffectKit, { birth, position, size }: Blast, seconds: number): void {
  const { fireballs, rng } = kit;
  if (!fireballs) return;
  const life = Math.min(2 * seconds, 2.4 + seconds);
  const isLarge = size > CLUSTER_SIZE;
  const parts = isLarge ? 4 : 1;
  for (let i = 0; i < parts; i++) {
    const isHeart = i === 0;
    kit.anyDirectionToRef(offset);
    axis.copyFrom(kit.anyDirectionToRef(way));
    const share = isHeart ? (isLarge ? 0.82 : 1) : rng.range(0.42, 0.6);
    offset.scaleInPlace(isHeart ? 0 : size * rng.range(0.85, 1.25));
    const wait = isHeart ? 0 : rng.range(0.04, 0.3) * seconds;
    offset.scaleToRef(0.32 / seconds, way).addInPlace(gasDrift);
    offset.addInPlace(position);
    fireballs.add(
      birth + wait,
      life * (0.6 + 0.4 * share),
      offset,
      way,
      axis,
      size * share,
      rng.next(),
    );
  }
}

/** Living ships burst instead of burning. */
function emitFleshBurst(kit: EffectKit, blast: Blast): void {
  const { birth, position, velocity, size, richness = 1 } = blast;
  const seconds = fireSeconds(size);
  const root = Math.sqrt(size);
  flash(kit, birth, position, velocity, size * 4.5, SICKLY, 6, 0.14);
  kit.lights.flash(birth, position, velocity, SICKLY, 60 * size * size + 200, 0.6 * seconds, 0.2);
  kit.distortion?.shock(birth, position, velocity, size * 0.6, size * 6, 0.5 * seconds, richness);
  ichor(kit, birth, position, velocity, UP, size * 1.2, 1 + root * 0.5, 1, EVERYWHERE);
  sparkFan(kit, birth, position, velocity, {
    count: 60 + 26 * root,
    direction: UP,
    spread: EVERYWHERE,
    slowest: size,
    fastest: 16 * size ** 0.7 + 16,
    shortest: 0.5 * seconds,
    longest: 1.7 * seconds,
    width: 0.055 * size ** 0.62,
    drag: 1.6,
    curl: 0.1,
    tint: SICKLY,
    tintShare: 1,
    scatter: size * 0.6,
  });
  chunks(kit, birth, position, velocity, {
    kind: debrisKindOf('flesh'),
    count: 12 + 8 * root,
    direction: UP,
    spread: EVERYWHERE,
    speed: 7 * size ** 0.68 + 8,
    size: 0.4 * size ** 0.75,
    life: 3,
    tint: surfaceColor('flesh'),
    heat: 0,
    scatter: size * 0.6,
  });
  dust(kit, birth, position, velocity, {
    count: 7 + root * 2,
    direction: UP,
    spread: EVERYWHERE,
    speed: size * 1.8,
    size: size * 2.5,
    life: seconds * 1.7,
    tint: SPORES,
    opacity: 0.42,
    scatter: size * 0.8,
  });
}

/** Crystal and ice shatter: light, splinters and a cloud of glitter, hardly any fire. */
function emitShatter(kit: EffectKit, blast: Blast): void {
  const { birth, position, velocity, size, surface, richness = 1 } = blast;
  const seconds = fireSeconds(size);
  const root = Math.sqrt(size);
  const color = surface === 'ice' ? FROST : PRISM;
  flash(kit, birth, position, velocity, size * (surface === 'ice' ? 3.6 : 6), color, 7, 0.13);
  kit.lights.flash(birth, position, velocity, color, 70 * size * size + 200, 0.5 * seconds);
  kit.distortion?.shock(birth, position, velocity, size * 0.6, size * 6, 0.5 * seconds, richness);
  const { spec } = kit.glows;
  spec.kind = GlowKind.Shell;
  spec.position.copyFrom(position);
  spec.drift.copyFrom(velocity);
  spec.life = 0.4 * seconds;
  spec.startSize = size * 0.8;
  spec.endSize = size * 5;
  spec.fade = 1.8;
  setScaled(spec.tint, color, 1.4);
  kit.glows.emit(birth);
  glitter(
    kit,
    birth,
    position,
    velocity,
    UP,
    color,
    1.1 * root,
    1 + root * 0.8,
    170 + 60 * root,
    EVERYWHERE,
  );
  chunks(kit, birth, position, velocity, {
    kind: debrisKindOf(surface),
    count: 26 + 10 * root,
    direction: UP,
    spread: EVERYWHERE,
    speed: 8 * size ** 0.68 + 8,
    size: 0.42 * size ** 0.8,
    life: 3.4,
    tint: surfaceColor(surface),
    heat: surface === 'ice' ? 0.1 : 1.8,
    scatter: size * 0.7,
  });
  dust(kit, birth, position, velocity, {
    count: 5 + root,
    direction: UP,
    spread: EVERYWHERE,
    speed: size * 2,
    size: size * 2.7,
    life: seconds * 1.4,
    tint: surfaceColor(surface),
    opacity: surface === 'ice' ? 0.2 : 0.1,
    scatter: size * 0.8,
  });
}

/** A rock, an ice block or a wreck breaking into pieces. */
export function emitBreakup(
  kit: EffectKit,
  birth: number,
  position: Vector3,
  radius: number,
  surface: SurfaceKind,
): void {
  if (surface === 'metal') {
    emitFireball(kit, { birth, position, velocity: REST, size: radius * 0.6, surface });
    return;
  }
  if (surface !== 'rock' && surface !== 'planet') {
    emitExplosion(kit, { birth, position, velocity: REST, size: radius * 0.8, surface });
    return;
  }
  const seconds = fireSeconds(radius);
  const root = Math.sqrt(radius);
  const matter = surfaceColor(surface);
  flash(kit, birth, position, REST, radius * 2.2, WARM, 5, 0.12);
  kit.lights.flash(birth, position, REST, WARM, 40 * radius * radius, 0.4);
  kit.distortion?.shock(birth, position, REST, radius * 0.7, radius * 4, 0.6, 0.6);
  dust(kit, birth, position, REST, {
    count: 7 + root * 1.6,
    direction: UP,
    spread: EVERYWHERE,
    speed: radius * 1.6,
    size: radius * 2.5,
    life: seconds * 1.7,
    tint: matter,
    opacity: 0.5,
    scatter: radius * 0.8,
  });
  for (const share of [1, 0.45]) {
    chunks(kit, birth, position, REST, {
      kind: debrisKindOf(surface),
      count: 16 + 8 * root,
      direction: UP,
      spread: EVERYWHERE,
      speed: (6.5 * radius ** 0.62 + 7) / share,
      size: 0.62 * radius * share * (share < 1 ? 0.55 : 1),
      life: 4.5,
      tint: matter,
      heat: 0.25 * (1 - share),
      scatter: radius * 0.8,
    });
  }
  sparkFan(kit, birth, position, REST, {
    count: 26 + 10 * root,
    direction: UP,
    spread: EVERYWHERE,
    slowest: 6,
    fastest: 40 + radius * 3,
    shortest: 0.25,
    longest: 1.1,
    width: 0.035 * root,
    heat: 0.95,
    drag: 2,
    scatter: radius * 0.6,
  });
}

interface Lobe {
  readonly offset: Vector3;
  depth: number;
}

const LOBES: readonly Lobe[] = Array.from({ length: 14 }, () => ({
  offset: new Vector3(),
  depth: 0,
}));
const UP = new Vector3(0, 1, 0);
const REST = new Vector3();
/** So much spread that the main direction no longer matters. */
const EVERYWHERE = 60;
const FLASH = new Color3(1, 0.84, 0.62);
const HOT = new Color3(1, 0.7, 0.4);
const SICKLY = new Color3(0.85, 0.92, 0.3);
const SPORES = new Color3(0.15, 0.165, 0.075);
const FROST = new Color3(0.6, 0.85, 1);
const PRISM = new Color3(0.55, 0.62, 1);
const gasDrift = new Vector3();
const toEye = new Vector3();
const offset = new Vector3();
const way = new Vector3();
const axis = new Vector3();
