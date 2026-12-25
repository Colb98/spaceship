import type { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { GameEvents } from '@/contracts/events';
import { Bastion } from '@/gameplay/enemies/Bastion';
import { Cruiser } from '@/gameplay/enemies/Cruiser';
import { Drone } from '@/gameplay/enemies/Drone';
import { Eclipse } from '@/gameplay/enemies/Eclipse';
import { ShieldProjector } from '@/gameplay/enemies/ShieldProjector';
import { SiegeGun } from '@/gameplay/enemies/SiegeGun';
import { SearchNet } from '@/gameplay/hazards/SearchNet';
import { clamp } from '@/gameplay/mathUtils';

import { Changes, Flip } from './Stage';
import type { SoundLayer, Stage } from './Stage';

/** Shares of the alarm at which the garrison does something new. */
const ALARM_STEPS = [0.34, 0.67, 1] as const;
const GUN_REACH = 520;
const FORTRESS_REACH = 700;
/** Radius of the steam that a battered reactor lets off, metres, as in `Bastion.ts`. */
const VENT_RADIUS = 175;
/** The view is told this long before the end that the whole fortress goes, seconds. */
const COLLAPSE_SECONDS = 24;
/** Metres around a warship within which new fighters came out of its hangar. */
const HANGAR_RANGE = 380;

/** Chapter 9: domes, the search net, siege guns, the cruiser, and the Bastion. */
export class FortressSounds implements SoundLayer {
  private readonly projectors: readonly ShieldProjector[];
  private readonly guns: readonly SiegeGun[];
  private readonly forts: readonly Bastion[];
  private readonly cruisers: readonly Cruiser[];
  private readonly eclipses: readonly Eclipse[];
  private readonly inside = new Flip();
  private readonly seen = new Flip();
  private readonly fading = new Changes<boolean>();
  /** Time at which a gun began to load, by gun. */
  private readonly loads = new WeakMap<object, number>();
  private alarmStep = 0;
  private hangarAt = -Infinity;
  /** The reactor that lies open, and the phase in which it does. */
  private reactor: Vector3 | null = null;
  private reactorPhase = -1;

  constructor(private readonly stage: Stage) {
    const { audio, roster, world } = stage;
    this.projectors = roster.of(ShieldProjector);
    this.guns = roster.of(SiegeGun);
    this.forts = roster.of(Bastion);
    this.cruisers = roster.of(Cruiser);
    this.eclipses = roster.of(Eclipse);
    stage.on('abilityUsed', ({ ability, position: at }) => {
      if (ability === 'backfire')
        audio.play('backfire', { at, volume: 1.8, reach: 520, reverb: 0.5 });
    });
    stage.on('telegraphStarted', ({ telegraph }) => {
      const { ownerId, shape } = telegraph;
      const at = stage.place(telegraph);
      if (shape.kind === 'beam' && this.buildsWalls(ownerId)) {
        audio.play('wallRise', { at, volume: 0.9, reach: 240, reverb: 0.3 });
      } else if (shape.kind === 'sphere' && shape.radius === VENT_RADIUS && this.isFort(ownerId)) {
        audio.play('reactorVent', { at, volume: 1.3, reach: 320, reverb: 0.4 });
      }
    });
    stage.on('entitySpawned', ({ entityId }) => {
      const fighter = world.entity(entityId);
      if (!(fighter instanceof Drone) || world.time - this.hangarAt < 4) return;
      const ship = stage.nearest([...this.forts, ...this.cruisers]);
      if (!ship || fighter.position.subtract(ship.position).length() > HANGAR_RANGE) return;
      this.hangarAt = world.time;
      audio.play('hangar', { at: fighter.position, volume: 1.2, reach: 500, reverb: 0.4 });
    });
  }

  update(): void {
    this.shield();
    this.search();
    this.loadGuns();
    const { audio, world } = this.stage;
    const cruiser = this.stage.nearest(this.cruisers);
    if (cruiser) audio.loop('reactor', 0.55, 0.7, cruiser.position, 300);
    for (const fort of this.forts) {
      const { pressure, isCollapsing, blowsAt, phase } = fort;
      if (phase !== this.reactorPhase) {
        // The next one opens with every phase, and none of them ever moves.
        this.reactorPhase = phase;
        this.reactor = fort.openReactor?.position ?? null;
      }
      const { reactor: at } = this;
      if (at) {
        audio.loop('reactor', 0.6 + 0.35 * pressure, 0.9 + 0.5 * pressure, at, 150);
      }
      if (!isCollapsing) continue;
      const share = clamp(1 - (blowsAt - world.time) / COLLAPSE_SECONDS, 0, 1);
      audio.loop('collapse', 0.45 + 0.55 * share, 0.85 + 0.25 * share);
      audio.loop('siren', 0.3, 1.15);
    }
  }

  onHit({ surface, faction, isDeflected, position: at }: GameEvents['hit']): boolean {
    // Domes belong to nobody, and nothing gets through them.
    if (surface !== 'shield' || faction !== 'neutral' || !isDeflected) return false;
    this.stage.audio.play('domeHit', { at, volume: 1.1, reach: 260, reverb: 0.3 });
    return true;
  }

  onShield({ entityId, isUp, position: at }: GameEvents['shieldChanged']): boolean {
    if (isUp || !this.projectors.some(({ id }) => id === entityId)) {
      // The shield of a cruiser goes down like that of a small fortress.
      if (isUp || !this.cruisers.some(({ id }) => id === entityId)) return false;
    }
    this.stage.audio.play('domeFall', { at, volume: 1.5, reach: 600, reverb: 0.5 });
    return true;
  }

  onBeam({ ownerId, damage, origin, radius }: GameEvents['beamFired']): boolean {
    const isGreat = this.isFort(ownerId) && damage === 'plasma';
    if (!isGreat && !this.guns.some(({ id }) => id === ownerId)) return false;
    this.stage.audio.play('siegeFire', {
      at: origin,
      volume: isGreat ? 1.9 : 1.4,
      rate: radius > 20 ? 0.78 : 1,
      reach: isGreat ? 1100 : GUN_REACH,
      reverb: 0.5,
    });
    return true;
  }

  private isFort(id: number): boolean {
    return this.forts.some((fort) => fort.id === id);
  }

  private buildsWalls(ownerId: number): boolean {
    const remembers = this.eclipses.some(
      ({ id, remembered }) => id === ownerId && remembered === 'boss_bastion',
    );
    return this.isFort(ownerId) || remembers;
  }

  /** A dome hums at its skin, and flying through it is felt. */
  private shield(): void {
    const { audio, world, ear } = this.stage;
    let least = Infinity;
    let isInside = false;
    for (const dome of world.domes) {
      if (!dome.isUp) continue;
      const gap = this.stage.distanceTo(dome.center) - dome.radius;
      least = Math.min(least, Math.abs(gap));
      isInside ||= dome.contains(ear);
    }
    if (least < 420) audio.loop('dome', 0.34 * (1 - least / 420) ** 2, isInside ? 0.85 : 1);
    if (this.inside.to(isInside) !== 0) audio.play('domePass', { volume: 0.8, reverb: 0.4 });
  }

  /** Being seen, the steps of the alarm, and the siren once everybody is awake. */
  private search(): void {
    const { audio } = this.stage;
    const net = this.stage.hazard(SearchNet);
    if (!net) return;
    if (this.seen.to(net.isSeen) > 0) audio.play('spotted', { volume: 0.7 });
    const step = ALARM_STEPS.filter((share) => net.alarm >= share).length;
    if (step > this.alarmStep) {
      this.alarmStep = step;
      audio.play('alarmStep', { volume: 0.8, rate: 0.9 + 0.12 * step });
    }
    if (net.alarm >= 1) audio.loop('siren', 0.22);
  }

  /** The gun that fires next is heard loading: it rises until the shot. */
  private loadGuns(): void {
    for (const gun of this.guns) this.load(gun, gun.firesAt, gun.position, 1, GUN_REACH);
    for (const fort of this.forts) {
      this.load(fort, fort.cannonFiresAt, fort.position, 0.72, FORTRESS_REACH);
    }
  }

  private load(
    gun: object,
    firesAt: number,
    at: Bastion['position'],
    pitch: number,
    reach: number,
  ): void {
    const { audio, world } = this.stage;
    if (this.fading.of(gun, firesAt > 0) && firesAt > 0) this.loads.set(gun, world.time);
    const since = this.loads.get(gun);
    if (firesAt <= 0 || since === undefined) return;
    const share = clamp((world.time - since) / Math.max(firesAt - since, 0.1), 0, 1);
    const volume = 0.35 + 0.85 * share ** 1.5;
    audio.loop('cannonLoad', volume, pitch * (0.7 + 0.9 * share ** 1.4), at, reach);
  }
}
