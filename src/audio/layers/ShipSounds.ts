import { PartState } from '@/contracts/parts';
import type { AbilitySlot } from '@/gameplay/abilities';
import { clamp } from '@/gameplay/mathUtils';

import type { SoundName } from '../sounds';
import { Changes, Flip } from './Stage';
import type { SoundLayer, Stage } from './Stage';

const ABILITIES: Readonly<Record<string, SoundName>> = {
  emp: 'emp',
  shieldBurst: 'shieldBurst',
  decoy: 'decoy',
  escortDrone: 'dronesOut',
  overdrive: 'overdrive',
};
/** Seconds between two beats of the alarm of a hull that is about to break. */
const ALARM_SECONDS = 1.4;

/** The ship of the player: engines, instruments, abilities, pickups and docks. */
export class ShipSounds implements SoundLayer {
  /** Loudness of a storm of fire around the ship, 0 to 1. */
  storm = 0;
  private lastLock = 0;
  private lockClock = 0;
  private alarmClock = 0;
  private readonly ready = new Changes<boolean>();
  private readonly blind = new Flip();

  constructor(private readonly stage: Stage) {
    const { audio } = stage;
    stage.on('collision', ({ entityId, impactSpeed, isGraze }) => {
      if (!stage.isPlayer(entityId)) return;
      if (isGraze) audio.play('scrape', { volume: 0.5 });
      else audio.play('crash', { volume: clamp(impactSpeed / 90, 0.4, 1.2) });
    });
    stage.on('dodged', ({ entityId }) => {
      if (stage.isPlayer(entityId)) audio.play('dodge', { volume: 0.8 });
      else {
        const at = stage.world.entity(entityId)?.position;
        if (at) audio.play('dodge', { at, volume: 0.7 });
      }
    });
    stage.on('boostChanged', ({ entityId, isOn }) => {
      if (stage.isPlayer(entityId) && isOn) audio.play('boost', { volume: 0.85 });
    });
    stage.on('weaponOverheated', () => {
      audio.play('overheat', { volume: 0.7 });
    });
    stage.on('pickupCollected', ({ kind }) => {
      const name: SoundName =
        kind === 'core'
          ? 'core'
          : kind === 'repairKit'
            ? 'pickupKit'
            : kind === 'ammo'
              ? 'pickupAmmo'
              : 'pickup';
      audio.play(name, { volume: 0.7 });
    });
    stage.on('abilityUsed', ({ ability, entityId, position }) => {
      const name = ABILITIES[ability];
      if (!name) return;
      if (stage.isPlayer(entityId)) audio.play(name, { volume: 0.9, reverb: 0.3 });
      else audio.play(name, { at: position, volume: 0.9, reach: 260 });
    });
    stage.on('docked', ({ service }) => {
      audio.play('docked', { volume: 0.9 });
      if (service === 'fuel') audio.play('refuel', { volume: 0.8 });
    });
  }

  update(dt: number): void {
    const { audio, world } = this.stage;
    const { player } = world;
    if (!player) return;
    const { flight } = player;
    const share = player.isAlive ? player.velocity.length() / flight.stats.maxSpeed : 0;
    if (player.isAlive) {
      audio.loop('engine', 0.16 + 0.2 * Math.min(share, 1.4), 0.7 + share * 0.5);
      if (flight.isBoosting) audio.loop('boostLoop', 0.5);
    }
    audio.loop('ambience', 0.12);
    audio.loop('storm', this.storm * 1.3, 0.8 + this.storm * 0.4);
    if (!player.isAlive) return;

    this.updateLock(player.targeting.lockProgress, dt);
    this.alarmClock -= dt;
    if (player.parts.stateOf('hull') >= PartState.Critical && this.alarmClock <= 0) {
      this.alarmClock = ALARM_SECONDS;
      audio.play('alarm', { volume: 0.6 });
    }
    for (const slot of player.abilities) this.announce(slot);
    // The instruments are dead: noise in the headphones, too.
    if (this.blind.to(player.disrupted > 0) > 0) audio.play('glitch', { volume: 0.8 });
    if (player.disrupted > 0) audio.loop('jamming', 0.3 * clamp(player.disrupted, 0, 1));
  }

  private announce(slot: AbilitySlot): void {
    const isReady = slot.readiness >= 1;
    if (this.ready.of(slot, isReady) && isReady) {
      this.stage.audio.play('abilityReady', { volume: 0.5 });
    }
  }

  private updateLock(lock: number, dt: number): void {
    const { audio } = this.stage;
    this.lockClock -= dt;
    if (lock >= 1 && this.lastLock < 1) audio.play('locked', { volume: 0.6 });
    else if (lock > 0.05 && lock < 1 && lock > this.lastLock && this.lockClock <= 0) {
      audio.play('lockTick', { volume: 0.5 });
      this.lockClock = 0.16 - lock * 0.09;
    }
    this.lastLock = lock;
  }
}
