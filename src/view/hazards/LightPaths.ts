import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { LightBeam } from '@/gameplay/hazards/LightBeam';
import { damp } from '@/gameplay/mathUtils';
import { glitter } from '@/vfx/impacts';
import { ShaftKind } from '@/vfx/LightShafts';
import { flash, sparkFan } from '@/vfx/recipes';
import { RingKind } from '@/vfx/Rings';

import { Emission } from './HazardContext';
import type { HazardContext, HazardView } from './HazardContext';

/** A leg ends in a crystal when the next one starts within this distance, metres. */
const SAME_PLACE = 3;

/** The steady light of the lighthouse over its mirrors, and flares where beams are bent. */
export class LightPaths implements HazardView {
  private readonly burning = new Emission();
  private presence = 0;
  private charge = 0;
  private arrival = 0;
  private hush = 0;
  private readonly lastEnd = new Vector3(0, -1e6, 0);
  private lastAt = -1;
  private readonly unsubscribe: () => void;

  constructor(private readonly context: HazardContext) {
    this.unsubscribe = context.world.events.on(
      'beamFired',
      ({ origin, end, damage, radius, seconds, ownerId }) => {
        if (damage !== 'laser' || seconds < 0.2) return;
        const { time } = context.world;
        const isBent = this.lastAt === time && Vector3.Distance(this.lastEnd, origin) < SAME_PLACE;
        if (isBent) this.flare(origin, radius, ownerId === 0 ? LAMP : PRISM);
        this.lastEnd.copyFrom(end);
        this.lastAt = time;
      },
    );
  }

  update(now: number, dt: number): void {
    const { world, volumes } = this.context;
    let light: LightBeam | null = null;
    for (const hazard of world.hazards) if (hazard instanceof LightBeam) light = hazard;
    this.presence = damp(this.presence, light?.isActive ? 1 : 0, 0.5, dt);
    if (!light) return;
    const { path } = light;
    this.charge = damp(this.charge, light.charge, light.charge > this.charge ? 0.12 : 0.3, dt);
    this.arrival = damp(this.arrival, path.hasArrived ? 1 : 0, 0.2, dt);
    const { charge } = this;
    // It breathes at rest and trembles while the lens gathers its full strength.
    const beat = 1 + 0.05 * Math.sin(now * 2.1) + 0.16 * charge * Math.sin(now * 34);
    // Once the red line lies on the path the steady light steps back, or it would drown it.
    const isAnnounced = light.charge >= 1;
    this.hush = damp(this.hush, isAnnounced ? 1 : 0, isAnnounced ? 0.12 : 0.4, dt);
    const power = this.presence * beat * (0.8 + 0.7 * charge);
    const ray = power * (1 - 0.8 * this.hush);
    volumes.rings.flare(light.origin, 62 + 60 * charge, LAMP, power * 1.6);
    volumes.rings.add(
      RingKind.Iris,
      light.origin,
      light.direction,
      27,
      LAMP,
      power * 0.7,
      0.03,
      0.35 + 0.65 * charge,
    );
    for (let i = 0; i < path.count; i++) {
      const leg = path.legs[i];
      if (!leg) continue;
      const { origin, direction, length, radius } = leg;
      const wide = radius * (1 + 0.25 * charge);
      const left = 1 - i * 0.05;
      volumes.shafts.add(
        ShaftKind.Ray,
        origin,
        direction,
        length,
        wide,
        wide,
        LAMP,
        ray * left,
        charge,
        i * 0.7,
      );
      this.lightHulls(origin, direction, length, power);
      if (length > 6000) continue;
      direction.scaleToRef(length - 1, end).addInPlace(origin);
      const isEnd = i === path.count - 1;
      if (!isEnd) {
        // On the mirror: a hard glare, and a thin ring that lies on the plate.
        volumes.rings.flare(end, 46 + 40 * charge, LAMP, power * 1.5);
        const mirror = path.bouncedOff[i];
        if (mirror && 'face' in mirror) {
          volumes.rings.add(RingKind.Line, end, mirror.face, 17, LAMP, power * 0.8, 0.05);
        }
      } else if (path.hasArrived) this.burn(end, direction, now, dt, power);
    }
  }

  dispose(): void {
    this.unsubscribe();
  }

  /** The light eats into whatever it was sent to. */
  private burn(at: Vector3, direction: Vector3, now: number, dt: number, power: number): void {
    const { volumes, kit } = this.context;
    const { rng, sparks } = kit;
    volumes.rings.flare(at, 55 + 45 * this.charge, LAMP, power * 1.5 * this.arrival);
    kit.lights.flash(now, at, STILL, LAMP, 30_000 * power, 0.07, 0.2);
    for (let i = this.burning.due(70 + 260 * this.charge, dt); i > 0; i--) {
      const { spec } = sparks;
      direction.scaleToRef(-1, back);
      kit.aroundToRef(back, 1, spec.velocity).scaleInPlace(rng.range(15, 90));
      spec.position.copyFrom(at);
      spec.drift.setAll(0);
      spec.drag = 1.4;
      spec.life = rng.range(0.4, 1.3);
      spec.width = 0.15;
      spec.heat = 1.05;
      spec.curl = 0.03;
      spec.tintShare = 0;
      sparks.emit(now);
    }
  }

  /** A ship next to the beam shines on the side that faces it. */
  private lightHulls(origin: Vector3, direction: Vector3, length: number, power: number): void {
    const { world, kit } = this.context;
    const { player } = world;
    if (!player) return;
    player.position.subtractToRef(origin, back);
    const along = Math.min(length, Math.max(0, Vector3.Dot(back, direction)));
    direction.scaleToRef(along, at).addInPlace(origin);
    const gap = Vector3.Distance(at, player.position);
    if (gap > 170) return;
    kit.lights.flash(kit.frame.now, at, STILL, LAMP, 2600 * power * (1 - gap / 170), 0.07);
  }

  /** Where a strong beam is thrown back, splinters of its light fly off the facets. */
  private flare(at2: Vector3, radius: number, color: Color3): void {
    const { kit, vfx } = this.context;
    const { birth } = vfx;
    flash(kit, birth, at2, STILL, radius * 3.4, color, 8, 0.2);
    kit.lights.flash(birth, at2, STILL, color, 900 * radius * radius, 0.6);
    glitter(kit, birth, at2, STILL, UP, color, 3 + radius * 0.4, 1 + radius * 0.25, 90, 40);
    sparkFan(kit, birth, at2, STILL, {
      count: 60,
      direction: UP,
      spread: 40,
      slowest: 30,
      fastest: 40 + radius * 26,
      shortest: 0.15,
      longest: 0.5,
      width: 0.1 + radius * 0.012,
      tint: color,
      tintShare: 1,
    });
  }
}

const UP = new Vector3(0, 1, 0);
const STILL = new Vector3();
/** Old lamp behind glass: warm white, told apart at once from everything alien. */
const LAMP = new Color3(1, 0.74, 0.38);
const PRISM = new Color3(0.72, 0.6, 1);
const end = new Vector3();
const at = new Vector3();
const back = new Vector3();
