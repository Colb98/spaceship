import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { PartState } from '@/contracts/parts';
import { damp } from '@/gameplay/mathUtils';
import type { Entity } from '@/gameplay/Entity';
import { PlayerShip } from '@/gameplay/PlayerShip';
import type { World } from '@/gameplay/World';

import type { ModelInstance, ModelLibrary, ModelName, ModelPart } from './ModelLibrary';
import { moveRig } from './rigs';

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

/**
 * Parts that fly off when they break. The engine of a fighter stays: the wing hangs on it.
 * `kind/part` is for one kind of entity alone.
 */
const SEVERED = new Set([
  ...['wing_l', 'wing_r', 'lens', 'coil', 'sac', 'door', 'hammer', 'ladle'],
  ...['plate_1', 'plate_2', 'plate_3', 'plate_4', 'cargo_1', 'cargo_2', 'cargo_3'],
  ...['dish_1', 'dish_2', 'dish_3', 'cooler_1', 'cooler_2', 'cooler_3', 'cooler_4'],
  ...['strut_1', 'strut_2', 'strut_3', 'strut_4', 'horn'],
  ...['prism_1', 'prism_2', 'prism_3', 'prism_4'],
  ...['leg_1', 'leg_2', 'leg_3', 'leg_4', 'leg_5', 'leg_6'],
  ...['projector_1', 'projector_2', 'projector_3', 'projector_4', 'hangar'],
  ...['battery_1', 'battery_2', 'battery_3', 'battery_4', 'battery_5', 'battery_6'],
  // Chapter 6. The Revenant loses his engine as well: it was never his.
  ...['claw', 'boss_revenant/engine'],
  // Chapter 10. Their petals and fingers go with them, see rigs/crown.ts.
  ...['generator_1', 'generator_2', 'generator_3', 'generator_4', 'generator_5', 'generator_6'],
  ...['clamp_1', 'clamp_2', 'clamp_3'],
]);
/** Large ships: their engines sit on arms of their own and break off with them. */
const LOSES_ENGINES = /^(ship_|alien_cruiser)/;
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
  /** Radians per second about each axis. */
  spin: Vector3;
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
        const isEngine = node.startsWith('engine_') && LOSES_ENGINES.test(view.entity.kind);
        const isSevered = SEVERED.has(node) || SEVERED.has(`${view.entity.kind}/${node}`);
        if (!isSevered && !isEngine) return;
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
    moveRig(entity, model, this.world, dt);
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
    const turn = 1.2 + (entity.id % 5) * 0.24;
    this.wrecks.push({
      model: copy,
      part,
      velocity: entity.velocity.scale(0.82).addInPlace(away.scaleInPlace(24)),
      spin: new Vector3(turn * 1.7, turn, -turn * 1.2),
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
      const { x, y, z } = wreck.spin;
      Quaternion.RotationYawPitchRollToRef(y * dt, x * dt, z * dt, turned);
      node.rotationQuaternion?.multiplyInPlace(turned);
      const shrink = Math.min(1, (WRECK_SECONDS - wreck.age) * 1.5);
      if (shrink < 1) node.scaling.scaleInPlace(Math.exp(-3.7 * dt));
    }
  }
}

const step = new Vector3();
const turned = new Quaternion();
