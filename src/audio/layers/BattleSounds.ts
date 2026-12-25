import type { GameEvents } from '@/contracts/events';
import { PartState } from '@/contracts/parts';
import type { SurfaceKind } from '@/contracts/surfaces';
import { clamp } from '@/gameplay/mathUtils';

import type { SoundName } from '../sounds';
import type { SoundLayer, Stage } from './Stage';

interface Shot {
  name: SoundName;
  volume: number;
  rate?: number;
}

const PLAYER_SHOTS: Readonly<Record<string, Shot>> = {
  pulseCannon: { name: 'pulseCannon', volume: 0.5 },
  gatlingRail: { name: 'gatlingRail', volume: 0.4 },
  plasmaScatter: { name: 'plasmaScatter', volume: 0.5 },
  riftLance: { name: 'riftLance', volume: 0.5 },
  homingMissile: { name: 'missileLaunch', volume: 0.75 },
  rocketSwarm: { name: 'missileLaunch', volume: 0.85, rate: 1.18 },
  gravityMine: { name: 'mineDrop', volume: 0.75 },
  heavyTorpedo: { name: 'torpedoLaunch', volume: 0.9 },
};
const ALIEN_SHOTS: Readonly<Record<string, Shot>> = {
  alienBolt: { name: 'alienBolt', volume: 0.6 },
  alienNeedle: { name: 'alienBolt', volume: 0.5, rate: 1.28 },
  alienFlak: { name: 'flak', volume: 0.7 },
  alienMissile: { name: 'missileLaunch', volume: 0.6 },
  spore: { name: 'sporeShot', volume: 0.7 },
  stormBolt: { name: 'stormBolt', volume: 0.6 },
  crystalShard: { name: 'crystalShard', volume: 0.6 },
  iceSpine: { name: 'iceSpine', volume: 0.6 },
  riftBolt: { name: 'riftBolt', volume: 0.6 },
};
/** The laser of the player is one long tone: it lasts this long after its last pulse, seconds. */
const LASER_SECONDS = 0.12;
/** Volume of the smallest blasts, and the radius up to which spores only splash, metres. */
const SMALL_BLAST = 0.5;
const SPLASH_RADIUS = 20;

/** Guns, hits, explosions, beams and the red warnings. */
export class BattleSounds implements SoundLayer {
  private laser = 0;
  private readonly locked = new Set<number>();

  /** `claimants` are asked first: they know what is special in their chapter. */
  constructor(
    private readonly stage: Stage,
    claimants: readonly SoundLayer[],
  ) {
    const { audio } = stage;
    stage.on('shotFired', (event) => {
      this.shoot(event);
    });
    stage.on('hit', (event) => {
      if (!claimants.some((layer) => layer.onHit?.(event))) this.hit(event);
    });
    stage.on('explosion', (event) => {
      if (!claimants.some((layer) => layer.onExplosion?.(event))) this.explode(event);
    });
    stage.on('obstacleDestroyed', ({ position, radius, surface }) => {
      if (surface === 'ice') this.breakIce(position, radius);
      else if (surface === 'crystal') {
        const volume = 0.8 + radius / 40;
        audio.play('hitCrystal', { at: position, volume, rate: 0.6, reverb: 0.4 });
      } else {
        audio.play('explosionSmall', { at: position, volume: 0.8 + radius / 40, rate: 0.75 });
      }
    });
    stage.on('blast', (event) => {
      if (!claimants.some((layer) => layer.onBlast?.(event))) this.blast(event);
    });
    stage.on('beamFired', (event) => {
      if (!claimants.some((layer) => layer.onBeam?.(event))) this.beam(event);
    });
    stage.on('partChanged', (event) => {
      if (claimants.some((layer) => layer.onPart?.(event))) return;
      const { entityId, state, previous, position } = event;
      const isPlayer = stage.isPlayer(entityId);
      if (state < previous) {
        if (isPlayer) audio.play('repairStep', { volume: 0.8 });
      } else if (state === PartState.Broken) {
        if (isPlayer) audio.play('partBroken', { volume: 1 });
        else audio.play('partBroken', { at: position, volume: 1.4 });
      }
    });
    stage.on('shieldChanged', (event) => {
      if (claimants.some((layer) => layer.onShield?.(event))) return;
      const { entityId, isUp, position } = event;
      const name = isUp ? 'shieldUp' : 'shieldDown';
      if (stage.isPlayer(entityId)) audio.play(name, { volume: 0.8 });
      else audio.play(name, { at: position, volume: 1, reach: 260 });
    });
    stage.on('telegraphStarted', () => {
      audio.play('warning', { volume: 1 });
      audio.makeRoom();
      audio.duckMusic(0.3, 0.8);
    });
    stage.on('playerDestroyed', () => {
      audio.play('explosionLarge', { volume: 1.2, reverb: 0.6 });
      audio.duckMusic(0.9, 4);
    });
  }

  update(dt: number): void {
    const { audio, world } = this.stage;
    this.laser = Math.max(0, this.laser - dt);
    if (this.laser > 0) audio.loop('playerLaser', 0.5);
    for (const { id, isLocked } of world.telegraphs.active) {
      if (!isLocked || this.locked.has(id)) continue;
      this.locked.add(id);
      audio.play('warningLocked', { volume: 0.4 });
    }
  }

  private shoot({ shooterId, faction, weapon, position }: GameEvents['shotFired']): void {
    const { audio } = this.stage;
    if (faction === 'alien') {
      const { name, volume, rate = 1 } = ALIEN_SHOTS[weapon] ?? { name: 'alienBolt', volume: 0.6 };
      audio.play(name, { at: position, volume, rate });
      return;
    }
    const shot = PLAYER_SHOTS[weapon];
    if (this.stage.isPlayer(shooterId)) {
      if (weapon === 'beamLaser') this.laser = LASER_SECONDS;
      else if (shot) audio.play(shot.name, { ...shot, reverb: 0.06 });
    } else if (shot) {
      // Friends: there, but never as loud as the own guns.
      audio.play(shot.name, { ...shot, at: position, volume: shot.volume * 0.8 });
    }
  }

  private hit({ targetId, surface, position, severity, isDeflected }: GameEvents['hit']): void {
    const { audio } = this.stage;
    if (this.stage.isPlayer(targetId)) {
      const name = surface === 'shield' ? 'hitShield' : 'playerHit';
      audio.play(name, { volume: 0.55 + severity * 0.6 });
      return;
    }
    const name = isDeflected ? 'hitDeflected' : HITS[surface];
    audio.play(name, { at: position, volume: 0.75 + severity });
  }

  private explode({ position, size, surface }: GameEvents['explosion']): void {
    const { audio } = this.stage;
    if (size > 40) audio.duckMusic(0.75, size > 150 ? 5 : 2.4);
    if (surface === 'ice') {
      this.breakIce(position, size);
      return;
    }
    if (surface === 'flesh' && size <= 150) {
      const volume = clamp(1 + size / 50, 1, 3);
      audio.play('fleshBurst', { at: position, volume, rate: clamp(1.2 - size / 160, 0.6, 1.2) });
      if (size > 10) audio.play('explosionSmall', { at: position, volume: 0.6, rate: 0.7 });
      return;
    }
    const name: SoundName =
      size > 150
        ? 'explosionBoss'
        : size > 40
          ? 'explosionLarge'
          : size > 6
            ? 'explosionMedium'
            : 'explosionSmall';
    audio.play(name, { at: position, volume: clamp(1 + size / 60, 1, 4), reverb: 0.5 });
  }

  private breakIce(at: GameEvents['blast']['position'], radius: number): void {
    const volume = clamp(0.8 + radius / 40, 0.8, 3);
    this.stage.audio.play('iceBreak', { at, volume, rate: clamp(1.25 - radius / 130, 0.6, 1.2) });
  }

  /** The larger, the deeper: a mine cracks, the hammer of a titan rolls. */
  private blast({ position, radius, damage }: GameEvents['blast']): void {
    const rate = clamp(1.12 - radius / 900, 0.72, 1.1);
    // Shells that burst by the dozen are only a rattle, whatever fills them.
    const volume =
      damage === 'explosive' ? 1 + radius / 60 : clamp(0.35 + radius / 45, SMALL_BLAST, 4);
    if (damage === 'corrosive' && radius < SPLASH_RADIUS) {
      this.stage.audio.play('hitFlesh', { at: position, volume: 0.9, rate: 0.85 });
      return;
    }
    const reach = 170 + radius * 0.6;
    this.stage.audio.play(BLASTS[damage], { at: position, volume, rate, reach, reverb: 0.4 });
  }

  private beam({ origin, end, damage, seconds, radius }: GameEvents['beamFired']): void {
    const { audio } = this.stage;
    const at = this.stage.passing(origin, end);
    if (seconds < 0.2) {
      audio.play('hitShield', { at, volume: 0.6, rate: 1.6 });
      return;
    }
    const isHeavy = damage === 'plasma' || damage === 'explosive' || radius > 20;
    const rate = clamp(1.15 - radius / 90, 0.8, 1.1);
    audio.play(isHeavy ? 'beamHeavy' : 'beam', { at, volume: 0.85, rate, reach: 220, reverb: 0.3 });
  }
}

const HITS: Readonly<Record<SurfaceKind, SoundName>> = {
  metal: 'hitMetal',
  shield: 'hitShield',
  flesh: 'hitFlesh',
  crystal: 'hitCrystal',
  ice: 'hitIce',
  rock: 'hitRock',
  planet: 'hitRock',
};
const BLASTS: Readonly<Record<GameEvents['blast']['damage'], SoundName>> = {
  kinetic: 'blastImpact',
  plasma: 'blastPlasma',
  laser: 'blastPlasma',
  explosive: 'explosionMedium',
  corrosive: 'fleshBurst',
  electric: 'blastElectric',
  rift: 'blastRift',
  collision: 'blastImpact',
};
