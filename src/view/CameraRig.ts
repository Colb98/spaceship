import { UniversalCamera } from '@babylonjs/core/Cameras/universalCamera';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Scene } from '@babylonjs/core/scene';

import { Contact, sweepShapes } from '@/gameplay/collision';
import {
  clamp,
  damp,
  dampFactor,
  forwardToRef,
  rotateToRef,
  turnLocal,
  unrotateToRef,
  upToRef,
} from '@/gameplay/mathUtils';
import { CAMERA_DISTANCE, CAMERA_HEIGHT } from '@/gameplay/PlayerShip';
import type { PlayerShip } from '@/gameplay/PlayerShip';
import type { World } from '@/gameplay/World';

const BASE_FOV = 1.02;
const BOOST_FOV = 1.32;
/** Metres the ship slides out of its place per metre per second of speed change. */
const LAG_PER_SPEED = 0.05;
const MAX_LAG = 7;
const MAX_SHAKE_ANGLE = 0.045;
const SHAKE_DECAY = 1.5;
/** Machines at least this large have walls that can stand between the camera and the ship. */
const LARGE_HULL = 100;
/** The camera keeps this distance from walls, metres. */
const CLEARANCE = 1.8;
/** View of the ship in a station: from the side and a little from above. */
const VISIT = { yaw: 0.62, pitch: 0.13, distance: 1.12 } as const;

/**
 * Third-person camera. It turns with the aim at once and lags behind changes of speed, so the
 * ship leans out of its place when it accelerates, dodges or boosts.
 */
export class CameraRig {
  readonly camera: UniversalCamera;
  private readonly orientation = new Quaternion();
  /** 0 turns shaking off, 1 is the designed strength. */
  shakeScale = 1;
  distanceScale = 1;
  /** Metres per second at which something else carries the ship: wind, a cough, a current. */
  carried = 0;
  /** Looks from ahead of the ship at what is behind it. */
  isLookingBack = false;

  /** 0 in flight, 1 while the ship stands in a station and the camera takes a look at it. */
  private visit = 0;
  private readonly laggedVelocity = new Vector3();
  private readonly aim = new Quaternion();
  private fov = BASE_FOV;
  private trauma = 0;
  private shakeTime = 0;
  private readonly kick = new Vector3();

  constructor(scene: Scene) {
    this.camera = new UniversalCamera('mainCamera', Vector3.Zero(), scene);
    this.camera.inputs.clear();
    this.camera.minZ = 1.5;
    this.camera.maxZ = 90_000;
    this.camera.fov = BASE_FOV;
    this.camera.rotationQuaternion = this.orientation;
  }

  /** Adds shake. Amounts add up to at most 1; the picture moves with the square of the sum. */
  shake(amount: number, direction?: Vector3): void {
    this.trauma = clamp(this.trauma + amount, 0, 1);
    if (direction) this.kick.addInPlace(direction.scale(amount * 1.6 * this.shakeScale));
  }

  /** Forgets all motion, for cuts and mission starts. */
  snap(player: PlayerShip): void {
    this.laggedVelocity.copyFrom(player.velocity);
    this.trauma = 0;
    this.kick.setAll(0);
    this.fov = BASE_FOV;
  }

  /**
   * The ship went through a portal and flies on in another direction. Whatever lags behind turns
   * with it, so the picture goes on as if space had no seam.
   */
  carry(turn: Quaternion): void {
    rotateToRef(this.laggedVelocity, turn, this.laggedVelocity);
    rotateToRef(this.kick, turn, this.kick);
  }

  update(world: World, player: PlayerShip, blend: number, dt: number): void {
    const { camera } = this;
    Vector3.LerpToRef(player.previousPosition, player.position, blend, shipPosition);
    Quaternion.SlerpToRef(player.previousAim, player.flight.aim, blend, this.aim);
    if (this.isLookingBack) turnLocal(this.aim, 'y', Math.PI);
    this.lookAtDockedShip(player, dt);

    Vector3.LerpToRef(
      this.laggedVelocity,
      player.velocity,
      dampFactor(0.22, dt),
      this.laggedVelocity,
    );
    this.laggedVelocity.subtractToRef(player.velocity, lag).scaleInPlace(LAG_PER_SPEED);
    const lagLength = lag.length();
    if (lagLength > MAX_LAG) lag.scaleInPlace(MAX_LAG / lagLength);
    // Sideways lag would pull the ship off the line of the crosshair, so it counts for less.
    unrotateToRef(lag, this.aim, lag);
    lag.x *= 0.55;
    lag.y *= 0.4;
    rotateToRef(lag, this.aim, lag);

    forwardToRef(this.aim, forward);
    upToRef(this.aim, up);
    const distance = CAMERA_DISTANCE * this.distanceScale * (1 + (VISIT.distance - 1) * this.visit);
    pivot.copyFrom(shipPosition).addInPlace(up.scaleToRef(CAMERA_HEIGHT, scratch));
    wanted.copyFrom(pivot).addInPlace(forward.scaleToRef(-distance, scratch)).addInPlace(lag);

    this.kick.scaleInPlace(1 - dampFactor(0.09, dt));
    wanted.addInPlace(this.kick);
    this.keepOutside(world);
    camera.position.copyFrom(wanted);

    const speed = player.velocity.length() + this.carried;
    const { maxSpeed, boostSpeed } = player.flight.stats;
    const rush = clamp((speed - maxSpeed * 0.6) / (boostSpeed - maxSpeed * 0.6), 0, 1);
    this.fov = damp(this.fov, BASE_FOV + (BOOST_FOV - BASE_FOV) * rush, 0.18, dt);
    camera.fov = this.fov;

    this.orientation.copyFrom(this.aim);
    this.applyShake(this.orientation, dt, rush);
  }

  /** Swings round to the side while the ship is in the bay, and back in time for the take-off. */
  private lookAtDockedShip(player: PlayerShip, dt: number): void {
    const isParked = player.docking?.phase === 'service';
    this.visit = damp(this.visit, isParked ? 1 : 0, isParked ? 0.75 : 0.4, dt);
    if (this.visit < 0.001) return;
    turnLocal(this.aim, 'y', VISIT.yaw * this.visit);
    turnLocal(this.aim, 'x', VISIT.pitch * this.visit);
  }

  private applyShake(rotation: Quaternion, dt: number, rush: number): void {
    this.trauma = Math.max(0, this.trauma - SHAKE_DECAY * dt);
    this.shakeTime += dt;
    const t = this.shakeTime;
    const strength = (this.trauma ** 2 + rush * 0.035) * MAX_SHAKE_ANGLE * this.shakeScale;
    if (strength < 1e-5) return;
    turnLocal(rotation, 'x', strength * wobble(t * 23, 1.3));
    turnLocal(rotation, 'y', strength * wobble(t * 21, 4.7));
    turnLocal(rotation, 'z', strength * 1.4 * wobble(t * 19, 8.1));
  }

  /** Pulls the camera forward when a wall, rock or planet stands between it and the ship. */
  private keepOutside(world: World): void {
    const hit = world.obstacles.sweep(pivot, wanted, CLEARANCE, contact);
    let share = hit ? contact.distance : 1;
    for (const entity of world.entities) {
      const { boundingRadius, position, shapes } = entity;
      if (boundingRadius < LARGE_HULL || !entity.isAlive) continue;
      const reach = boundingRadius + CAMERA_DISTANCE * 2;
      if (Vector3.DistanceSquared(position, pivot) > reach * reach) continue;
      if (sweepShapes(pivot, wanted, CLEARANCE, shapes, entity, contact)) {
        share = Math.min(share, contact.distance);
      }
    }
    for (const body of world.bodies) {
      const reach = body.radius + 4;
      wanted.subtractToRef(body.position, scratch);
      const distance = scratch.length();
      if (distance < reach) wanted.addInPlace(scratch.scaleInPlace(reach / distance - 1));
    }
    share = Math.max(share, 0.25);
    if (share < 1) Vector3.LerpToRef(pivot, wanted, share, wanted);
  }
}

/** Smooth pseudo noise in -1..1. */
function wobble(t: number, phase: number): number {
  return (Math.sin(t + phase) + Math.sin(t * 1.73 + phase * 2.1) + Math.sin(t * 2.61 + phase)) / 3;
}

const shipPosition = new Vector3();
const lag = new Vector3();
const forward = new Vector3();
const up = new Vector3();
const pivot = new Vector3();
const wanted = new Vector3();
const scratch = new Vector3();
const contact = new Contact();
