import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Scene } from '@babylonjs/core/scene';

import { BlackBox } from '@/gameplay/BlackBox';
import { AbandonedStation, Collector, SentryGun, Turbine } from '@/gameplay/Derelict';
import { Revenant } from '@/gameplay/enemies/Revenant';
import type { Entity } from '@/gameplay/Entity';
import { PulsarBeam } from '@/gameplay/hazards/PulsarBeam';
import { ReactorWreck } from '@/gameplay/HeatTrace';
import { clamp, damp, rotateToRef } from '@/gameplay/mathUtils';
import type { World } from '@/gameplay/World';
import type { EntityViews } from '@/view/EntityViews';
import { CableView } from '@/world/render/places/CableView';
import { MarkLights } from '@/world/render/places/MarkLights';
import { PulsarBeamView } from '@/world/render/places/PulsarBeamView';

const CYAN = new Color3(0.3, 0.85, 1);
const AMBER = new Color3(1, 0.55, 0.14);
const WHITE = new Color3(0.8, 0.92, 1);
const FIRE = new Color3(1, 0.42, 0.1);
const RIFT = new Color3(0.5, 0.3, 1);

/** Small things of a mission that carry a light, to be found among a thousand wrecks. */
const BEACONS: Readonly<Record<string, { color: Color3; radius: number; pace: number }>> = {
  prop_recorder: { color: AMBER, radius: 9, pace: 2.4 },
  prop_fuel_cell: { color: CYAN, radius: 16, pace: 1.6 },
  prop_black_box: { color: AMBER, radius: 3.5, pace: 4 },
  prop_scrap_heap: { color: RIFT, radius: 10, pace: 0.8 },
};
/** Strips of a station without power, and with one, two and three of its systems running. */
const STATION_LIGHT = [0, 0.22, 0.6, 1.15] as const;

/** Views of chapter 6: the beam of the neutron star, the tow cable, and lights in the dark. */
export class GraveyardViews {
  /** 0 to 1 while the beam is on the ship in the open. */
  flash = 0;
  /** 0 to 1 while the beam passes, covered or not. */
  rumble = 0;
  private beam: { hazard: PulsarBeam; view: PulsarBeamView } | null = null;
  private readonly cable: CableView;
  private readonly lights: MarkLights;
  private readonly glow = new Map<number, number>();

  constructor(
    private readonly world: World,
    private readonly scene: Scene,
    private readonly views: EntityViews,
  ) {
    this.cable = new CableView(scene);
    this.lights = new MarkLights(scene, 40);
  }

  /** `openness` is the share of the sky that the camera sees: the beam stays outside of hulls. */
  update(blend: number, dt: number, openness: number): void {
    const { world, lights } = this;
    this.updateBeam(openness);
    lights.begin();
    let isTowing = false;
    for (const entity of world.entities) {
      if (!entity.isAlive) continue;
      Vector3.LerpToRef(entity.previousPosition, entity.position, blend, place);
      const beacon = BEACONS[entity.kind];
      if (beacon) {
        const beat = 0.35 + 0.65 * Math.max(0, Math.sin(world.time * beacon.pace + entity.id)) ** 6;
        lights.add('ball', place, beacon.radius, beacon.color, beat);
      }
      if (entity instanceof BlackBox) isTowing = this.showCable(entity, blend);
      else if (entity instanceof ReactorWreck) this.showReactor(entity);
      else if (entity instanceof Collector) this.showCollector(entity);
      else if (entity instanceof Turbine) this.showTurbine(entity);
      else if (entity instanceof SentryGun && entity.isActive) {
        lights.add('ball', place, 8, CYAN, 0.8);
      } else if (entity instanceof AbandonedStation) this.lightStation(entity, dt);
      else if (entity instanceof Revenant) this.showRevenant(entity);
    }
    if (!isTowing) this.cable.hide();
    lights.end(world.time);
  }

  dispose(): void {
    this.beam?.view.dispose();
    this.cable.dispose();
    this.lights.dispose();
  }

  private updateBeam(openness: number): void {
    const { world } = this;
    const hazard = PulsarBeam.of(world);
    if (!hazard) {
      this.beam?.view.update(0, 0, 0);
      this.flash = 0;
      this.rumble = 0;
      return;
    }
    if (this.beam?.hazard !== hazard) {
      this.beam?.view.dispose();
      const { star, way, halfWidth } = hazard;
      this.beam = { hazard, view: new PulsarBeamView(this.scene, star, way, halfWidth) };
    }
    this.beam.view.update(hazard.placeAt(world.time), clamp(openness, 0.04, 1), world.time);
    this.rumble = hazard.glare * 0.55;
    this.flash = hazard.isPlayerCovered ? 0 : hazard.glare;
  }

  private showCable(box: BlackBox, blend: number): boolean {
    const { player } = this.world;
    if (!player || !box.isTowedBy(player)) return false;
    Vector3.LerpToRef(player.previousPosition, player.position, blend, hook);
    rotateToRef(offset.set(0, -0.6, -4.5), player.rotation, offset);
    hook.addInPlace(offset);
    const slack = Math.max(0, 15 - Vector3.Distance(hook, place)) * 0.3;
    this.cable.show(hook, place, slack, this.world.time);
    return true;
  }

  private showReactor(reactor: ReactorWreck): void {
    if (!reactor.isBurning) {
      this.lights.add('ball', place, 9, AMBER, 0.25);
      return;
    }
    const flicker = 0.85 + 0.15 * Math.sin(this.world.time * 31) * Math.sin(this.world.time * 17);
    this.lights.add('ball', place, 95, FIRE, 0.9 * flicker);
    this.lights.add('ball', place, 34, WHITE, 0.8 * flicker);
  }

  private showCollector({ charge, openness }: Collector): void {
    this.lights.add('ball', place, 12 + 16 * charge, CYAN, 0.15 + 0.35 * openness + 0.7 * charge);
  }

  /** Lights on the rim of the wheel: the faster it turns, the more of them run around. */
  private showTurbine(turbine: Turbine): void {
    const wheel = this.views.views.get(turbine.id)?.model.parts.get('wheel')?.node;
    if (wheel) {
      wheel.rotationQuaternion ??= new Quaternion();
      Quaternion.RotationAxisToRef(Vector3.Forward(), turbine.angle, wheel.rotationQuaternion);
    }
    for (let i = 0; i < 6; i++) {
      const angle = turbine.angle + (i / 6) * 2 * Math.PI;
      offset.set(Math.cos(angle), Math.sin(angle), 0).scaleInPlace(turbine.radius * 0.82);
      rotateToRef(offset, turbine.rotation, offset).addInPlace(place);
      this.lights.add('ball', offset, 9, CYAN, 0.12 + 0.9 * turbine.spin);
    }
  }

  private showRevenant(ace: Revenant): void {
    if (ace.isGone) return;
    if (ace.mood === 'mend') this.lights.add('ball', place, 34, RIFT, 1);
    else if (ace.mood === 'reel') this.lights.add('ball', place, 20, AMBER, 0.7);
  }

  private lightStation(station: AbandonedStation, dt: number): void {
    const wanted = STATION_LIGHT[station.power] ?? 1;
    const glow = damp(this.glow.get(station.id) ?? 0, wanted, 0.9, dt);
    this.glow.set(station.id, glow);
    // Tired tubes: they stutter while the light comes up.
    const stutter =
      Math.abs(wanted - glow) > 0.05 && Math.sin(this.world.time * 43) > 0.4 ? 0.3 : 1;
    this.views.views.get(station.id)?.model.setStripGlow(glow * stutter);
  }
}

/** Whether the mission has anything of what these views draw. */
export function belongsToGraveyard(world: World, kinds: readonly string[]): boolean {
  return (
    PulsarBeam.of(world) !== null ||
    kinds.some((kind) => GRAVEYARD_KINDS.has(kind)) ||
    world.entities.some((entity: Entity) => entity instanceof AbandonedStation)
  );
}

const GRAVEYARD_KINDS: ReadonlySet<string> = new Set([
  'prop_recorder',
  'prop_black_box',
  'prop_fuel_cell',
  'prop_collector',
  'boss_revenant',
]);

const place = new Vector3();
const hook = new Vector3();
const offset = new Vector3();
