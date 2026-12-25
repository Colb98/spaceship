import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { Jammer, JammerImage } from '@/gameplay/enemies/Jammer';
import { damp } from '@/gameplay/mathUtils';
import type { JamSource } from '@/gameplay/Visibility';
import { GlowKind } from '@/vfx/Glows';
import { setScaled } from '@/vfx/recipes';
import { RingKind } from '@/vfx/Rings';
import { ShellKind } from '@/vfx/Shells';

import { Emission } from './HazardContext';
import type { HazardContext, HazardView } from './HazardContext';

interface Zone {
  radius: number;
  presence: number;
  isPresent: boolean;
  readonly position: Vector3;
}

/** Areas without radar: a torn border of static, waves from the mast, sparks of noise inside. */
export class JammingZones implements HazardView {
  private readonly zones = new Map<JamSource, Zone>();
  private readonly jammers: readonly Jammer[];
  private readonly images: readonly JammerImage[];
  private readonly noise = new Emission();
  private inside = 0;

  constructor(private readonly context: HazardContext) {
    this.jammers = context.roster.of(Jammer);
    this.images = context.roster.of(JammerImage);
  }

  update(now: number, dt: number): void {
    const { world, volumes } = this.context;
    const { visibility, player } = world;
    for (const zone of this.zones.values()) zone.isPresent = false;
    if (visibility) {
      for (const source of visibility.jammers) {
        let zone = this.zones.get(source);
        if (!zone) {
          const { position } = source;
          zone = { radius: source.jamRadius * 0.6, presence: 0, isPresent: true, position };
          this.zones.set(source, zone);
        }
        zone.isPresent = true;
        zone.radius = damp(zone.radius, source.jamRadius, 0.5, dt);
      }
    }
    for (const [source, zone] of this.zones) {
      zone.presence = damp(zone.presence, zone.isPresent ? 1 : 0, 0.5, dt);
      if (!zone.isPresent) zone.radius *= 1 - Math.min(1, dt * 1.6);
      if (!zone.isPresent && zone.presence < 0.02) this.zones.delete(source);
      volumes.shells.add(ShellKind.Static, zone.position, zone.radius, HAZE, zone.presence * 0.9);
    }
    for (const jammer of this.jammers) {
      this.showWaves(jammer.position, now, jammer.stunned > 0 ? 0.2 : jammer.jamRadius / 1150);
    }
    for (const image of this.images) this.showWaves(image.position, now, 1);
    const isJammed = player?.isAlive === true && (visibility?.isJammed(player.position) ?? false);
    this.inside = damp(this.inside, isJammed ? 1 : 0, 0.35, dt);
    this.spitNoise(now, dt);
  }

  /** Rings that leave the dishes, one after the other. */
  private showWaves(position: Vector3, now: number, strength: number): void {
    const { rings } = this.context.volumes;
    place.copyFrom(position);
    place.y += 22;
    for (let i = 0; i < 3; i++) {
      const x = (now * 0.42 + i / 3) % 1;
      const power = strength * (1 - x) ** 1.5 * Math.min(1, x * 6);
      rings.add(RingKind.Dashes, place, UP, 45 + 330 * x, HAZE, power * 1.1, 0.012);
    }
  }

  /** Short ticks of light around the ship: the instruments see things that are not there. */
  private spitNoise(now: number, dt: number): void {
    if (this.inside < 0.05) return;
    const { kit } = this.context;
    const { rng, glows, frame } = kit;
    const { spec } = glows;
    for (let i = this.noise.due(55 * this.inside, dt); i > 0; i--) {
      kit.anyDirectionToRef(spec.position).scaleInPlace(rng.range(40, 260)).addInPlace(frame.eye);
      frame.eyeForward.scaleAndAddToRef(170, spec.position);
      const isBar = rng.next() < 0.6;
      spec.kind = isBar ? GlowKind.Streak : GlowKind.Arc;
      spec.drift.copyFrom(frame.eyeVelocity);
      spec.life = rng.range(0.04, 0.13);
      spec.startSize = spec.endSize = isBar ? rng.range(3, 16) : 1.4;
      kit.anyDirectionToRef(spec.axis).scaleInPlace(rng.range(4, 14));
      spec.fade = 0.2;
      spec.heatShare = 0;
      setScaled(spec.tint, rng.next() < 0.5 ? HAZE : COLD, rng.range(0.6, 2.2) * this.inside);
      glows.emit(now);
    }
  }
}

const UP = new Vector3(0, 1, 0);
const HAZE = new Color3(0.62, 0.4, 1);
const COLD = new Color3(0.45, 0.85, 1);
const place = new Vector3();
