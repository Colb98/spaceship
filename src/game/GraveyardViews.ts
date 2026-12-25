import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Scene } from '@babylonjs/core/scene';

import { BlackBox } from '@/gameplay/BlackBox';
import { AbandonedStation } from '@/gameplay/Derelict';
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
const FIRE = new Color3(1, 0.42, 0.1);
const RIFT = new Color3(0.5, 0.3, 1);

/**
 * Halo around the lamps of small things that have to be found among a thousand wrecks: the lamps
 * themselves belong to the models, but a kilometre away they are smaller than a pixel.
 */
const BEACONS: Readonly<Record<string, { color: Color3; radius: number; pace: number }>> = {
  prop_recorder: { color: AMBER, radius: 4, pace: 2.4 },
  prop_fuel_cell: { color: CYAN, radius: 9, pace: 1.6 },
  prop_scrap_heap: { color: RIFT, radius: 7, pace: 0.8 },
};
/** Strips of a station without power, and with one, two and three of its systems running. */
const STATION_LIGHT = [0, 0.22, 0.6, 1.15] as const;

/** Views of chapter 6: the beam of the neutron star, the tow cable, and halos in the dark. */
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
      else if (entity instanceof AbandonedStation) this.lightStation(entity, dt);
      else if (entity instanceof Revenant && entity.mood === 'mend') {
        lights.add('ball', place, 15, RIFT, 0.5);
      }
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

  /** From the eye bolt of the box to the ship that tows it, or to the thief that stole it. */
  private showCable(box: BlackBox, blend: number): boolean {
    const { carrier } = box;
    if (!carrier) return false;
    Vector3.LerpToRef(carrier.previousPosition, carrier.position, blend, hook);
    const isThief = carrier !== this.world.player;
    rotateToRef(offset.copyFrom(isThief ? BELLY : TAIL), carrier.rotation, offset);
    hook.addInPlace(offset);
    const gap = Vector3.Distance(hook, place);
    Vector3.LerpToRef(place, hook, Math.min(1, EYE_BOLT / Math.max(gap, 0.1)), eye);
    this.cable.show(hook, eye, Math.max(0, 15 - gap) * 0.3, this.world.time);
    return true;
  }

  /** The fire itself is part of the model; this is the glow of the gas around it. */
  private showReactor(reactor: ReactorWreck): void {
    if (!reactor.isBurning) return;
    const flicker = 0.85 + 0.15 * Math.sin(this.world.time * 31) * Math.sin(this.world.time * 17);
    this.lights.add('ball', place, 80, FIRE, 0.7 * flicker);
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

/** Where the cable leaves a ship, and the belly of a scavenger. */
const TAIL = new Vector3(0, -0.6, -4.5);
const BELLY = new Vector3(0, -2.6, -2.4);
/** Metres from the middle of the black box to its eye bolt. */
const EYE_BOLT = 4.9;

const place = new Vector3();
const hook = new Vector3();
const eye = new Vector3();
const offset = new Vector3();
