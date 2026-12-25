import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { GameEvents } from '@/contracts/events';
import { JammerImage } from '@/gameplay/enemies/Jammer';
import type { Entity } from '@/gameplay/Entity';
import { SENSOR_RANGE, SensorBuoy } from '@/gameplay/SensorBuoy';
import { PULSE_RANGE } from '@/gameplay/Visibility';
import { ELECTRIC } from '@/vfx/electric';
import { GlowKind } from '@/vfx/Glows';
import { setScaled } from '@/vfx/recipes';
import { RingKind } from '@/vfx/Rings';
import { ShellKind } from '@/vfx/Shells';

import type { HazardContext, HazardView } from './HazardContext';

/** Metres behind the front in which rocks and hulls keep glowing. */
const ECHO_TRAIL = 170;
const SWEEP_PAUSE = 1.6;
const SWEEP_SECONDS = 1.3;
const CAPACITY = 16;

interface Wave {
  kind: ShellKind;
  readonly position: Vector3;
  /** Moves the wave along while it grows. */
  host: Entity | null;
  color: Color3;
  birth: number;
  life: number;
  from: number;
  to: number;
  power: number;
  trail: number;
  seed: number;
}

/**
 * Balls of energy that grow: the radar pulse with the echoes it calls back, sweeps of the
 * sensor buoys, and every electric discharge.
 */
export class Pulses implements HazardView {
  private readonly waves: Wave[] = [];
  private readonly sensors: readonly SensorBuoy[];
  private readonly images: readonly JammerImage[];
  private readonly nextSweep = new Map<number, number>();
  private lastRadius = 0;
  private readonly unsubscribe: (() => void)[];

  constructor(private readonly context: HazardContext) {
    const { world, roster } = context;
    this.sensors = roster.of(SensorBuoy);
    this.images = roster.of(JammerImage);
    this.unsubscribe = [
      world.events.on('blast', ({ position, radius, damage }) => {
        if (damage !== 'electric') return;
        const life = 0.3 + Math.sqrt(radius) * 0.018;
        this.add(
          ShellKind.Discharge,
          position,
          null,
          ELECTRIC,
          life,
          radius * 0.2,
          radius,
          2.6,
          26,
        );
      }),
      world.events.on('abilityUsed', (event) => {
        this.onAbility(event);
      }),
    ];
  }

  /** A shell that grows from one radius to another. */
  add(
    kind: ShellKind,
    position: Vector3,
    host: Entity | null,
    color: Color3,
    life: number,
    from: number,
    to: number,
    power: number,
    trail = 0,
  ): void {
    if (this.waves.length >= CAPACITY) this.waves.shift();
    const { vfx } = this.context;
    this.waves.push({
      kind,
      position: position.clone(),
      host,
      color,
      birth: vfx.birth,
      life,
      from,
      to,
      power,
      trail,
      seed: (vfx.birth * 3.7) % 9,
    });
  }

  update(now: number, _dt: number, blend: number): void {
    const { shells, rings } = this.context.volumes;
    this.showRadar(blend);
    this.showSensors(now);
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const wave = this.waves[i];
      if (!wave) continue;
      const x = (now - wave.birth) / wave.life;
      if (x >= 1) {
        this.waves.splice(i, 1);
        continue;
      }
      if (x < 0) continue;
      if (wave.host?.isAlive) {
        Vector3.LerpToRef(wave.host.previousPosition, wave.host.position, blend, wave.position);
      }
      const grown = 1 - (1 - x) ** 2.4;
      const radius = wave.from + (wave.to - wave.from) * grown;
      const left = (1 - x) ** 1.4;
      const { kind, position, color, power, trail, seed } = wave;
      shells.add(kind, position, radius, color, power * left, x, trail, seed);
      if (kind === ShellKind.Discharge && radius < 700) {
        rings.add(RingKind.Line, position, UP, radius, color, power * left * 0.5, 0.012);
      }
    }
  }

  dispose(): void {
    for (const stop of this.unsubscribe) stop();
  }

  private showRadar(blend: number): void {
    const { world, volumes, vfx } = this.context;
    const pulse = world.visibility?.pulse;
    if (!pulse) {
      this.lastRadius = 0;
      return;
    }
    // The simulation only knows the radius after its last step.
    const step =
      this.lastRadius > 0 && pulse.radius > this.lastRadius ? pulse.radius - this.lastRadius : 25;
    const radius = Math.max(1, pulse.radius - step * (1 - blend));
    const left = Math.max(0, 1 - pulse.radius / PULSE_RANGE);
    const power = 0.25 + 0.95 * left ** 0.7;
    const x = 1 - left;
    volumes.shells.add(ShellKind.Pulse, pulse.origin, radius, RADAR, power, x, ECHO_TRAIL, 0.2);
    this.callEchoes(pulse.origin, this.lastRadius, pulse.radius);
    this.lastRadius = pulse.radius;
    if (radius < 260) vfx.kit.distortion?.addHaze(pulse.origin, UP, 1, radius * 0.5, 0.05);
  }

  /** Whatever answers the pulse flashes back, so that the eye finds it in the fog. */
  private callEchoes(origin: Vector3, from: number, to: number): void {
    const { world, vfx } = this.context;
    if (to <= from || (world.player && world.visibility?.isJammed(world.player.position))) return;
    const { glows } = vfx.kit;
    for (const entity of world.entities) {
      if (entity.faction !== 'alien') continue;
      const distance = Vector3.Distance(entity.position, origin);
      if (distance < from || distance >= to) continue;
      const { spec } = glows;
      const size = Math.max(entity.boundingRadius * 2.2, distance * 0.035);
      spec.position.copyFrom(entity.position);
      spec.drift.copyFrom(entity.velocity);
      spec.kind = GlowKind.Shell;
      spec.heatShare = 0;
      for (let i = 0; i < 3; i++) {
        spec.life = 1.1;
        spec.startSize = size * 0.2;
        spec.endSize = size * 1.5;
        spec.fade = 1.2;
        setScaled(spec.tint, RADAR, 5);
        glows.emit(vfx.birth + i * 0.45);
      }
      spec.kind = GlowKind.Soft;
      spec.life = 1.6;
      spec.startSize = size * 0.7;
      spec.endSize = size * 0.4;
      setScaled(spec.tint, RADAR, 3);
      glows.emit(vfx.birth);
    }
    for (const image of this.images) {
      const distance = Vector3.Distance(image.position, origin);
      if (distance < from || distance >= to) continue;
      // A false picture is torn by the wave from one side to the other.
      this.add(ShellKind.Static, image.position, null, NOISE, 0.8, 70, 30, 5);
    }
  }

  private showSensors(now: number): void {
    const { rings } = this.context.volumes;
    for (const sensor of this.sensors) {
      if (!sensor.isAlive) continue;
      if (!sensor.isSweeping) {
        this.nextSweep.delete(sensor.id);
        if (sensor.isReady) {
          // Awake and waiting: a slow ring, so that it is found in the fog.
          const x = (now * 0.35 + sensor.id * 0.3) % 1;
          rings.add(RingKind.Line, sensor.position, UP, 10 + 45 * x, FRIEND, (1 - x) * 0.7, 0.03);
        }
        continue;
      }
      rings.add(RingKind.Sweep, sensor.position, UP, 170, FRIEND, 1.1, 0.006);
      const next = this.nextSweep.get(sensor.id) ?? 0;
      if (now < next) continue;
      this.nextSweep.set(sensor.id, now + SWEEP_PAUSE);
      this.add(
        ShellKind.Pulse,
        sensor.position,
        null,
        FRIEND,
        SWEEP_SECONDS,
        8,
        SENSOR_RANGE,
        0.8,
        120,
      );
    }
  }

  private onAbility({ ability, entityId, position }: GameEvents['abilityUsed']): void {
    if (ability !== 'radarPulse') return;
    const { vfx, world } = this.context;
    this.lastRadius = 0;
    const { spec } = vfx.kit.glows;
    spec.kind = GlowKind.Shell;
    spec.position.copyFrom(position);
    spec.drift.copyFrom(world.entity(entityId)?.velocity ?? position.scale(0));
    spec.life = 0.35;
    spec.startSize = 6;
    spec.endSize = 60;
    spec.fade = 1.6;
    spec.heatShare = 0;
    setScaled(spec.tint, RADAR, 5);
    vfx.kit.glows.emit(vfx.birth);
    vfx.kit.lights.flash(vfx.birth, position, spec.drift, RADAR, 1500, 0.4);
  }
}

const UP = new Vector3(0, 1, 0);
const RADAR = new Color3(0.32, 0.86, 1);
const FRIEND = new Color3(0.25, 1, 0.72);
const NOISE = new Color3(0.75, 0.55, 1);
