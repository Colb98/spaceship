import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { GameEvents } from '@/contracts/events';
import type { Entity } from '@/gameplay/Entity';
import { damp, forwardToRef, rotateToRef, unrotateToRef } from '@/gameplay/mathUtils';
import { MUZZLES } from '@/gameplay/PlayerShip';
import type { PlayerShip } from '@/gameplay/PlayerShip';
import { FlipbookLayer } from '@/vfx/flipbooks';
import { WARM } from '@/vfx/recipes';

import { Emission, hasGunFrost, placeOf, turnOf } from './HazardContext';
import type { HazardContext, HazardView } from './HazardContext';

const CAPACITY = 28;
const SECONDS = 15;
const FADE_SECONDS = 4;
/** Hulls from this radius on keep marks as well: there is room to see them. */
const LARGE_HULL = 26;

interface Mark {
  host: Entity | null;
  /** In the space of the host. */
  readonly position: Vector3;
  readonly normal: Vector3;
  radius: number;
  birth: number;
  seed: number;
}

/** What fights leave on a hull: burnt spots that cool down, and guns that steam. */
export class HullMarks implements HazardView {
  private readonly marks: Mark[] = Array.from({ length: CAPACITY }, () => ({
    host: null,
    position: new Vector3(),
    normal: new Vector3(0, 1, 0),
    radius: 1,
    birth: 0,
    seed: 0,
  }));
  private readonly steam = new Emission();
  private cursor = 0;
  private hot = 0;
  private readonly unsubscribe: () => void;

  constructor(private readonly context: HazardContext) {
    this.unsubscribe = context.world.events.on('hit', (event) => {
      this.onHit(event);
    });
  }

  update(now: number, dt: number, blend: number): void {
    const { decals } = this.context.volumes;
    const { eye } = this.context.kit.frame;
    for (const mark of this.marks) {
      const { host } = mark;
      if (!host) continue;
      const age = now - mark.birth;
      if (age > SECONDS || !host.isAlive) {
        mark.host = null;
        continue;
      }
      if (age < 0) continue;
      placeOf(host, blend, place);
      turnOf(host, blend, turn);
      rotateToRef(mark.position, turn, at).addInPlace(place);
      if (Vector3.DistanceSquared(at, eye) > (mark.radius * 700) ** 2) continue;
      rotateToRef(mark.normal, turn, normal);
      const left = Math.min(1, (SECONDS - age) / FADE_SECONDS);
      decals.scorch(at, normal, mark.radius, age, left, this.turnAround(), mark.seed);
    }
    this.showGuns(now, dt, blend);
  }

  dispose(): void {
    this.unsubscribe();
  }

  private onHit({
    targetId,
    surface,
    damage,
    position,
    normal: n,
    severity,
    isDeflected,
  }: GameEvents['hit']): void {
    const { world, vfx } = this.context;
    const target = world.entity(targetId);
    if (!target || surface !== 'metal' || damage === 'collision') return;
    // Fires that eat on inside have no place on the outside.
    if (damage === 'corrosive') return;
    const isPlayer = target === world.player;
    if (!isPlayer && target.boundingRadius < LARGE_HULL) return;
    const mark = this.marks[this.cursor];
    this.cursor = (this.cursor + 1) % CAPACITY;
    if (!mark) return;
    mark.host = target;
    mark.birth = vfx.birth;
    mark.seed = (this.cursor * 0.37) % 5;
    const size = isPlayer ? 0.95 + 1.8 * Math.sqrt(severity) : 2 + 5 * Math.sqrt(severity);
    mark.radius = isDeflected ? size * 0.6 : size;
    position.subtractToRef(target.position, mark.position);
    unrotateToRef(mark.position, target.rotation, mark.position);
    unrotateToRef(n, target.rotation, mark.normal);
  }

  /**
   * Angle between the axes that the mark gets from its normal and those of the hull. Without it
   * the soot would turn on the spot whenever the ship rolls.
   */
  private turnAround(): number {
    Vector3.CrossToRef(normal, Math.abs(normal.y) < 0.9 ? UP : RIGHT, side);
    side.normalize();
    Vector3.CrossToRef(normal, side, up);
    forwardToRef(turn, ahead);
    if (Math.abs(Vector3.Dot(ahead, normal)) > 0.9) rotateToRef(UP, turn, ahead);
    return Math.atan2(Vector3.Dot(ahead, up), Vector3.Dot(ahead, side));
  }

  /** Overheated barrels glow and let off steam until they may fire again. */
  private showGuns(now: number, dt: number, blend: number): void {
    const { world, kit, volumes } = this.context;
    const { player } = world;
    const isHot = player?.isAlive === true && player.isOverheated && !hasGunFrost(world);
    this.hot = damp(this.hot, isHot ? 1 : 0, isHot ? 0.08 : 0.4, dt);
    if (!player?.isAlive || this.hot < 0.03) return;
    placeOf(player, blend, place);
    turnOf(player, blend, turn);
    forwardToRef(turn, ahead);
    for (const { offset } of MUZZLES) {
      rotateToRef(offset, turn, at).addInPlace(place);
      volumes.rings.flare(at, 2.4, WARM, 1.5 * this.hot * Math.max(0.2, player.heat));
      kit.distortion?.addHaze(at, UP, 5, 1.4, 0.16 * this.hot);
    }
    for (let i = this.steam.due(64 * this.hot, dt); i > 0; i--) this.puff(player, i, now, dt);
  }

  private puff(player: PlayerShip, index: number, now: number, dt: number): void {
    const { puffs, rng } = this.context.kit;
    const { spec } = puffs;
    const { offset } = MUZZLES[index % MUZZLES.length] ?? MUZZLES[0] ?? { offset: UP };
    rotateToRef(offset, turn, spec.position).addInPlace(place);
    ahead.scaleAndAddToRef(rng.range(-2.6, 0.6), spec.position);
    rotateToRef(UP, turn, spec.velocity).scaleInPlace(rng.range(2.5, 6));
    // Hardly slower than the ship, or it would blow into the camera.
    player.velocity.scaleToRef(0.985, spec.drift);
    spec.layer = FlipbookLayer.SmokeA;
    spec.from = rng.range(0.05, 0.25);
    spec.to = 0.95;
    spec.drag = 1.2;
    spec.life = rng.range(0.3, 0.65);
    spec.startSize = 0.3;
    spec.endSize = rng.range(0.9, 1.7);
    spec.angle = rng.range(0, Math.PI * 2);
    spec.spin = rng.range(-1.4, 1.4);
    spec.isMirrored = rng.next() < 0.5;
    spec.tint.set(0.62, 0.64, 0.68);
    spec.opacity = 0.3 * this.hot;
    spec.heat = 0;
    spec.power = 0;
    spec.erosion = 1;
    puffs.emit(now - rng.next() * dt);
  }
}

const UP = new Vector3(0, 1, 0);
const RIGHT = new Vector3(1, 0, 0);
const place = new Vector3();
const at = new Vector3();
const normal = new Vector3();
const side = new Vector3();
const up = new Vector3();
const ahead = new Vector3();
const turn = new Quaternion();
