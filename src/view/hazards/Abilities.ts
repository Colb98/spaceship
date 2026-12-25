import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { GameEvents } from '@/contracts/events';
import { EMP_RADIUS } from '@/gameplay/abilities';
import { EnemyShip } from '@/gameplay/enemies/EnemyShip';
import { Leech } from '@/gameplay/enemies/Leech';
import type { Entity } from '@/gameplay/Entity';
import { Decoy } from '@/gameplay/helpers';
import { damp, forwardToRef, rotateToRef } from '@/gameplay/mathUtils';
import { MUZZLES } from '@/gameplay/PlayerShip';
import type { PlayerShip } from '@/gameplay/PlayerShip';
import { brush, ELECTRIC, emitCrawl } from '@/vfx/electric';
import { SHIELD_COLORS } from '@/vfx/palette';
import { flash, setScaled, sparkFan } from '@/vfx/recipes';
import { RingKind } from '@/vfx/Rings';
import { ShellKind } from '@/vfx/Shells';

import { Emission, placeOf, turnOf } from './HazardContext';
import type { HazardContext, HazardView } from './HazardContext';
import type { Pulses } from './Pulses';

/** What the ship of the player can do besides shooting, and what it does to the others. */
export class Abilities implements HazardView {
  private readonly decoys: readonly Decoy[];
  private readonly enemies: readonly EnemyShip[];
  private readonly leeches: readonly Leech[];
  private readonly surge = new Emission();
  private readonly drops = new Emission();
  private drive = 0;
  private guard = 0;
  private readonly unsubscribe: () => void;

  constructor(
    private readonly context: HazardContext,
    private readonly pulses: Pulses,
  ) {
    const { roster, world } = context;
    this.decoys = roster.of(Decoy);
    this.enemies = roster.of(EnemyShip);
    this.leeches = roster.of(Leech);
    this.unsubscribe = world.events.on('abilityUsed', (event) => {
      this.onUsed(event);
    });
  }

  update(now: number, dt: number, blend: number): void {
    const { world, volumes, vfx, kit } = this.context;
    const { player } = world;
    for (const decoy of this.decoys) {
      placeOf(decoy, blend, place);
      // It calls loudly: rings run out of it, over and over. Not across the camera, though.
      const near = Vector3.Distance(place, kit.frame.eye);
      const seen = Math.min(1, Math.max(0, near - 25) / 50);
      for (let i = 0; i < 2; i++) {
        const x = (now * 1.1 + i * 0.5) % 1;
        volumes.rings.add(RingKind.Line, place, UP, 5 + 46 * x, OURS, (1 - x) * 1.7 * seen, 0.03);
      }
      volumes.rings.flare(place, 24, OURS, (1.1 + 0.6 * Math.sin(now * 21)) * seen);
    }
    for (const enemy of this.enemies) this.showStunned(enemy, now, dt, blend);
    if (!player?.isAlive) return;
    placeOf(player, blend, place);
    turnOf(player, blend, turn);
    const isGuarded = player.isAbilityActive('shieldBurst') && player.parts.isShieldUp;
    this.guard = damp(this.guard, isGuarded ? 1 : 0, 0.15, dt);
    vfx.shields.hold(player, GUARD, this.guard * 0.5);
    this.showOverdrive(player, now, dt);
    this.showLeeches(player, now, dt);
    this.showDisrupted(player, now, dt);
  }

  dispose(): void {
    this.unsubscribe();
  }

  private onUsed({ ability, entityId, position }: GameEvents['abilityUsed']): void {
    const { world, kit, vfx } = this.context;
    const { birth } = vfx;
    const user = world.entity(entityId);
    const drift = user?.velocity ?? STILL;
    if (ability === 'emp') {
      this.pulses.add(ShellKind.Discharge, position, null, ELECTRIC, 0.75, 14, EMP_RADIUS, 2.1, 45);
      this.letGo(user, position, drift);
      kit.distortion?.shock(birth, position, drift, 6, EMP_RADIUS * 0.8, 0.7, 1, 0.08);
      vfx.feelBlast(position, 9, 0.5);
    } else if (ability === 'shieldBurst') {
      if (user) this.pulses.add(ShellKind.Skin, position, user, GUARD, 0.6, 8, 64, 3, 14);
      flash(kit, birth, position, drift, 22, GUARD, 4, 0.14);
      kit.lights.flash(birth, position, drift, GUARD, 1600, 0.5);
      kit.distortion?.shock(birth, position, drift, 5, 58, 0.45, 0.7);
    } else if (ability === 'decoy') {
      const decoy = this.decoys[this.decoys.length - 1];
      const at2 = decoy?.position ?? position;
      flash(kit, birth, at2, drift, 14, OURS, 5, 0.14);
      sparkFan(kit, birth, at2, drift, {
        count: 60,
        direction: UP,
        spread: 40,
        slowest: 6,
        fastest: 60,
        shortest: 0.25,
        longest: 0.7,
        width: 0.05,
        tint: OURS,
        tintShare: 1,
        scatter: 3,
      });
    } else if (ability === 'escortDrone' || ability === 'overdrive') {
      const isDrive = ability === 'overdrive';
      const tint = isDrive ? DRIVE : OURS;
      if (user) this.pulses.add(ShellKind.Skin, position, user, tint, 0.45, 4, 30, 4, 0);
      flash(kit, birth, position, drift, isDrive ? 20 : 15, tint, 5, 0.16);
      kit.lights.flash(birth, position, drift, tint, 1500, 0.45);
      if (isDrive) vfx.feelBlast(position, 3, 0.35);
    }
  }

  /** Arcs jump off the hull on all sides but the one of the camera: there they would only blind. */
  private letGo(user: Entity | undefined, position: Vector3, drift: Vector3): void {
    const { kit, vfx } = this.context;
    const { rng, lightning } = kit;
    const { spec } = lightning;
    const { birth } = vfx;
    kit.frame.eye.subtractToRef(position, at).normalize();
    const mains = kit.count(9);
    for (let i = mains + kit.count(20); i > 0; i--) {
      // A few long strokes, and many short ones that feel around for something to strike.
      const isMain = i <= mains;
      kit.anyDirectionToRef(way);
      if (Vector3.Dot(way, at) > 0.25) way.scaleInPlace(-1);
      const reach = isMain ? rng.range(26, 62) : rng.range(7, 22);
      way.scaleToRef(rng.range(1.5, 4), spec.from).addInPlace(position);
      way.scaleToRef(reach, spec.to).addInPlace(position);
      spec.width = isMain ? rng.range(0.05, 0.09) : 0.025;
      spec.wander = reach * rng.range(0.1, 0.17);
      spec.arms = isMain ? 1 : 0.5;
      spec.life = rng.range(0.14, 0.42) * (isMain ? 1 : 0.7);
      spec.drift.copyFrom(drift);
      setScaled(spec.tint, ELECTRIC, isMain ? 7 : 5);
      lightning.emit(birth + rng.next() ** 2 * 0.24);
    }
    if (user) {
      charge(user, position, user.rotation, user.boundingRadius);
      for (let i = kit.count(16); i > 0; i--) emitCrawl(kit, birth + rng.next() * 0.55, hull);
    }
    flash(kit, birth, position, drift, 17, ELECTRIC, 5, 0.11);
    brush(kit, birth, position, drift, 12, ELECTRIC, 4, 0.34);
    kit.lights.flash(birth, position, drift, ELECTRIC, 2600, 0.45, 0.5);
    sparkFan(kit, birth, position, drift, {
      count: 90,
      direction: UP,
      spread: 40,
      slowest: 14,
      fastest: 190,
      shortest: 0.15,
      longest: 0.7,
      width: 0.03,
      drag: 2.8,
      curl: 0.06,
      tint: ELECTRIC,
      tintShare: 0.85,
      scatter: 4,
    });
  }

  /** Arcs crawl over whatever an EMP has knocked out, for as long as it drifts. */
  private showStunned(enemy: EnemyShip, now: number, dt: number, blend: number): void {
    if (enemy.stunned <= 0 || !enemy.isAlive) return;
    const { kit } = this.context;
    const size = Math.min(enemy.boundingRadius, 60);
    // Thick and fast at first, then only a twitch here and there.
    const wild = 0.45 + 0.55 * Math.min(1, enemy.stunned / 2.4);
    if (kit.rng.next() > dt * (13 + size * 0.3) * wild) return;
    placeOf(enemy, blend, at);
    turnOf(enemy, blend, turn2);
    charge(enemy, at, turn2, size);
    emitCrawl(kit, now, hull, ELECTRIC, 0.6 + 0.5 * wild);
  }

  /** The own ship after a hit by an EMP: the instruments are dead, and the hull shows why. */
  private showDisrupted(player: PlayerShip, now: number, dt: number): void {
    const { kit } = this.context;
    if (player.disrupted <= 0) return;
    const wild = Math.min(1, 0.35 + player.disrupted / 2.5);
    if (kit.rng.next() > dt * 17 * wild) return;
    charge(player, place, turn, player.boundingRadius);
    emitCrawl(kit, now, hull, ELECTRIC, 0.75 * wild);
  }

  /** Guns and engines run beyond their limits: a sheath of gold that streams off the hull. */
  private showOverdrive(player: PlayerShip, now: number, dt: number): void {
    const { kit, volumes } = this.context;
    const { rng, sparks } = kit;
    const isOn = player.isAbilityActive('overdrive');
    this.drive = damp(this.drive, isOn ? 1 : 0, isOn ? 0.15 : 0.5, dt);
    if (this.drive < 0.03) return;
    forwardToRef(turn, way);
    for (const { offset } of MUZZLES) {
      rotateToRef(offset, turn, at).addInPlace(place);
      volumes.rings.flare(at, 4.6, DRIVE, this.drive * (1.3 + 0.5 * Math.sin(now * 27)));
    }
    for (let i = this.surge.due(170 * this.drive, dt); i > 0; i--) {
      const { spec } = sparks;
      way.scaleToRef(rng.range(-5, 6), spec.position).addInPlace(place);
      kit.anyDirectionToRef(at);
      at.scaleAndAddToRef(rng.range(1.2, 2.4), spec.position);
      way.scaleToRef(-rng.range(20, 70), spec.velocity);
      spec.drift.copyFrom(player.velocity);
      spec.drag = 0.6;
      spec.life = rng.range(0.15, 0.4);
      spec.width = 0.035;
      spec.heat = 1;
      spec.curl = 0.05;
      setScaled(spec.tint, DRIVE, 0.8);
      spec.tintShare = 1;
      sparks.emit(now);
    }
  }

  /** Fuel runs out of the ship where a leech has bitten into it. */
  private showLeeches(player: PlayerShip, now: number, dt: number): void {
    const { kit } = this.context;
    const { rng, sparks } = kit;
    for (const leech of this.leeches) {
      if (!leech.isAttached) continue;
      for (let i = this.drops.due(46, dt); i > 0; i--) {
        const { spec } = sparks;
        spec.position.copyFrom(leech.position);
        leech.position.subtractToRef(player.position, spec.velocity).normalize();
        kit.aroundToRef(spec.velocity, 0.8, spec.velocity).scaleInPlace(rng.range(4, 18));
        player.velocity.scaleToRef(0.6, spec.drift);
        spec.drag = 1.4;
        spec.life = rng.range(0.3, 0.8);
        spec.width = 0.06;
        spec.heat = 1;
        spec.curl = 0.03;
        setScaled(spec.tint, FUEL, 0.7);
        spec.tintShare = 1;
        sparks.emit(now);
      }
    }
  }
}

const UP = new Vector3(0, 1, 0);
const STILL = new Vector3();
const OURS = SHIELD_COLORS.player;
const GUARD = new Color3(0.35, 0.82, 1);
const DRIVE = new Color3(1, 0.68, 0.22);
const FUEL = new Color3(0.72, 1, 0.3);
const place = new Vector3();
const at = new Vector3();
const way = new Vector3();
const turn = new Quaternion();
const turn2 = new Quaternion();
/** The hull that `emitCrawl` is told about. */
const hull = {
  shapes: [] as Entity['shapes'],
  position: new Vector3(),
  rotation: new Quaternion(),
  velocity: STILL,
  size: 1,
};

function charge(entity: Entity, position: Vector3, rotation: Quaternion, size: number): void {
  hull.shapes = entity.shapes;
  hull.position.copyFrom(position);
  hull.rotation.copyFrom(rotation);
  hull.velocity = entity.velocity;
  hull.size = size;
}
