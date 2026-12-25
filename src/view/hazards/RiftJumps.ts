import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { Blinker } from '@/gameplay/enemies/Blinker';
import { damp } from '@/gameplay/mathUtils';
import { GlowKind } from '@/vfx/Glows';
import { DAMAGE_COLORS } from '@/vfx/palette';
import { flash, setScaled, sparkFan } from '@/vfx/recipes';
import { RingKind } from '@/vfx/Rings';

import type { HazardContext, HazardView } from './HazardContext';

/** Seconds the place of arrival glows before the jump, as in the simulation. */
const NOTICE = 0.7;

interface Jump {
  readonly last: Vector3;
  since: number;
  open: number;
}

/** Ships that jump through space: the glow where they will come out, and the jump itself. */
export class RiftJumps implements HazardView {
  private readonly blinkers: readonly Blinker[];
  private readonly jumps = new Map<number, Jump>();
  private readonly unsubscribe: () => void;

  constructor(private readonly context: HazardContext) {
    this.blinkers = context.roster.of(Blinker);
    this.unsubscribe = context.world.events.on('abilityUsed', ({ ability, entityId, position }) => {
      if (ability === 'blink') this.leap(entityId, position);
    });
  }

  update(now: number, dt: number): void {
    const { volumes, kit, world } = this.context;
    const { rings } = volumes;
    for (const blinker of this.blinkers) {
      let jump = this.jumps.get(blinker.id);
      if (!jump) {
        jump = { last: blinker.position.clone(), since: -1, open: 0 };
        this.jumps.set(blinker.id, jump);
      }
      const { arrival } = blinker;
      if (arrival && jump.since < 0) jump.since = now;
      if (!arrival) jump.since = -1;
      jump.open = damp(jump.open, arrival ? 1 : 0, 0.12, dt);
      jump.last.copyFrom(blinker.position);
      if (!arrival) continue;
      const x = Math.min(1, (now - jump.since) / NOTICE);
      kit.frame.eye.subtractToRef(arrival, way).normalize();
      // Space folds inwards here, tighter and brighter until the ship is through.
      rings.flare(arrival, 24 + 44 * x, RIFT, 0.8 + 5 * x * x);
      rings.add(
        RingKind.Inwards,
        arrival,
        way,
        58 - 16 * x,
        RIFT,
        0.7 + 1.5 * x,
        0.024,
        (x * 2.4) % 1,
      );
      rings.add(RingKind.Dashes, arrival, way, 40 - 26 * x, RIFT, 0.6 + 1.6 * x, 0.04);
      kit.distortion?.addHaze(arrival, UP, 1, 30, 0.5 * x);
      kit.lights.flash(now, arrival, STILL, RIFT, 9000 * x, 0.06);
      // The ship itself frays: sparks run from it to the fold.
      rings.flare(blinker.position, 22 + 18 * x, RIFT, 0.5 + 1.8 * x);
      if (kit.rng.next() > dt * 80 * x) continue;
      const { spec } = kit.sparks;
      kit.anyDirectionToRef(at).scaleInPlace(kit.rng.range(24, 60));
      spec.position.copyFrom(arrival).addInPlace(at);
      spec.life = 0.35;
      at.scaleToRef(-1 / spec.life, spec.velocity);
      spec.drift.setAll(0);
      spec.drag = 0;
      spec.width = 0.12;
      spec.heat = 1;
      spec.curl = 0.02;
      setScaled(spec.tint, RIFT, 1);
      spec.tintShare = 1;
      kit.sparks.emit(now);
    }
    for (const id of this.jumps.keys()) if (!world.entity(id)) this.jumps.delete(id);
  }

  dispose(): void {
    this.unsubscribe();
  }

  private leap(entityId: number, to: Vector3): void {
    const { kit, vfx, world } = this.context;
    const { birth } = vfx;
    const from = this.jumps.get(entityId)?.last;
    const velocity = world.entity(entityId)?.velocity ?? STILL;
    flash(kit, birth, to, velocity, 26, RIFT, 9, 0.14);
    kit.lights.flash(birth, to, velocity, RIFT, 22_000, 0.4);
    kit.distortion?.shock(birth, to, velocity, 3, 62, 0.4, 0.9, 0.1);
    sparkFan(kit, birth, to, velocity, SPLASH);
    const { spec } = kit.glows;
    spec.kind = GlowKind.Shell;
    spec.position.copyFrom(to);
    spec.drift.copyFrom(velocity);
    spec.life = 0.4;
    spec.startSize = 4;
    spec.endSize = 40;
    spec.fade = 1.5;
    spec.heatShare = 0;
    setScaled(spec.tint, RIFT, 5);
    kit.glows.emit(birth);
    if (!from) return;
    // The hole it left falls shut, and a thread hangs between the two places for a blink.
    flash(kit, birth, from, STILL, 16, RIFT, 6, 0.12);
    kit.distortion?.shock(birth, from, STILL, 34, 2, 0.35, 0.8, 0.12);
    sparkFan(kit, birth, from, STILL, SPLASH);
    const { spec: thread } = kit.lightning;
    thread.from.copyFrom(from);
    thread.to.copyFrom(to);
    thread.width = 0.22;
    thread.wander = 7;
    thread.arms = 0;
    thread.life = 0.22;
    setScaled(thread.tint, RIFT, 6);
    kit.lightning.emit(birth);
  }
}

const UP = new Vector3(0, 1, 0);
const STILL = new Vector3();
const RIFT = DAMAGE_COLORS.rift;
const SPLASH = {
  count: 70,
  direction: UP,
  spread: 40,
  slowest: 6,
  fastest: 90,
  shortest: 0.2,
  longest: 0.6,
  width: 0.07,
  tint: RIFT,
  tintShare: 1,
  scatter: 4,
};
const at = new Vector3();
const way = new Vector3();
