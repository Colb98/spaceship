import { Color3 } from '@babylonjs/core/Maths/math.color';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';

import { PartState, SHIP_PART_NODES } from '@/contracts/parts';
import type { ShipPartId } from '@/contracts/parts';
import { damp } from '@/gameplay/mathUtils';
import { Phantom } from '@/gameplay/enemies/Phantom';
import { PlayerShip } from '@/gameplay/PlayerShip';
import type { World } from '@/gameplay/World';
import type { EntityView } from '@/view/EntityViews';
import type { EngineTrail } from '@/vfx/EngineTrail';
import type { PartEmitter, PartEmitterKind } from '@/vfx/PartEmitters';
import type { VfxDirector } from '@/vfx/VfxDirector';

/** What pours out of a damaged part, for the critical and the broken state. */
const LEAKS: Readonly<
  Record<ShipPartId, readonly [critical: PartEmitterKind[], broken: PartEmitterKind[]]>
> = {
  wingL: [['sparks'], ['arcs', 'smoke']],
  wingR: [['sparks'], ['arcs', 'smoke']],
  engineL: [['smoke'], ['fire', 'smoke']],
  engineR: [['smoke'], ['fire', 'smoke']],
  canopy: [['sparks'], ['plasma']],
  weapons: [['sparks'], ['arcs', 'smoke']],
  hull: [['arcs', 'plasma'], ['fire']],
};
const ALIEN_FLAME = new Color3(0.62, 0.16, 1);
/** Aliens whose light is not violet. */
const FLAMES: Readonly<Record<string, Color3>> = {
  alien_minelayer: new Color3(0.22, 1, 0.3),
  alien_stormcaller: new Color3(0.4, 0.55, 1),
  alien_ace: new Color3(1, 0.42, 0.62),
};
const PLAYER_FLAME = new Color3(0.16, 0.5, 1);
const FUEL_FLAME = new Color3(1, 0.45, 0.12);
const MAX_ALIEN_LEAKS = 3;

interface ShipState {
  view: EntityView;
  trails: { trail: EngineTrail; part: string }[];
  leaks: Map<string, PartEmitter[]>;
}

/** Engine flames of every ship, and smoke, fire and sparks from damaged parts. */
export class ShipEffects {
  private readonly ships = new Map<number, ShipState>();
  private readonly unsubscribe: () => void;

  constructor(
    world: World,
    private readonly vfx: VfxDirector,
  ) {
    this.unsubscribe = world.events.on('partChanged', ({ entityId, part, state }) => {
      const ship = this.ships.get(entityId);
      if (ship) this.showLeak(ship, part, state);
    });
  }

  add(view: EntityView): void {
    const { entity, model } = view;
    const isPlayer = entity instanceof PlayerShip;
    const ship: ShipState = { view, trails: [], leaks: new Map() };
    for (const [name, node] of model.points) {
      if (!name.startsWith('exhaust')) continue;
      const trail = this.vfx.createEngineTrail(node, {
        color:
          FLAMES[entity.kind] ??
          (entity.faction === 'alien' ? ALIEN_FLAME : isPlayer ? PLAYER_FLAME : FUEL_FLAME),
        // Bands behind a whole swarm would hide the swarm.
        hasRibbon: isPlayer || entity.boundingRadius > 7,
      });
      const side = /_(l|r)$/.exec(name)?.[1];
      ship.trails.push({ trail, part: side ? `engine_${side}` : 'engine' });
    }
    if (isPlayer) {
      this.vfx.addGhosts(entity.id, model.root);
      const { flight } = entity;
      for (const name of ['beacon_wing_l', 'beacon_wing_r']) {
        const node = model.points.get(name);
        if (!node) continue;
        this.vfx.createWingVapour(node, () => {
          const turn = Math.hypot(flight.turnVelocity.x, flight.turnVelocity.y);
          return Math.max(0, turn / flight.stats.turnRate - 0.45) * 1.6;
        });
      }
    }
    this.ships.set(entity.id, ship);
    for (const id of entity.parts.ids()) this.showLeak(ship, id, entity.parts.stateOf(id));
  }

  remove(view: EntityView): void {
    const ship = this.ships.get(view.entity.id);
    if (!ship) return;
    for (const { trail } of ship.trails) trail.dispose();
    for (const emitters of ship.leaks.values()) for (const emitter of emitters) emitter.dispose();
    this.ships.delete(view.entity.id);
  }

  update(dt: number): void {
    for (const { view, trails } of this.ships.values()) {
      const { entity } = view;
      const isPlayer = entity instanceof PlayerShip;
      const speed = entity.velocity.length();
      const throttle = isPlayer
        ? 0.25 + entity.flight.throttle * 0.75
        : Math.min(1, speed / 220 + 0.25);
      const boost = isPlayer && entity.flight.isBoosting ? 1 : 0;
      for (const { trail, part } of trails) {
        const id = isPlayer ? (part === 'engine_l' ? 'engineL' : 'engineR') : part;
        const state = entity.parts.stateOf(id);
        const isHidden = entity instanceof Phantom && entity.cloak > 0.4;
        trail.isVisible = state !== PartState.Broken && entity.isAlive && !isHidden;
        trail.throttle = throttle;
        trail.boost = damp(trail.boost, boost, boost > trail.boost ? 0.07 : 0.22, dt);
        trail.damage = state === PartState.Critical ? 0.7 : state === PartState.Scratched ? 0.2 : 0;
      }
    }
  }

  dispose(): void {
    this.unsubscribe();
    for (const { view } of [...this.ships.values()]) this.remove(view);
  }

  private showLeak(ship: ShipState, part: string, state: PartState): void {
    for (const emitter of ship.leaks.get(part) ?? []) emitter.dispose();
    ship.leaks.delete(part);
    if (state < PartState.Critical) return;
    const { entity, model } = ship.view;
    const isPlayer = entity instanceof PlayerShip;
    if (!isPlayer && ship.leaks.size >= MAX_ALIEN_LEAKS) return;
    const isBroken = state === PartState.Broken;
    const kinds: readonly PartEmitterKind[] = isPlayer
      ? LEAKS[part as ShipPartId][isBroken ? 1 : 0]
      : isBroken
        ? ['fire']
        : ['smoke'];
    const nodeName = isPlayer ? SHIP_PART_NODES[part as ShipPartId] : part;
    const anchor = model.points.get(`smoke_${nodeName}`) ?? model.parts.get(nodeName)?.node;
    if (!anchor) return;
    // The part itself may be gone; whatever leaks belongs to the ship.
    const node = new TransformNode(`leak_${part}`, model.root.getScene());
    node.parent = model.root;
    node.position.copyFrom(anchor.position);
    const size = isPlayer ? 1 : Math.min(8, Math.max(1, entity.boundingRadius / 9));
    const emitters = kinds.map((kind) =>
      this.vfx.createPartEmitter(node, kind, { size, velocity: entity.velocity }),
    );
    ship.leaks.set(part, emitters);
  }
}
