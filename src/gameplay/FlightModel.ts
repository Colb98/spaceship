import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { PilotCommand } from '@/contracts/command';

import {
  clamp,
  damp,
  dampFactor,
  forwardToRef,
  rightToRef,
  rotationErrorToRef,
  smoothstep,
  turnLocal,
} from './mathUtils';

/** How a hull flies. Upgrades and hull types change these numbers. */
export interface FlightStats {
  /** Metres per second at full throttle. */
  maxSpeed: number;
  boostSpeed: number;
  strafeSpeed: number;
  /** Fastest turn of the nose, radians per second. */
  turnRate: number;
  rollRate: number;
  /** Seconds to close 63% of the gap to the wanted forward speed. */
  thrustResponse: number;
  /** Same for sideways drift: larger values slide more through corners. */
  driftResponse: number;
  dodgeSpeed: number;
  dodgeCooldown: number;
  fuelCapacity: number;
  /** Fuel burnt per second of boost. */
  boostBurn: number;
}

export const BASE_FLIGHT_STATS: Readonly<FlightStats> = {
  maxSpeed: 150,
  boostSpeed: 360,
  strafeSpeed: 60,
  turnRate: 2.1,
  rollRate: 2.6,
  thrustResponse: 0.55,
  driftResponse: 0.32,
  dodgeSpeed: 190,
  dodgeCooldown: 1.4,
  fuelCapacity: 100,
  boostBurn: 5,
};

/** Effect of broken parts on flying. All 1 / true on an intact ship. */
export interface FlightCondition {
  speed: number;
  turnLeft: number;
  turnRight: number;
  canBoost: boolean;
  /** Constant yaw in radians per second from uneven thrust, right positive. */
  yawPull: number;
}

export const INTACT_CONDITION: Readonly<FlightCondition> = {
  speed: 1,
  turnLeft: 1,
  turnRight: 1,
  canBoost: true,
  yawPull: 0,
};

/** The aim may run ahead of the nose by this angle, which hides the inertia of the ship. */
const MAX_AIM_LEAD = 0.62;
/** Turn rate asked for per radian of difference between nose and aim. */
const ATTITUDE_GAIN = 7.5;
const ATTITUDE_RESPONSE = 0.055;
const THROTTLE_PER_SECOND = 1.1;
const MAX_BANK = 0.95;
const STRAFE_BANK = 0.42;
const BANK_RESPONSE = 0.14;
const DODGE_SECONDS = 0.5;
/** Part of the dodge during which shots pass through. */
const DODGE_SAFE_SECONDS = 0.34;
const LEVEL_DELAY = 1.2;
const LEVEL_RATE = 0.55;

/**
 * Arcade flight. The mouse turns `aim` at once and the ship follows it, so the view reacts
 * without delay while the hull still feels heavy. The ship always flies where it points,
 * apart from a short slide in corners.
 */
export class FlightModel {
  readonly position = new Vector3();
  readonly velocity = new Vector3();
  /** Where the pilot looks. The camera and the crosshair use this. */
  readonly aim = new Quaternion();
  /** Direction of the nose, without banking. */
  readonly heading = new Quaternion();
  /** Final attitude of the hull: heading plus banking and dodge roll. */
  readonly rotation = new Quaternion();
  /** Local turn rates: x pitch down, y yaw right, z roll left, radians per second. */
  readonly turnVelocity = new Vector3();

  throttle = 0.6;
  fuel: number;
  isBoosting = false;
  bank = 0;
  dodgeCooldown = 0;
  condition: FlightCondition = { ...INTACT_CONDITION };

  private dodgeTime = 0;
  private dodgeSide = 1;
  private timeSinceRoll = 10;

  constructor(public stats: FlightStats) {
    this.fuel = stats.fuelCapacity;
  }

  get isDodging(): boolean {
    return this.dodgeTime > 0;
  }

  get isUntouchable(): boolean {
    return this.dodgeTime > DODGE_SECONDS - DODGE_SAFE_SECONDS;
  }

  /** -1 to the left, 1 to the right. */
  get dodgeDirection(): number {
    return this.dodgeSide;
  }

  /** Places the ship at rest, looking along `rotation`. */
  reset(position: Vector3, rotation: Quaternion): void {
    this.position.copyFrom(position);
    this.velocity.setAll(0);
    this.aim.copyFrom(rotation);
    this.heading.copyFrom(rotation);
    this.rotation.copyFrom(rotation);
    this.turnVelocity.setAll(0);
    this.bank = 0;
    this.dodgeTime = 0;
    this.dodgeCooldown = 0;
    this.isBoosting = false;
    this.throttle = 0.6;
    this.fuel = this.stats.fuelCapacity;
  }

  step(command: Readonly<PilotCommand>, dt: number): void {
    this.turnAim(command, dt);
    this.turnHull(dt);
    this.updateDodge(command, dt);
    this.updateThrust(command, dt);
    this.updateAttitude(command, dt);
    this.position.addInPlaceFromFloats(
      this.velocity.x * dt,
      this.velocity.y * dt,
      this.velocity.z * dt,
    );
  }

  private turnAim(command: Readonly<PilotCommand>, dt: number): void {
    turnLocal(this.aim, 'y', command.aimYaw);
    turnLocal(this.aim, 'x', -command.aimPitch);

    this.timeSinceRoll = command.roll === 0 ? this.timeSinceRoll + dt : 0;
    if (command.roll !== 0) {
      turnLocal(this.aim, 'z', -command.roll * this.stats.rollRate * dt);
    } else if (this.timeSinceRoll > LEVEL_DELAY) {
      this.levelAim(dt);
    }

    // The aim cannot run away from the nose: past the limit it is dragged along.
    forwardToRef(this.heading, noseForward);
    forwardToRef(this.aim, aimForward);
    const lead = Math.acos(clamp(Vector3.Dot(noseForward, aimForward), -1, 1));
    if (lead > MAX_AIM_LEAD) {
      Quaternion.SlerpToRef(this.aim, this.heading, 1 - MAX_AIM_LEAD / lead, this.aim);
    }
    this.aim.normalize();
  }

  /** Slowly turns the horizon level again; does nothing when flying straight up or down. */
  private levelAim(dt: number): void {
    forwardToRef(this.aim, aimForward);
    rightToRef(this.aim, aimRight);
    const weight = 1 - smoothstep(0.55, 0.9, Math.abs(aimForward.y));
    const ramp = smoothstep(LEVEL_DELAY, LEVEL_DELAY + 1.5, this.timeSinceRoll);
    turnLocal(this.aim, 'z', clamp(-aimRight.y, -0.6, 0.6) * LEVEL_RATE * weight * ramp * dt);
  }

  private turnHull(dt: number): void {
    rotationErrorToRef(this.heading, this.aim, error);
    const { turnRate } = this.stats;
    const yawLimit = turnRate * (error.y > 0 ? this.condition.turnRight : this.condition.turnLeft);
    const pitchLimit = turnRate * Math.max(this.condition.turnLeft, this.condition.turnRight);
    const response = dampFactor(ATTITUDE_RESPONSE, dt);
    const turn = this.turnVelocity;
    turn.x += (clamp(error.x * ATTITUDE_GAIN, -pitchLimit, pitchLimit) - turn.x) * response;
    turn.y +=
      (clamp(error.y * ATTITUDE_GAIN, -yawLimit, yawLimit) + this.condition.yawPull - turn.y) *
      response;
    turn.z += (clamp(error.z * ATTITUDE_GAIN, -5, 5) - turn.z) * response;

    const rate = turn.length();
    if (rate > 1e-6) {
      const half = (rate * dt) / 2;
      const s = Math.sin(half) / rate;
      step.set(turn.x * s, turn.y * s, turn.z * s, Math.cos(half));
      this.heading.multiplyToRef(step, this.heading);
      this.heading.normalize();
    }
  }

  private updateDodge(command: Readonly<PilotCommand>, dt: number): void {
    this.dodgeCooldown = Math.max(0, this.dodgeCooldown - dt);
    this.dodgeTime = Math.max(0, this.dodgeTime - dt);
    if (!command.dodge || this.dodgeCooldown > 0) return;
    const side = command.strafe !== 0 ? command.strafe : this.turnVelocity.y;
    this.dodgeSide = side < 0 ? -1 : 1;
    this.dodgeTime = DODGE_SECONDS;
    this.dodgeCooldown = this.stats.dodgeCooldown;
  }

  private updateThrust(command: Readonly<PilotCommand>, dt: number): void {
    this.throttle = clamp(this.throttle + command.throttle * THROTTLE_PER_SECOND * dt, 0, 1);
    this.isBoosting = command.boost && this.condition.canBoost && this.fuel > 0;
    if (this.isBoosting) this.fuel = Math.max(0, this.fuel - this.stats.boostBurn * dt);

    forwardToRef(this.heading, noseForward);
    rightToRef(this.heading, noseRight);
    const { velocity } = this;
    const forwardSpeed = Vector3.Dot(velocity, noseForward);
    const target = this.isBoosting
      ? this.stats.boostSpeed
      : this.throttle * this.stats.maxSpeed * this.condition.speed;
    // Boost kicks in hard and fades out softly.
    const response = this.isBoosting
      ? this.stats.thrustResponse * 0.5
      : forwardSpeed > this.stats.maxSpeed
        ? this.stats.thrustResponse * 1.4
        : this.stats.thrustResponse;
    const newForward = damp(forwardSpeed, target, response, dt);

    let sideTarget = command.strafe * this.stats.strafeSpeed;
    let sideResponse = this.stats.driftResponse;
    if (this.dodgeTime > 0) {
      const phase = 1 - this.dodgeTime / DODGE_SECONDS;
      sideTarget = this.dodgeSide * this.stats.dodgeSpeed * (1 - phase * phase);
      sideResponse = 0.045;
    }
    velocity.subtractToRef(noseForward.scaleToRef(forwardSpeed, scratch), drift);
    noseRight.scaleToRef(sideTarget, scratch);
    const share = dampFactor(sideResponse, dt);
    drift.addInPlaceFromFloats(
      (scratch.x - drift.x) * share,
      (scratch.y - drift.y) * share,
      (scratch.z - drift.z) * share,
    );
    noseForward.scaleToRef(newForward, velocity);
    velocity.addInPlace(drift);
  }

  private updateAttitude(command: Readonly<PilotCommand>, dt: number): void {
    const lean =
      (-this.turnVelocity.y / this.stats.turnRate) * MAX_BANK - command.strafe * STRAFE_BANK;
    this.bank = damp(this.bank, clamp(lean, -MAX_BANK, MAX_BANK), BANK_RESPONSE, dt);
    let roll = this.bank;
    if (this.dodgeTime > 0) {
      const phase = 1 - this.dodgeTime / DODGE_SECONDS;
      const eased = 1 - (1 - phase) ** 2.2;
      roll -= this.dodgeSide * eased * Math.PI * 2;
    }
    this.rotation.copyFrom(this.heading);
    turnLocal(this.rotation, 'z', roll);
  }
}

const noseForward = new Vector3();
const noseRight = new Vector3();
const aimForward = new Vector3();
const aimRight = new Vector3();
const error = new Vector3();
const drift = new Vector3();
const scratch = new Vector3();
const step = new Quaternion();
