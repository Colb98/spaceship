import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { GameEvents } from '@/contracts/events';
import type { Telegraph } from '@/contracts/telegraph';
import { EchoCrystal } from '@/gameplay/Mirror';
import { RESONANCE_RADIUS, ResonantCrystal } from '@/gameplay/ResonantCrystal';
import { damp } from '@/gameplay/mathUtils';
import { emitExplosion } from '@/vfx/explosions';
import { glitter } from '@/vfx/impacts';
import { setScaled } from '@/vfx/recipes';
import { RingKind } from '@/vfx/Rings';

import type { HazardContext, HazardView } from './HazardContext';

/** A crystal that was shot and rings until it bursts. */
interface Ringing {
  readonly id: number;
  readonly position: Vector3;
  startsAt: number;
  landsAt: number;
}

/** Crystals under tension that ring before they burst, and echo crystals that wait for light. */
export class Crystals implements HazardView {
  private readonly resonant: readonly ResonantCrystal[];
  private readonly echoes: readonly EchoCrystal[];
  private readonly ringing: Ringing[] = [];
  private readonly strain = new WeakMap<ResonantCrystal, number>();
  private readonly echoLight = new Map<number, number>();
  private readonly unsubscribe: (() => void)[];

  constructor(private readonly context: HazardContext) {
    const { roster, world } = context;
    this.resonant = roster.of(ResonantCrystal);
    this.echoes = roster.of(EchoCrystal);
    this.unsubscribe = [
      world.events.on('telegraphStarted', ({ telegraph }) => {
        const ringing = this.ringing.find(({ id }) => id === telegraph.ownerId);
        if (ringing) ringing.landsAt = telegraph.landsAt;
      }),
      world.events.on('beamFired', ({ end, damage }) => {
        if (damage !== 'laser') return;
        for (const echo of this.echoes) {
          if (Vector3.Distance(echo.position, end) < echo.lightRadius + 6)
            this.echoLight.set(echo.id, 1);
        }
      }),
    ];
  }

  /** It does not blow up when it is shot: it holds together and rings until the warning is over. */
  holdsTogether({ entityId, position }: GameEvents['explosion']): boolean {
    const { world, vfx } = this.context;
    if (!(world.entity(entityId) instanceof ResonantCrystal)) return false;
    const { birth } = vfx;
    this.ringing.push({
      id: entityId,
      position: position.clone(),
      startsAt: birth,
      landsAt: birth + 1.1,
    });
    return true;
  }

  claims({ ownerId, shape }: Telegraph): boolean {
    const index = this.ringing.findIndex(({ id }) => id === ownerId);
    if (index < 0 || shape.kind !== 'sphere') return false;
    this.ringing.splice(index, 1);
    const { kit, vfx } = this.context;
    const { birth } = vfx;
    const { center, radius } = shape;
    vfx.burstHull(ownerId);
    emitExplosion(kit, {
      birth,
      position: center,
      velocity: STILL,
      size: radius / 5.2,
      surface: 'crystal',
      isExact: true,
    });
    // Splinters fill the whole ball that was announced.
    glitter(kit, birth, center, STILL, UP, SONG, 9, radius * 0.045, 320, 40);
    kit.distortion?.shock(birth, center, STILL, 20, radius * 1.15, 0.5, 1, 0.08);
    vfx.feelBlast(center, radius * 0.4, 1);
    return true;
  }

  update(now: number, dt: number): void {
    const { volumes, kit } = this.context;
    const { rings } = volumes;
    for (const crystal of this.resonant) {
      const wanted = 1 - crystal.parts.conditionOf('hull');
      const strain = damp(this.strain.get(crystal) ?? 0, wanted, 0.15, dt);
      this.strain.set(crystal, strain);
      // At rest a slow double beat, like something that would like to break.
      const beat = Math.max(0, Math.sin(now * 2.4 + crystal.id)) ** 6;
      rings.flare(crystal.position, 58, SONG, 0.45 + 0.7 * beat + 2 * strain);
      const x = (now * 0.4 + crystal.id * 0.37) % 1;
      rings.add(
        RingKind.Line,
        crystal.position,
        UP,
        22 + 40 * x,
        SONG,
        (1 - x) * (0.35 + 1.4 * strain),
        0.02,
      );
      if (strain < 0.05 || kit.rng.next() > dt * 30 * strain) continue;
      this.sing(crystal.position, now, 26);
    }
    for (const { position, startsAt, landsAt } of this.ringing) {
      const x = Math.min(1, Math.max(0, (now - startsAt) / Math.max(landsAt - startsAt, 0.1)));
      // The tone climbs: rings follow each other faster and faster.
      const clock = x * 3 + x * x * x * 9;
      for (let i = 0; i < 4; i++) {
        const y = (clock + i / 4) % 1;
        const radius = 18 + (RESONANCE_RADIUS * 0.42 - 18) * y;
        const tilt = i * 0.9 + 0.3;
        normal.set(Math.sin(tilt), Math.cos(tilt), Math.sin(tilt * 2.3)).normalize();
        rings.add(RingKind.Line, position, normal, radius, SONG, (1 - y) * (0.6 + 1.2 * x), 0.018);
      }
      const shiver = 0.75 + 0.25 * Math.sin(now * (60 + 90 * x));
      // Bright, but never so much that the red ball around it is lost.
      rings.flare(position, 46 + 26 * x, SONG, (1.1 + 1.7 * x * x) * shiver);
      kit.lights.flash(now, position, STILL, SONG, 6000 + 40_000 * x, 0.06);
      if (kit.rng.next() < dt * (30 + 130 * x)) this.sing(position, now, 24 + 26 * x);
    }
    for (const echo of this.echoes) {
      const light = damp(this.echoLight.get(echo.id) ?? 0, 0, 0.4, dt);
      this.echoLight.set(echo.id, light);
      const { position, lightRadius } = echo;
      kit.frame.eye.subtractToRef(position, normal).normalize();
      // Like the eye of a cat it always shines back at whoever looks, in rings that close.
      const phase = (now * 0.28 + echo.id * 0.31) % 1;
      rings.add(
        RingKind.Inwards,
        position,
        normal,
        lightRadius * 1.12,
        ECHO,
        0.42 + 3 * light,
        0.012,
        phase,
      );
      rings.flare(position, lightRadius * 1.5, ECHO, 0.55 + 6 * light);
      if (light > 0.02) kit.lights.flash(now, position, STILL, ECHO, 60_000 * light, 0.06);
    }
  }

  dispose(): void {
    for (const stop of this.unsubscribe) stop();
  }

  /** Splinters of light jump off the facets. */
  private sing(position: Vector3, now: number, radius: number): void {
    const { kit } = this.context;
    const { rng, sparks } = kit;
    const { spec } = sparks;
    kit.anyDirectionToRef(spec.velocity);
    spec.velocity.scaleToRef(radius, spec.position).addInPlace(position);
    spec.velocity.scaleInPlace(rng.range(20, 70));
    spec.drift.setAll(0);
    spec.drag = 3;
    spec.life = rng.range(0.2, 0.6);
    spec.width = 0.14;
    spec.heat = 1;
    spec.curl = 0;
    setScaled(spec.tint, SONG, 1);
    spec.tintShare = 1;
    sparks.emit(now);
  }
}

const UP = new Vector3(0, 1, 0);
const STILL = new Vector3();
const SONG = new Color3(0.5, 0.92, 1);
const ECHO = new Color3(0.78, 0.82, 1);
const normal = new Vector3();
