import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { DamageKind, Faction, SurfaceKind } from '@/contracts/surfaces';

import type { EffectKit } from './EffectKit';
import { FlipbookLayer } from './flipbooks';
import { GlowKind } from './Glows';
import { DAMAGE_COLORS, FACTION_COLORS } from './palette';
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

export interface Impact {
  birth: number;
  position: Vector3;
  normal: Vector3;
  /** Travel direction of what hit. */
  direction: Vector3;
  /** Speed of the surface that was hit. */
  drift: Vector3;
  surface: SurfaceKind;
  damage: DamageKind;
  /** Side that was hit. */
  faction: Faction;
  /** 0 to 1. */
  severity: number;
}

const PLASMA_LIKE: ReadonlySet<DamageKind> = new Set([
  'plasma',
  'laser',
  'electric',
  'rift',
  'corrosive',
]);

/** Everything that flies off when a shot lands on something solid. */
export function emitImpact(kit: EffectKit, impact: Impact): void {
  const { rng, glows, lights } = kit;
  const { birth, position, normal, direction, drift, surface, damage, severity } = impact;
  const gain = kit.gainAt(position);
  // Most hits are light ones, so even those get a proper burst; heavy ones are twice the size.
  const force = 0.5 + 0.95 * Math.sqrt(severity);
  const size = force * gain;
  const isEnergy = PLASMA_LIKE.has(damage);
  colorOfDamage(damage, impact.faction, tint);

  // Sparks leave the way a ball would bounce, pressed towards the surface.
  const into = Vector3.Dot(direction, normal);
  normal.scaleToRef(-2 * into, bounce).addInPlace(direction);
  bounce.scaleInPlace(0.75).addInPlace(normal).normalize();
  normal.scaleToRef(0.12 * size, lifted).addInPlace(position);

  const isShiny = surface === 'metal' || surface === 'crystal' || surface === 'ice';
  lightColor.copyFrom(isEnergy ? tint : WARM);
  flash(kit, birth, lifted, drift, size * (isShiny ? 3.1 : 2.2), lightColor, isShiny ? 9 : 5, 0.07);
  normal.scaleToRef(0.9 * size, lightPlace).addInPlace(position);
  lights.flash(birth, lightPlace, drift, lightColor, 260 * size * size, 0.12 + 0.12 * severity);

  if (surface === 'metal' || surface === 'planet' || surface === 'rock') {
    const isMetal = surface === 'metal';
    sparkFan(kit, birth, lifted, drift, {
      count: (isMetal ? 22 : 14) + (isMetal ? 80 : 40) * severity,
      direction: bounce,
      spread: 0.72,
      slowest: 6 * gain,
      fastest: (62 + 70 * severity) * gain,
      shortest: 0.12,
      longest: 0.5 + 0.35 * severity,
      width: 0.034 * size,
      heat: 1.05,
      drag: 3.2,
      curl: 0.03,
      tint,
      tintShare: isEnergy ? 0.28 : 0,
    });
    if (rng.next() < 0.35 + severity) {
      burstingSparks(
        kit,
        birth,
        lifted,
        drift,
        bounce,
        0.8,
        1 + Math.round(3 * severity),
        44 * gain,
        0.03 * size,
      );
    }
    if (isMetal) {
      // Droplets of molten hull: slow, thick, and still glowing when the sparks are gone.
      sparkFan(kit, birth, lifted, drift, {
        count: 3 + 9 * severity,
        direction: bounce,
        spread: 0.9,
        slowest: 2 * gain,
        fastest: 15 * gain,
        shortest: 0.45,
        longest: 1.1,
        width: 0.055 * size,
        heat: 0.86,
        drag: 1.1,
        curl: 0.05,
      });
    }
  }

  // The struck spot goes on glowing.
  if (surface !== 'flesh') {
    const { spec } = glows;
    spec.kind = GlowKind.Spot;
    spec.position.copyFrom(position);
    spec.drift.copyFrom(drift);
    spec.axis.copyFrom(normal);
    spec.life = 0.55 + 0.9 * severity;
    spec.startSize = 0.95 * size;
    spec.endSize = 0.8 * size;
    spec.fade = 0.6;
    spec.heatShare = surface === 'metal' || surface === 'rock' || surface === 'planet' ? 1 : 0;
    setScaled(spec.tint, lightColor, isEnergy ? 5 : 6);
    glows.emit(birth);
  }

  const matter = surfaceColor(surface);
  switch (surface) {
    case 'metal':
      chunks(kit, birth, lifted, drift, {
        kind: debrisKindOf(surface),
        count: 1 + 6 * severity,
        direction: bounce,
        spread: 0.8,
        speed: 24 * gain,
        size: 0.13 * size,
        life: 0.9,
        tint: matter,
        heat: 0.95,
      });
      hotPuff(kit, birth, lifted, drift, bounce, size * 1.25, 0.5 + 0.4 * severity);
      break;
    case 'rock':
    case 'planet':
      chunks(kit, birth, lifted, drift, {
        kind: debrisKindOf(surface),
        count: 7 + 14 * severity,
        direction: normal,
        spread: 0.8,
        speed: 24 * gain,
        size: 0.3 * size,
        life: 1.4,
        tint: matter,
        heat: 0.35,
      });
      dust(kit, birth, lifted, drift, {
        count: 3 + 4 * severity,
        direction: normal,
        spread: 0.7,
        speed: 13 * gain,
        size: 3.2 * size,
        life: 0.95,
        tint: matter,
        opacity: 0.32,
        scatter: 0.6 * size,
      });
      break;
    case 'ice':
      glitter(kit, birth, lifted, drift, normal, matter, size, gain, 26 + 60 * severity);
      chunks(kit, birth, lifted, drift, {
        kind: debrisKindOf(surface),
        count: 7 + 12 * severity,
        direction: normal,
        spread: 0.85,
        speed: 22 * gain,
        size: 0.3 * size,
        life: 1.4,
        tint: matter,
        heat: 0.15,
      });
      dust(kit, birth, lifted, drift, {
        count: 3 + 3 * severity,
        direction: normal,
        spread: 0.8,
        speed: 12 * gain,
        size: 2.8 * size,
        life: 0.75,
        tint: matter,
        opacity: 0.2,
        scatter: 0.6 * size,
      });
      break;
    case 'crystal':
      glitter(kit, birth, lifted, drift, bounce, tint, size, gain, 22 + 60 * severity);
      chunks(kit, birth, lifted, drift, {
        kind: debrisKindOf(surface),
        count: 7 + 14 * severity,
        direction: bounce,
        spread: 0.9,
        speed: 26 * gain,
        size: 0.3 * size,
        life: 1.5,
        tint: matter,
        heat: 1.6,
      });
      break;
    case 'flesh':
      ichor(kit, birth, lifted, drift, normal, size, gain, severity);
      break;
    default:
      break;
  }
}

/** What a shield throws off. The hexagonal flash itself is drawn by `Shields`. */
export function emitShieldImpact(kit: EffectKit, impact: Impact, color: Color3): void {
  const { birth, position, normal, direction, drift, severity } = impact;
  const gain = kit.gainAt(position);
  const size = (0.5 + 0.9 * Math.sqrt(severity)) * gain;
  normal.scaleToRef(-2 * Vector3.Dot(direction, normal), bounce).addInPlace(direction);
  bounce.scaleInPlace(0.5).addInPlace(normal).normalize();
  flash(kit, birth, position, drift, size * 2.6, color, 6, 0.08);
  kit.lights.flash(birth, position, drift, color, 200 * size * size, 0.16);
  sparkFan(kit, birth, position, drift, {
    count: 9 + 40 * severity,
    direction: bounce,
    spread: 1.05,
    slowest: 5 * gain,
    fastest: 42 * gain,
    shortest: 0.1,
    longest: 0.38,
    width: 0.03 * size,
    drag: 4,
    tint: color,
    tintShare: 1,
  });
}

export interface Contact {
  birth: number;
  position: Vector3;
  normal: Vector3;
  /** Speed of the ship that touched something. */
  velocity: Vector3;
  surface: SurfaceKind;
  impactSpeed: number;
}

/** One stroke of the grinder: called again and again while the hull slides along something. */
export function emitGraze(kit: EffectKit, contact: Contact): void {
  const { birth, position, normal, velocity, surface } = contact;
  slideDirection(velocity, normal);
  const speed = velocity.length();
  sparkFan(kit, birth, position, velocity.scaleToRef(0.45, slowDrift), {
    count: 20,
    direction: slide,
    spread: 0.42,
    slowest: speed * 0.1,
    fastest: speed * 0.55 + 28,
    shortest: 0.18,
    longest: 0.75,
    width: 0.032,
    heat: 1.05,
    drag: 2,
    curl: 0.03,
    scatter: 0.35,
  });
  flash(kit, birth, position, velocity, 2.3, WARM, 5, 0.06);
  kit.lights.flash(birth, position, velocity, WARM, 420, 0.1, 0.6);
  if (surface === 'metal') return;
  dust(kit, birth, position, velocity.scaleToRef(0.2, slowDrift), {
    count: 1,
    direction: normal,
    spread: 0.5,
    speed: 7,
    size: 3.2,
    life: 0.9,
    tint: surfaceColor(surface),
    opacity: 0.4,
    scatter: 0.4,
  });
}

/** A hull running into something solid. */
export function emitCrash(kit: EffectKit, contact: Contact): void {
  const { birth, position, normal, velocity, surface, impactSpeed } = contact;
  const force = Math.min(1, impactSpeed / 130);
  const size = 1 + 2.2 * force;
  slideDirection(velocity, normal);
  velocity.scaleToRef(0.35, slowDrift);
  normal.scaleToRef(0.4, lifted).addInPlace(position);
  flash(kit, birth, lifted, velocity, size * 4.2, WARM, 10, 0.1);
  kit.lights.flash(birth, lifted, velocity, WARM, 2200 * size, 0.3, 0.3);
  // The metal is squeezed out sideways, in a flat ring around the point of contact.
  sparkFan(kit, birth, lifted, slowDrift, {
    count: 50 + 110 * force,
    direction: slide,
    spread: 1.5,
    slowest: 8,
    fastest: 70 + 80 * force,
    shortest: 0.2,
    longest: 1,
    width: 0.042 * Math.sqrt(size),
    heat: 1.08,
    drag: 2.2,
    curl: 0.03,
    scatter: 0.6,
  });
  burstingSparks(kit, birth, lifted, slowDrift, normal, 1, 3 + Math.round(6 * force), 48, 0.034);
  sparkFan(kit, birth, lifted, slowDrift, {
    count: 10 + 20 * force,
    direction: normal,
    spread: 1.2,
    slowest: 2,
    fastest: 20,
    shortest: 0.7,
    longest: 1.7,
    width: 0.07,
    heat: 0.85,
    drag: 0.9,
    curl: 0.05,
  });
  chunks(kit, birth, lifted, slowDrift, {
    kind: debrisKindOf('metal'),
    count: 6 + 14 * force,
    direction: normal,
    spread: 1.1,
    speed: 26,
    size: 0.32,
    life: 1.8,
    tint: surfaceColor('metal'),
    heat: 0.9,
    trails: force > 0.35 ? 2 : 0,
  });
  hotPuff(kit, birth, lifted, slowDrift, normal, 3.2 * Math.sqrt(size), 0.9);
  hotPuff(kit, birth, lifted, slowDrift, normal, 2.4 * Math.sqrt(size), 0.7);
  if (surface !== 'metal') {
    const kind = debrisKindOf(surface);
    chunks(kit, birth, lifted, slowDrift, {
      kind,
      count: 10 + 20 * force,
      direction: normal,
      spread: 1.1,
      speed: 30,
      size: 0.6,
      life: 2.2,
      tint: surfaceColor(surface),
      heat: 0.3,
    });
    dust(kit, birth, lifted, slowDrift, {
      count: 4 + 5 * force,
      direction: normal,
      spread: 1.1,
      speed: 20,
      size: 4.2 * Math.sqrt(size),
      life: 1.1,
      tint: surfaceColor(surface),
      opacity: 0.3,
      scatter: 1.6,
    });
  }
}

/** Light at the end of a barrel. `drift` is the speed of the ship that fired. */
export function emitMuzzle(
  kit: EffectKit,
  birth: number,
  weapon: string,
  faction: Faction,
  position: Vector3,
  direction: Vector3,
  drift: Vector3,
): void {
  const { glows, rng } = kit;
  const { spec } = glows;
  const gain = faction === 'player' ? 1 : kit.gainAt(position);
  let length = 3.4;
  let width = 0.75;
  let life = 0.05;
  let power = 5;
  tint.copyFrom(FACTION_COLORS[faction]);
  if (weapon === 'gatlingRail') {
    tint.copyFrom(WARM);
    length = 2.6;
    width = 0.5;
    life = 0.04;
  } else if (weapon === 'plasmaScatter') {
    tint.set(0.2, 1, 0.85);
    length = 4.2;
    width = 1.5;
    life = 0.09;
  } else if (weapon === 'riftLance') {
    tint.copyFrom(DAMAGE_COLORS.rift);
    length = 9;
    width = 1.7;
    life = 0.16;
    power = 8;
    // A ring of torn space around the barrel.
    spec.kind = GlowKind.Shell;
    spec.position.copyFrom(position);
    spec.drift.copyFrom(drift);
    spec.life = 0.22;
    spec.startSize = 0.6;
    spec.endSize = 3;
    spec.fade = 1.4;
    spec.heatShare = 0;
    setScaled(spec.tint, tint, 2);
    glows.emit(birth);
    kit.distortion?.shock(birth, position, drift, 0.5, 7, 0.24, 0.5, 0.2);
  } else if (weapon === 'homingMissile') {
    tint.copyFrom(WARM);
    length = 2.4;
    width = 0.9;
    life = 0.09;
    dust(kit, birth, position, drift, {
      count: 3,
      direction: direction.scaleToRef(-1, bounce),
      spread: 0.5,
      speed: 14,
      size: 1.7,
      life: 0.5,
      tint: surfaceColor('metal'),
      opacity: 0.4,
      scatter: 0.3,
    });
  }
  spec.kind = GlowKind.Muzzle;
  spec.position.copyFrom(position);
  spec.drift.copyFrom(drift);
  direction.scaleToRef(length * gain * rng.range(0.8, 1.2), spec.axis);
  spec.life = life;
  spec.startSize = width * gain * 0.6;
  spec.endSize = width * gain;
  spec.fade = 0.9;
  spec.heatShare = 0;
  setScaled(spec.tint, tint, power);
  glows.emit(birth);
  spec.kind = GlowKind.Soft;
  spec.life = life * 1.5;
  spec.startSize = width * 2.1 * gain;
  spec.endSize = width * 2.6 * gain;
  setScaled(spec.tint, tint, power * 0.32);
  glows.emit(birth);
  kit.lights.flash(birth, position, drift, tint, 130 * width * gain, life * 1.6);
}

/** A small burst of fire that turns into a wisp of smoke. */
export function hotPuff(
  kit: EffectKit,
  birth: number,
  position: Vector3,
  drift: Vector3,
  direction: Vector3,
  size: number,
  life: number,
): void {
  const { rng, puffs } = kit;
  const { spec } = puffs;
  spec.layer = rng.next() < 0.5 ? FlipbookLayer.FireballA : FlipbookLayer.FireballB;
  spec.position.copyFrom(position);
  direction.scaleToRef(size * 4, spec.velocity);
  spec.drift.copyFrom(drift);
  spec.drag = 4;
  spec.life = life;
  spec.startSize = size * 0.8;
  spec.endSize = size * 1.35;
  spec.angle = rng.range(0, Math.PI * 2);
  spec.spin = rng.range(-1, 1);
  spec.from = 0.05;
  spec.to = 0.85;
  spec.isMirrored = rng.next() < 0.5;
  spec.tint.set(0.075, 0.072, 0.07);
  spec.opacity = 0.62;
  spec.heat = 1.05;
  spec.cooling = 0.9;
  spec.power = 7;
  spec.erosion = 0.95;
  puffs.emit(birth);
}

/** Cold sparkle of ice dust and crystal splinters. */
export function glitter(
  kit: EffectKit,
  birth: number,
  position: Vector3,
  drift: Vector3,
  direction: Vector3,
  color: Color3,
  size: number,
  gain: number,
  count: number,
  spread = 1.1,
): void {
  sparkFan(kit, birth, position, drift, {
    count,
    direction,
    spread,
    slowest: 3 * gain,
    fastest: 34 * gain,
    shortest: 0.25,
    longest: 1.15,
    width: 0.03 * size,
    drag: 2.6,
    curl: 0.12,
    tint: color,
    tintShare: 1,
  });
}

/** Living tissue: thick drops and a cloud of spores. */
export function ichor(
  kit: EffectKit,
  birth: number,
  position: Vector3,
  drift: Vector3,
  normal: Vector3,
  size: number,
  gain: number,
  severity: number,
  spread = 0.85,
): void {
  sparkFan(kit, birth, position, drift, {
    count: 12 + 40 * severity,
    direction: normal,
    spread,
    slowest: 3 * gain,
    fastest: 26 * gain,
    shortest: 0.3,
    longest: 1.1,
    width: 0.06 * size,
    drag: 2,
    curl: 0.08,
    tint: ICHOR,
    tintShare: 1,
  });
  chunks(kit, birth, position, drift, {
    kind: debrisKindOf('flesh'),
    count: 3 + 8 * severity,
    direction: normal,
    spread,
    speed: 16 * gain,
    size: 0.2 * size,
    life: 1.2,
    tint: surfaceColor('flesh'),
    heat: 0,
  });
  dust(kit, birth, position, drift, {
    count: 3 + 4 * severity,
    direction: normal,
    spread,
    speed: 9 * gain,
    size: 2.6 * size,
    life: 1.3,
    tint: SPORES,
    opacity: 0.3,
    scatter: 0.3 * size,
  });
}

/** Light of a damage kind. Plasma takes the colour of the side that fired it. */
export function colorOfDamage(damage: DamageKind, struck: Faction, out: Color3): void {
  if (damage === 'plasma') {
    out.copyFrom(FACTION_COLORS[struck === 'player' ? 'alien' : 'player']);
  } else out.copyFrom(DAMAGE_COLORS[damage]);
}

/** Direction along the surface in which the ship is moving. */
function slideDirection(velocity: Vector3, normal: Vector3): void {
  normal.scaleToRef(-Vector3.Dot(velocity, normal), slide).addInPlace(velocity);
  if (slide.lengthSquared() < 1) slide.copyFrom(normal);
  slide.normalize();
  // Lifted off the surface a little, or half of the sparks would vanish inside of it.
  slide.addInPlace(normal.scaleToRef(0.28, bounce)).normalize();
}

const ICHOR = new Color3(0.8, 0.88, 0.2);
const SPORES = new Color3(0.15, 0.165, 0.075);
const bounce = new Vector3();
const lifted = new Vector3();
const lightPlace = new Vector3();
const slide = new Vector3();
const slowDrift = new Vector3();
const tint = new Color3();
const lightColor = new Color3();
