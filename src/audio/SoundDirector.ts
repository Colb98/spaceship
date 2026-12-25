import type { Camera } from '@babylonjs/core/Cameras/camera';
import type { Quaternion } from '@babylonjs/core/Maths/math.vector';

import { PartState } from '@/contracts/parts';
import { clamp } from '@/gameplay/mathUtils';
import type { World } from '@/gameplay/World';

import type { AudioEngine } from './AudioEngine';
import type { Music } from './Music';
import type { SoundName } from './sounds';

const PLAYER_SHOTS: Readonly<Record<string, SoundName>> = {
  pulseCannon: 'pulseCannon',
  gatlingRail: 'gatlingRail',
  plasmaScatter: 'plasmaScatter',
  riftLance: 'riftLance',
  beamLaser: 'pulseCannon',
};

/** Turns what happens in a mission into sound, and keeps the music at the level of the fight. */
export class SoundDirector {
  private readonly unsubscribe: (() => void)[] = [];
  /** Loudness of a storm of fire around the ship, 0 to 1. */
  storm = 0;
  private lastLock = 0;
  private lockClock = 0;
  private alarmClock = 0;
  private calm = 0;
  private hasBoss = false;
  private readonly lockedTelegraphs = new Set<number>();

  constructor(
    private readonly world: World,
    private readonly audio: AudioEngine,
    private readonly music: Music,
  ) {
    const { events } = world;
    const isPlayer = (id: number): boolean => id === world.player?.id;
    const on: typeof events.on = (type, handler) => {
      const off = events.on(type, handler);
      this.unsubscribe.push(off);
      return off;
    };

    on('shotFired', ({ shooterId, faction, weapon, position }) => {
      if (isPlayer(shooterId)) {
        const name = PLAYER_SHOTS[weapon];
        if (name) audio.play(name, { volume: name === 'gatlingRail' ? 0.4 : 0.5, reverb: 0.06 });
        else audio.play('missileLaunch', { volume: 0.75, reverb: 0.15 });
      } else if (faction === 'alien') {
        const isMissile = weapon.toLowerCase().includes('missile');
        audio.play(isMissile ? 'missileLaunch' : 'alienBolt', { at: position, volume: 0.6 });
      }
    });
    on('hit', ({ targetId, surface, position, severity, isDeflected }) => {
      if (isPlayer(targetId)) {
        audio.play(surface === 'shield' ? 'hitShield' : 'playerHit', {
          volume: 0.55 + severity * 0.6,
        });
        return;
      }
      const name: SoundName = isDeflected
        ? 'hitDeflected'
        : surface === 'shield'
          ? 'hitShield'
          : surface === 'metal' || surface === 'flesh'
            ? 'hitMetal'
            : surface === 'crystal' || surface === 'ice'
              ? 'hitCrystal'
              : 'hitRock';
      audio.play(name, { at: position, volume: 0.75 + severity });
    });
    on('explosion', ({ position, size }) => {
      const name: SoundName =
        size > 150
          ? 'explosionBoss'
          : size > 40
            ? 'explosionLarge'
            : size > 6
              ? 'explosionMedium'
              : 'explosionSmall';
      audio.play(name, { at: position, volume: clamp(1 + size / 60, 1, 4), reverb: 0.5 });
      if (size > 40) audio.duckMusic(0.75, size > 150 ? 5 : 2.4);
    });
    on('obstacleDestroyed', ({ position, radius }) => {
      audio.play('explosionSmall', { at: position, volume: 0.8 + radius / 40, rate: 0.75 });
    });
    on('blast', ({ position, radius }) => {
      audio.play('explosionMedium', { at: position, volume: 1 + radius / 60, reverb: 0.4 });
    });
    on('beamFired', ({ origin, seconds }) => {
      if (seconds < 0.2) audio.play('hitShield', { at: origin, rate: 1.6 });
      else audio.play('beam', { at: origin, volume: 2.2, reverb: 0.3 });
    });
    on('collision', ({ entityId, impactSpeed, isGraze }) => {
      if (!isPlayer(entityId)) return;
      if (isGraze) audio.play('scrape', { volume: 0.5 });
      else audio.play('crash', { volume: clamp(impactSpeed / 90, 0.4, 1.2) });
    });
    on('partChanged', ({ entityId, state, previous, position }) => {
      if (state < previous) {
        if (isPlayer(entityId)) audio.play('repairStep', { volume: 0.8 });
      } else if (state === PartState.Broken) {
        if (isPlayer(entityId)) audio.play('partBroken', { volume: 1 });
        else audio.play('partBroken', { at: position, volume: 1.4 });
      }
    });
    on('shieldChanged', ({ entityId, isUp }) => {
      if (isPlayer(entityId)) audio.play(isUp ? 'shieldUp' : 'shieldDown', { volume: 0.8 });
    });
    on('telegraphStarted', () => {
      audio.play('warning', { volume: 0.85 });
      audio.duckMusic(0.3, 0.8);
    });
    on('dodged', () => {
      audio.play('dodge', { volume: 0.8 });
    });
    on('boostChanged', ({ entityId, isOn }) => {
      if (isPlayer(entityId) && isOn) audio.play('boost', { volume: 0.85 });
    });
    on('weaponOverheated', () => {
      audio.play('overheat', { volume: 0.7 });
    });
    on('pickupCollected', ({ kind }) => {
      audio.play(kind === 'core' ? 'core' : 'pickup', { volume: 0.7 });
    });
    on('abilityUsed', ({ ability }) => {
      audio.play(ability === 'emp' ? 'emp' : 'ability', { volume: 0.9, reverb: 0.3 });
    });
    on('docked', ({ service }) => {
      audio.play('docked', { volume: 0.9 });
      if (service === 'fuel') audio.play('refuel', { volume: 0.8 });
    });
    on('playerDestroyed', () => {
      audio.play('explosionLarge', { volume: 1.2, reverb: 0.6 });
      audio.duckMusic(0.9, 4);
    });
  }

  update(camera: Camera, cameraRotation: Quaternion, dt: number): void {
    const { world, audio } = this;
    audio.listen(camera.globalPosition, cameraRotation);
    const { player } = world;
    if (!player) return;

    const { flight } = player;
    const share = player.isAlive ? player.velocity.length() / flight.stats.maxSpeed : 0;
    audio.loop('engine', player.isAlive ? 0.16 + 0.2 * Math.min(share, 1.4) : 0, 0.7 + share * 0.5);
    audio.loop('boostLoop', flight.isBoosting && player.isAlive ? 0.5 : 0, 1);
    audio.loop('ambience', 0.12);
    audio.loop('storm', this.storm * 1.3, 0.8 + this.storm * 0.4);

    this.updateLock(dt);
    this.updateAlarm(dt);
    for (const { id, isLocked } of world.telegraphs.active) {
      if (!isLocked || this.lockedTelegraphs.has(id)) continue;
      this.lockedTelegraphs.add(id);
      audio.play('warningLocked', { volume: 0.4 });
    }
    this.updateMusic(dt);
  }

  dispose(): void {
    for (const off of this.unsubscribe) off();
    for (const name of ['engine', 'boostLoop', 'ambience', 'storm'] as const)
      this.audio.loop(name, 0);
  }

  private updateLock(dt: number): void {
    const lock = this.world.player?.targeting.lockProgress ?? 0;
    this.lockClock -= dt;
    if (lock >= 1 && this.lastLock < 1) this.audio.play('locked', { volume: 0.6 });
    else if (lock > 0.05 && lock < 1 && lock > this.lastLock && this.lockClock <= 0) {
      this.audio.play('lockTick', { volume: 0.5 });
      this.lockClock = 0.16 - lock * 0.09;
    }
    this.lastLock = lock;
  }

  private updateAlarm(dt: number): void {
    const { player } = this.world;
    this.alarmClock -= dt;
    if (!player?.isAlive || player.parts.stateOf('hull') < PartState.Critical) return;
    if (this.alarmClock > 0) return;
    this.alarmClock = 1.4;
    this.audio.play('alarm', { volume: 0.6 });
  }

  private updateMusic(dt: number): void {
    const { world } = this;
    const { player } = world;
    this.hasBoss = false;
    let isFighting = false;
    for (const entity of world.entities) {
      if (entity.faction !== 'alien' || !entity.isAlive || !player) continue;
      if (entity.kind.startsWith('boss')) this.hasBoss = true;
      const reach = 2200 + entity.boundingRadius;
      if (entity.position.subtract(player.position).lengthSquared() < reach * reach) {
        isFighting = true;
      }
    }
    // The fight music stays for a few seconds, or it would flutter between waves.
    this.calm = isFighting ? 0 : this.calm + dt;
    this.music.setIntensity(this.hasBoss ? 2 : this.calm < 5 ? 1 : 0);
  }
}
