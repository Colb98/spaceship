import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { RiftAnchor } from '@/gameplay/enemies/RiftAnchor';
import { TurningGravity } from '@/gameplay/hazards/TurningGravity';
import { damp, rotateToRef } from '@/gameplay/mathUtils';
import type { Portal, PortalMouth } from '@/gameplay/PortalSystem';
import { setScaled } from '@/vfx/recipes';
import { RingKind } from '@/vfx/Rings';
import { ShellKind } from '@/vfx/Shells';

import type { HazardContext, HazardView } from './HazardContext';

/** Tips of the three claws, in the frame of the anchor. */
const CLAWS = [0, 1, 2].map((i) => {
  const angle = (i * 2 * Math.PI) / 3;
  return new Vector3(Math.sin(angle) * 16, 21, Math.cos(angle) * 16);
});
const ORB_RADIUS = 9;
/** An anchor this close to a rift holds it open, metres. */
const HOLD = 330;
/** Lines of force that stream away with the pull, and how long they are at full strength. */
const STREAMS = 5;
const STREAM_LENGTH = 210;
const SIGHT = 2600;

interface State {
  open: number;
}

/**
 * The orbs of folded space that hold rifts open and bend gravity. Closed they only glow through
 * their claws, open they blaze, and threads of force show what they hold.
 */
export class RiftAnchors implements HazardView {
  private readonly anchors: readonly RiftAnchor[];
  private readonly states = new WeakMap<RiftAnchor, State>();

  constructor(private readonly context: HazardContext) {
    this.anchors = context.roster.of(RiftAnchor);
  }

  update(now: number, dt: number): void {
    if (this.anchors.length === 0) return;
    const { world, volumes, kit } = this.context;
    let gravity: TurningGravity | null = null;
    for (const hazard of world.hazards) if (hazard instanceof TurningGravity) gravity = hazard;
    for (const anchor of this.anchors) {
      if (!anchor.isAlive) continue;
      let state = this.states.get(anchor);
      if (!state) {
        state = { open: anchor.isOpen ? 1 : 0 };
        this.states.set(anchor, state);
      }
      state.open = damp(state.open, anchor.isOpen ? 1 : 0, 0.3, dt);
      const { orb } = anchor;
      const { open } = state;
      const far = Vector3.Distance(orb, kit.frame.eye);
      if (far > SIGHT) {
        volumes.rings.flare(orb, 60, FOLD, 0.6 + open);
        continue;
      }
      const hurt = 1 - anchor.parts.conditionOf('core');
      // It breathes, and the more it is hurt the more it shivers.
      const beat = 1 + 0.12 * Math.sin(now * 2.3 + anchor.id) + hurt * 0.35 * Math.sin(now * 37);
      const { rings, shells } = volumes;
      shells.add(ShellKind.Skin, orb, ORB_RADIUS * (0.98 + 0.05 * beat), FOLD, 0.7 + 1.1 * open);
      rings.flare(orb, (20 + 15 * open) * beat, FOLD, 0.55 + 0.75 * open);
      kit.lights.flash(now, orb, STILL, FOLD, (1300 + 4200 * open) * beat, 0.07, 0.2);
      if (far < 900) kit.distortion?.addHaze(orb, UP, 1, 15, 0.22 + 0.3 * open);
      if (open > 0.03) this.showOpen(orb, open, hurt, now);
      this.arc(anchor, open, now, dt);
      const held = this.riftNear(anchor);
      if (held) this.hold(anchor, held.portal, held.mouth, open);
      else if (gravity) this.stream(anchor, gravity, open);
    }
  }

  /** The way in is free: rings that close on the orb, gold like every weak spot. */
  private showOpen(orb: Vector3, open: number, hurt: number, now: number): void {
    const { volumes, kit } = this.context;
    kit.frame.eye.subtractToRef(orb, way).normalize();
    volumes.rings.add(
      RingKind.Iris,
      orb,
      way,
      ORB_RADIUS * 1.9,
      WEAK_SPOT,
      1.5 * open,
      0.034,
      1 - 0.6 * hurt,
      now * 0.3,
    );
    volumes.rings.add(
      RingKind.Inwards,
      orb,
      way,
      ORB_RADIUS * 4,
      FOLD,
      0.4 * open,
      0.012,
      (now * 0.55) % 1,
    );
  }

  /** Sparks jump from the claws to the orb between them. */
  private arc(anchor: RiftAnchor, open: number, now: number, dt: number): void {
    const { kit } = this.context;
    const { rng, lightning } = kit;
    if (rng.next() > dt * (7 + 16 * open)) return;
    const claw = CLAWS[rng.int(0, CLAWS.length - 1)];
    if (!claw) return;
    const { spec } = lightning;
    rotateToRef(claw, anchor.rotation, spec.from).addInPlace(anchor.position);
    kit.anyDirectionToRef(way);
    way.scaleToRef(ORB_RADIUS * 0.9, spec.to).addInPlace(anchor.orb);
    spec.width = 0.14;
    spec.wander = 3.2;
    spec.arms = 0.4;
    spec.life = rng.range(0.08, 0.2);
    setScaled(spec.tint, FOLD, 8);
    lightning.emit(now);
  }

  private riftNear({ orb }: RiftAnchor): { portal: Portal; mouth: PortalMouth } | null {
    for (const portal of this.context.world.portals.active) {
      if (portal.kind !== 'rift') continue;
      for (const mouth of portal.mouths) {
        if (Vector3.DistanceSquared(mouth.position, orb) < HOLD * HOLD) return { portal, mouth };
      }
    }
    return null;
  }

  /** Threads that pull at the rim of a rift. */
  private hold(anchor: RiftAnchor, portal: Portal, mouth: PortalMouth, open: number): void {
    const { threads } = this.context.volumes;
    const { orb } = anchor;
    // The place on the rim that is nearest to the anchor, and one to either side of it.
    Quaternion.InverseToRef(mouth.rotation, inverse);
    orb.subtractToRef(mouth.position, way);
    rotateToRef(way, inverse, way);
    const angle = Math.atan2(way.y, way.x);
    for (let i = -2; i <= 2; i++) {
      const at = angle + i * 0.33;
      way.set(Math.cos(at) * portal.radius, Math.sin(at) * portal.radius, 0);
      rotateToRef(way, mouth.rotation, end).addInPlace(mouth.position);
      threads
        .style(0.4 - Math.abs(i) * 0.07, 1.4, i * 0.02, -1.5, 26)
        .add(
          orb,
          end,
          FOLD,
          (0.95 - Math.abs(i) * 0.2) * (0.75 + 0.5 * open),
          (anchor.id * 0.3 + i * 0.21 + 2) % 1,
        );
    }
  }

  /** Lines of force along the pull that the anchor makes. */
  private stream(anchor: RiftAnchor, gravity: TurningGravity, open: number): void {
    const { threads } = this.context.volumes;
    const { orb } = anchor;
    gravity.pullAtToRef(orb, way);
    // The well is the orb itself: there is no way to show then.
    const isWell = gravity.well !== null && Vector3.Distance(gravity.well, orb) < 5;
    const strength = isWell ? 0 : way.length();
    if (strength < 5) return;
    way.scaleInPlace(1 / strength);
    const share = Math.min(1, strength / 65);
    Vector3.CrossToRef(way, Math.abs(way.y) < 0.9 ? UP : RIGHT, side);
    side.normalize();
    Vector3.CrossToRef(way, side, other);
    for (let i = 0; i < STREAMS; i++) {
      const angle = (i / STREAMS) * Math.PI * 2 + anchor.id;
      const long = STREAM_LENGTH * share * (0.65 + 0.35 * Math.sin(i * 2.4 + anchor.id) ** 2);
      side.scaleToRef(Math.cos(angle), start);
      other.scaleAndAddToRef(Math.sin(angle), start);
      start.scaleToRef(long * 0.22, end);
      start.scaleInPlace(ORB_RADIUS * 0.9);
      start.addInPlace(orb);
      way.scaleAndAddToRef(long, end);
      end.addInPlace(orb);
      threads
        .style(0.34, 2.6, 0.05, 1.6, 38)
        .add(start, end, FOLD, share * (0.4 + 0.35 * open), (i * 0.19 + anchor.id * 0.13) % 1);
    }
  }
}

/** Folded space: the cold light of the cracks. */
const FOLD = new Color3(0.26, 0.78, 1);
const WEAK_SPOT = new Color3(1, 0.74, 0.3);
const UP = new Vector3(0, 1, 0);
const RIGHT = new Vector3(1, 0, 0);
const STILL = new Vector3();
const way = new Vector3();
const side = new Vector3();
const other = new Vector3();
const start = new Vector3();
const end = new Vector3();
const inverse = new Quaternion();
