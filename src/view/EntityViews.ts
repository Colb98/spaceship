import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { PartState } from '@/contracts/parts';
import { Frigate, TURRET_IDS } from '@/gameplay/enemies/Frigate';
import { Phantom } from '@/gameplay/enemies/Phantom';
import { clamp, damp, dampFactor, unrotateToRef } from '@/gameplay/mathUtils';
import type { Entity } from '@/gameplay/Entity';
import { PlayerShip } from '@/gameplay/PlayerShip';
import type { World } from '@/gameplay/World';

import type { ModelInstance, ModelLibrary, ModelName, ModelPart } from './ModelLibrary';

/** What one entity looks like: which model, in which paint. */
export interface EntityLook {
  model: ModelName;
  paint?: string;
  scale?: number;
}

export type LookOf = (entity: Entity) => EntityLook | null;

/** The model of one entity, kept in step with the simulation. */
export interface EntityView {
  readonly entity: Entity;
  readonly model: ModelInstance;
}

/** Parts that fly off when they break. An engine stays: the wing hangs on it. */
const SEVERED = new Set(['wing_l', 'wing_r', 'lens', 'coil', 'sac', 'door']);
/** Names of simulation parts of the player ship to nodes of the model. */
const NODE_OF_PART: Readonly<Record<string, string>> = {
  wingL: 'wing_l',
  wingR: 'wing_r',
  engineL: 'engine_l',
  engineR: 'engine_r',
};
const DAMAGE_RESPONSE = 0.18;
const WRECK_SECONDS = 7;

interface Wreck {
  model: ModelInstance;
  part: ModelPart;
  velocity: Vector3;
  spin: Quaternion;
  age: number;
}

/**
 * Gives every entity its model, moves it smoothly between simulation steps, and shows its
 * condition: scorched parts, dead engines, wings that tear off.
 */
export class EntityViews {
  readonly views = new Map<number, EntityView>();
  /** Called with each new view, so effects can attach engine trails and beacons. */
  onCreated: ((view: EntityView) => void) | null = null;
  /** Dead ships stay until `burst` is called for them. */
  burstsLater = true;
  /** Called right before a view goes away. */
  onRemoved: ((view: EntityView) => void) | null = null;

  private readonly wrecks: Wreck[] = [];
  /** Dead hulls that are still burning; the effects say when they are torn apart. */
  private readonly dying = new Map<number, EntityView>();
  private readonly unsubscribe: (() => void)[];
  private isDisposed = false;

  constructor(
    private readonly world: World,
    private readonly library: ModelLibrary,
    private readonly lookOf: LookOf,
  ) {
    for (const entity of world.entities) this.create(entity);
    this.unsubscribe = [
      world.events.on('entitySpawned', ({ entityId }) => {
        const entity = world.entity(entityId);
        if (entity) this.create(entity);
      }),
      world.events.on('entityRemoved', ({ entityId }) => {
        const view = this.views.get(entityId);
        if (!view) return;
        if (view.entity.isAlive || !this.burstsLater) this.remove(entityId);
        else {
          this.views.delete(entityId);
          this.onRemoved?.(view);
          this.dying.set(entityId, view);
        }
      }),
      world.events.on('partChanged', ({ entityId, part, previous, state }) => {
        const view = this.views.get(entityId);
        if (!view) return;
        const node = NODE_OF_PART[part] ?? part;
        if (!SEVERED.has(node)) return;
        const modelPart = view.model.parts.get(node);
        if (!modelPart) return;
        if (state === PartState.Broken) {
          this.tearOff(view, node);
          modelPart.setVisible(false);
        } else if (previous === PartState.Broken) {
          modelPart.setVisible(true);
        }
      }),
    ];
  }

  /** `blend` is how far the frame lies between the last two simulation steps. */
  update(blend: number, dt: number): void {
    for (const { entity, model } of this.views.values()) {
      const { root } = model;
      Vector3.LerpToRef(entity.previousPosition, entity.position, blend, root.position);
      if (root.rotationQuaternion) {
        Quaternion.SlerpToRef(
          entity.previousRotation,
          entity.rotation,
          blend,
          root.rotationQuaternion,
        );
      }
      this.showCondition(entity, model, dt);
    }
    for (const { entity, model } of this.dying.values()) {
      model.root.position.addInPlace(entity.velocity.scaleToRef(dt, step));
    }
    this.moveWrecks(dt);
  }

  /** The hull of a dead ship is gone: takes its model away. */
  burst(entityId: number): void {
    const view = this.dying.get(entityId) ?? this.views.get(entityId);
    if (!view) return;
    if (this.views.delete(entityId)) this.onRemoved?.(view);
    this.dying.delete(entityId);
    view.model.dispose();
  }

  dispose(): void {
    this.isDisposed = true;
    for (const off of this.unsubscribe) off();
    for (const id of [...this.views.keys()]) this.remove(id);
    for (const id of [...this.dying.keys()]) this.burst(id);
    for (const { model } of this.wrecks) model.dispose();
    this.wrecks.length = 0;
  }

  private create(entity: Entity): void {
    const look = this.lookOf(entity);
    if (!look || this.views.has(entity.id) || !entity.isAlive) return;
    if (!this.library.isLoaded(look.model)) {
      // Missions announce their enemies, so this is a late guest: it appears once it is loaded.
      void this.library.load(look.model).then(() => {
        if (!this.isDisposed) this.create(entity);
      });
      return;
    }
    const model = this.library.create(look.model, look.paint);
    model.root.position.copyFrom(entity.position);
    model.root.rotationQuaternion ??= new Quaternion();
    model.root.rotationQuaternion.copyFrom(entity.rotation);
    model.root.scaling.setAll(look.scale ?? 1);
    const view: EntityView = { entity, model };
    this.views.set(entity.id, view);
    this.onCreated?.(view);
  }

  private remove(id: number): void {
    const view = this.views.get(id);
    if (!view) return;
    this.onRemoved?.(view);
    this.views.delete(id);
    view.model.dispose();
  }

  private showCondition(entity: Entity, model: ModelInstance, dt: number): void {
    const { parts } = entity;
    for (const id of parts.ids()) {
      const part = model.parts.get(NODE_OF_PART[id] ?? id);
      if (!part) continue;
      const damage = 1 - parts.conditionOf(id);
      part.setDamage(damp(part.damage, damage, DAMAGE_RESPONSE, dt));
    }
    if (entity instanceof Phantom) {
      for (const part of model.parts.values()) {
        part.setCloak(entity.cloak);
        // Nearly dark while it hunts; the blades light up for the strike.
        part.setStripGlow(1 + 3 * (1 - entity.cloak));
      }
    }
    if (entity instanceof Frigate) this.moveFrigate(entity, model, dt);
    if (!(entity instanceof PlayerShip)) return;
    const { flight } = entity;
    const glow = flight.isBoosting ? 1.9 : 0.35 + flight.throttle * 0.75;
    for (const [id, node] of [
      ['engineL', 'engine_l'],
      ['engineR', 'engine_r'],
    ] as const) {
      const state = parts.stateOf(id);
      // A dying engine coughs.
      const cough =
        state === PartState.Critical ? 0.45 + 0.55 * Math.abs(Math.sin(this.world.time * 23)) : 1;
      model.parts.get(node)?.setEngineGlow(state === PartState.Broken ? 0 : glow * cough);
    }
  }

  /** Guns that follow the player, and shutters that open over the core. */
  private moveFrigate(frigate: Frigate, model: ModelInstance, dt: number): void {
    model.parts.get('core_shutter')?.setVisible(!frigate.isCoreOpen);
    const { player } = this.world;
    if (!player?.isAlive || frigate.stunned > 0) return;
    for (const id of TURRET_IDS) {
      const part = model.parts.get(id);
      if (!part || frigate.parts.stateOf(id) === PartState.Broken) continue;
      const { node } = part;
      player.position.subtractToRef(frigate.position, aim);
      unrotateToRef(aim, frigate.rotation, aim).subtractInPlace(node.position);
      const flat = Math.hypot(aim.x, aim.z);
      const pitch = clamp(Math.atan2(aim.y, flat), -0.5, 0.5);
      Quaternion.RotationYawPitchRollToRef(Math.atan2(aim.x, aim.z), -pitch, 0, facing);
      node.rotationQuaternion ??= new Quaternion();
      Quaternion.SlerpToRef(
        node.rotationQuaternion,
        facing,
        dampFactor(0.35, dt),
        node.rotationQuaternion,
      );
    }
  }

  /** Leaves a loose copy of the part tumbling behind. */
  private tearOff({ entity, model }: EntityView, name: string): void {
    const look = this.lookOf(entity);
    if (!look) return;
    const copy = this.library.create(look.model, look.paint);
    for (const part of copy.parts.values()) part.setVisible(part.name === name);
    copy.root.position.copyFrom(model.root.position);
    copy.root.rotationQuaternion ??= new Quaternion();
    if (model.root.rotationQuaternion) {
      copy.root.rotationQuaternion.copyFrom(model.root.rotationQuaternion);
    }
    const part = copy.part(name);
    part.setDamage(1);
    // The part turns about its own centre once it is free of the ship.
    part.node.setParent(null);
    const away = part.node.position.subtract(entity.position).normalize();
    const turn = 0.02 + (entity.id % 5) * 0.004;
    this.wrecks.push({
      model: copy,
      part,
      velocity: entity.velocity.scale(0.82).addInPlace(away.scaleInPlace(24)),
      spin: Quaternion.RotationYawPitchRoll(turn, turn * 1.7, -turn * 1.2),
      age: 0,
    });
  }

  private moveWrecks(dt: number): void {
    for (let i = this.wrecks.length - 1; i >= 0; i--) {
      const wreck = this.wrecks[i];
      if (!wreck) continue;
      wreck.age += dt;
      if (wreck.age > WRECK_SECONDS) {
        wreck.model.dispose();
        this.wrecks.splice(i, 1);
        continue;
      }
      const { node } = wreck.part;
      node.position.addInPlace(wreck.velocity.scaleToRef(dt, step));
      node.rotationQuaternion?.multiplyInPlace(wreck.spin);
      const shrink = Math.min(1, (WRECK_SECONDS - wreck.age) * 1.5);
      if (shrink < 1) node.scaling.scaleInPlace(0.94);
    }
  }
}

const step = new Vector3();
const aim = new Vector3();
const facing = new Quaternion();
