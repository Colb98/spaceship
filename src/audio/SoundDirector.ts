import type { Camera } from '@babylonjs/core/Cameras/camera';
import type { Quaternion } from '@babylonjs/core/Maths/math.vector';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { isEndless } from '@/chapters/endless/sector';
import { Boss } from '@/gameplay/enemies/Boss';
import { BurningGlass } from '@/gameplay/enemies/BurningGlass';
import { CrownAnchor } from '@/gameplay/enemies/CrownAnchor';
import { Eclipse } from '@/gameplay/enemies/Eclipse';
import { Emplacement } from '@/gameplay/enemies/Emplacement';
import { EnemyShip } from '@/gameplay/enemies/EnemyShip';
import { GunTower } from '@/gameplay/enemies/GunTower';
import { Jammer } from '@/gameplay/enemies/Jammer';
import { LightningRod } from '@/gameplay/enemies/LightningRod';
import { RadarDish } from '@/gameplay/enemies/RadarDish';
import { SiegeGun } from '@/gameplay/enemies/SiegeGun';
import { SporeNest } from '@/gameplay/enemies/SporeNest';
import { Watcher } from '@/gameplay/enemies/Watcher';
import type { Entity } from '@/gameplay/Entity';
import type { Mission } from '@/gameplay/Mission';
import { isHidden } from '@/gameplay/Visibility';

import type { AudioEngine } from './AudioEngine';
import { BattleSounds } from './layers/BattleSounds';
import { BossSounds } from './layers/BossSounds';
import { CrownSounds } from './layers/CrownSounds';
import { ForgeSounds } from './layers/ForgeSounds';
import { FortressSounds } from './layers/FortressSounds';
import { GraveSounds } from './layers/GraveSounds';
import { IceSounds } from './layers/IceSounds';
import { LivingSounds } from './layers/LivingSounds';
import { MissionSounds } from './layers/MissionSounds';
import { PrismSounds } from './layers/PrismSounds';
import { RiftSounds } from './layers/RiftSounds';
import { ShipSounds } from './layers/ShipSounds';
import type { SoundLayer } from './layers/Stage';
import { Stage } from './layers/Stage';
import { StormSounds } from './layers/StormSounds';
import { ENDING_THEME, ENDLESS_THEME, THEMES } from './Music';
import type { Music } from './Music';
import { themesOf } from './sounds';

/** An alien this close makes it a fight, metres. Those that cannot move have to be closer. */
const FIGHT_RANGE = 2200;
const STILL_RANGE = 1150;
/** The music of a boss begins this far from her hull, or with the first shot, metres. */
const BOSS_RANGE = 1250;
/** The fight music stays for this long, or it would flutter between waves, seconds. */
const CALM_SECONDS = 5;
/** Ships that sleep for longer than this are part of the scenery. */
const ASLEEP_SECONDS = 60;
/** The music of the ending comes out of the silence after the last explosion. */
const ENDING_FADE = { delay: 5, seconds: 9 } as const;

/**
 * Turns what happens in a mission into sound, and keeps the music at the level of the fight.
 * The sounds themselves belong to layers, one for each theme; all of them run in every mission,
 * because Eclipse and the endless mode bring everything back.
 */
export class SoundDirector {
  /** The sounds of the chapter are there: some bosses raise their voice in the first second. */
  readonly ready: Promise<void>;
  private readonly stage: Stage;
  private readonly ship: ShipSounds;
  private readonly layers: readonly SoundLayer[];
  private calm = CALM_SECONDS;
  private hadBoss = false;
  private isEnding = false;
  /** Bosses whose fight has begun. */
  private readonly engaged = new WeakSet<Entity>();

  constructor(
    mission: Mission,
    private readonly audio: AudioEngine,
    private readonly music: Music,
  ) {
    const { def, world } = mission;
    const isRun = isEndless(def.id);
    // A mission without its sounds is still a mission.
    this.ready = audio.prepare(themesOf(def.chapter, isRun)).catch(() => undefined);
    const theme = isRun ? ENDLESS_THEME : THEMES[def.chapter];
    if (theme) music.play(theme);
    music.setIntensity(0);

    this.stage = new Stage(mission, audio);
    const { stage } = this;
    this.ship = new ShipSounds(stage);
    const themes = [
      new BossSounds(stage),
      new IceSounds(stage),
      new ForgeSounds(stage),
      new LivingSounds(stage),
      new PrismSounds(stage),
      new GraveSounds(stage),
      new StormSounds(stage),
      new RiftSounds(stage),
      new CrownSounds(stage),
      new FortressSounds(stage),
    ];
    this.layers = [
      this.ship,
      new MissionSounds(stage, isRun),
      ...themes,
      new BattleSounds(stage, themes),
    ];
    const engage = (id: number): void => {
      const boss = world.entity(id);
      if (boss instanceof Boss) this.engaged.add(boss);
    };
    stage.on('telegraphStarted', ({ telegraph }) => {
      engage(telegraph.ownerId);
    });
    stage.on('hit', ({ targetId }) => {
      engage(targetId);
    });
    // The campaign ends here: no fanfare, only space.
    stage.on('explosion', ({ entityId }) => {
      if (isRun || !(world.entity(entityId) instanceof Eclipse)) return;
      this.isEnding = true;
      music.play(ENDING_THEME, ENDING_FADE);
    });
  }

  /** Loudness of a storm of fire around the ship, 0 to 1. */
  set storm(share: number) {
    this.ship.storm = share;
  }

  update(camera: Pick<Camera, 'globalPosition'>, cameraRotation: Quaternion, dt: number): void {
    const { audio, stage } = this;
    audio.listen(camera.globalPosition, cameraRotation);
    stage.dullness = 0;
    for (const layer of this.layers) layer.update(dt);
    audio.settleLoops();
    audio.muffle(stage.dullness);
    this.updateMusic(dt);
  }

  /** While the game stands still nothing hums on. */
  rest(): void {
    this.audio.settleLoops();
  }

  dispose(): void {
    this.stage.dispose();
    this.audio.stopLoops();
    this.audio.muffle(0);
  }

  private updateMusic(dt: number): void {
    if (this.isEnding) return;
    const { world } = this.stage;
    const { player } = world;
    if (!player) return;
    let hasBoss = false;
    let isWaiting = false;
    let isFighting = false;
    for (const entity of world.entities) {
      if (entity.faction !== 'alien' || !entity.isAlive) continue;
      const gap = Vector3.Distance(entity.position, player.position) - entity.boundingRadius;
      if (entity instanceof Boss) {
        // Until the fight begins, a boss is only a shape in the distance.
        if (entity.phase > 0 && gap < BOSS_RANGE) this.engaged.add(entity);
        if (this.engaged.has(entity)) hasBoss = true;
        else isWaiting ||= entity.phase > 0;
      } else if (!isFighting && this.isThreat(entity)) {
        isFighting = gap < (isStill(entity) ? STILL_RANGE : FIGHT_RANGE);
      }
    }
    // After the last blow of a boss there is no fight left to go back to.
    if (this.hadBoss && !hasBoss && !isFighting) this.calm = CALM_SECONDS;
    else this.calm = isFighting || hasBoss ? 0 : this.calm + dt;
    this.hadBoss = hasBoss;
    // Seconds before a boss strikes no other fight begins, or two tracks would trip over each other.
    const isFight = this.calm < CALM_SECONDS && !isWaiting;
    this.music.setIntensity(hasBoss ? 2 : isFight ? 1 : 0);
  }

  /** Whether it is out for the player: who sneaks past sleeping guns still travels. */
  private isThreat(entity: Entity): boolean {
    if (!(entity instanceof EnemyShip) || entity.stunned > ASLEEP_SECONDS) return false;
    if (entity instanceof RadarDish) return false;
    if (entity instanceof Watcher) return entity.suspicion > 0.3;
    if (entity instanceof GunTower || entity instanceof SiegeGun) return entity.isAwake;
    // The music must not give away what the radar does not show.
    return !isHidden(this.stage.world, entity);
  }
}

/** Machines that hold their place: whoever keeps away from them is left in peace. */
function isStill(entity: Entity): boolean {
  return (
    entity instanceof Emplacement ||
    entity instanceof LightningRod ||
    entity instanceof Jammer ||
    entity instanceof SporeNest ||
    entity instanceof CrownAnchor ||
    entity instanceof BurningGlass
  );
}
