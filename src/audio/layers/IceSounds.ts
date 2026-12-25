import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { GameEvents } from '@/contracts/events';
import { Eclipse } from '@/gameplay/enemies/Eclipse';
import { Leviathan } from '@/gameplay/enemies/Leviathan';
import { Phantom } from '@/gameplay/enemies/Phantom';
import { Watcher } from '@/gameplay/enemies/Watcher';
import type { Hazard } from '@/gameplay/Hazard';
import { ColdBreath } from '@/gameplay/hazards/ColdBreath';
import { IceClamp } from '@/gameplay/IceClamp';
import { clamp } from '@/gameplay/mathUtils';
import { PULSE_RANGE } from '@/gameplay/Visibility';
import { hasGunFrost } from '@/view/hazards/HazardContext';

import { Changes, Flip } from './Stage';
import type { SoundLayer, Stage } from './Stage';

/** Speed at which the radar pulse runs out, as in `Visibility.ts`. */
const PULSE_SPEED = 1500;
/** So many contacts answer a pulse at most: the nearest ones. */
const MOST_ECHOES = 5;
const SERPENT_REACH = 260;
/** Burst of a hurled block of ice, metres, as in `Leviathan.ts`. */
const CHUNK_BLAST = 44;

/** Chapter 2: radar in the fog, searchlights, jammers, ice, and the Leviathan. */
export class IceSounds implements SoundLayer {
  private readonly watchers: readonly Watcher[];
  private readonly serpents: readonly Leviathan[];
  private readonly clamps: readonly IceClamp[];
  private readonly phantoms: readonly Phantom[];
  /** Phantoms that are out of their cloak. */
  private readonly bare = new WeakSet<Phantom>();
  private readonly suspicion = new WeakMap<Watcher, number>();
  private readonly moods = new Changes<string>();
  private readonly crashes = new Changes<number>();
  private readonly frost = new Flip();
  private readonly known = new WeakSet();
  private readonly before = new Vector3();

  constructor(private readonly stage: Stage) {
    const { audio, roster } = stage;
    this.watchers = roster.of(Watcher);
    this.serpents = roster.of(Leviathan);
    this.clamps = roster.of(IceClamp);
    this.phantoms = roster.of(Phantom);
    stage.on('abilityUsed', ({ ability, position }) => {
      if (ability === 'radarPulse') {
        audio.play('radarPulse', { volume: 1, reverb: 0.5 });
        this.answer();
      } else if (ability === 'sensorSweep') {
        audio.play('radarPulse', { at: position, volume: 1.2, rate: 0.8, reach: 400, reverb: 0.5 });
      }
    });
    stage.on('telegraphEnded', ({ telegraph, wasCancelled }) => {
      if (wasCancelled || telegraph.shape.kind !== 'corridor') return;
      const owner = stage.world.entity(telegraph.ownerId);
      if (!(owner instanceof Eclipse) || owner.remembered !== 'boss_leviathan') return;
      audio.play('leviathanRush', { at: stage.place(telegraph), volume: 0.9, reach: 300 });
    });
  }

  update(dt: number): void {
    const { audio, world, ear } = this.stage;
    if (world.visibility?.isJammed(ear)) {
      const jammer = this.stage.nearest(world.visibility.jammers);
      const gap = jammer ? this.stage.distanceTo(jammer.position) / jammer.jamRadius : 1;
      audio.loop('jamming', 0.1 + 0.22 * (1 - clamp(gap, 0, 1)));
    }
    for (const watcher of this.watchers) this.watch(watcher);
    for (const phantom of this.phantoms) this.unveil(phantom);
    for (const clamped of this.clamps) {
      if (this.known.has(clamped)) continue;
      this.known.add(clamped);
      const at = clamped.position;
      if (clamped.growth < 0.5) audio.play('iceGrow', { at, volume: 1.2, reach: 300 });
    }
    const frozen = this.frost.to(hasGunFrost(world));
    if (frozen > 0) audio.play('gunFreeze', { volume: 0.9 });
    else if (frozen < 0) audio.play('gunThaw', { volume: 0.7 });
    for (const hazard of world.hazards) this.breathe(hazard);
    for (const serpent of this.serpents) this.follow(serpent, dt);
  }

  /** A cloak gives way with a crackle, just before the strike. It closes far more quietly. */
  private unveil(phantom: Phantom): void {
    const { audio } = this.stage;
    const { cloak, position: at } = phantom;
    const isBare = this.bare.has(phantom);
    if (!isBare && cloak < 0.45) {
      this.bare.add(phantom);
      audio.play('uncloak', { at, volume: 1.1, reach: 300 });
    } else if (isBare && cloak > 0.75) {
      this.bare.delete(phantom);
      audio.play('uncloak', { at, volume: 0.45, rate: 0.72 });
    }
  }

  /** What it hurls with its tail is ice and breaks like ice. */
  onBlast({ damage, radius, position: at }: GameEvents['blast']): boolean {
    if (damage !== 'kinetic' || radius !== CHUNK_BLAST || this.serpents.length === 0) return false;
    this.stage.audio.play('iceBreak', { at, volume: 1.3, rate: 0.9, reach: 240 });
    return true;
  }

  /** Every contact sends a blip back, the far ones later: one hears how many there are. */
  private answer(): void {
    const { audio, world, ear } = this.stage;
    if (world.visibility?.isJammed(ear)) return;
    const contacts = world.entities
      .filter(({ faction, isAlive }) => faction === 'alien' && isAlive)
      .map(({ position }) => ({ position, distance: Vector3.Distance(position, ear) }))
      .filter(({ distance }) => distance < PULSE_RANGE)
      .sort((a, b) => a.distance - b.distance);
    for (const [i, { position, distance }] of contacts.slice(0, MOST_ECHOES).entries()) {
      // Apart enough to be counted, although the swarm answers all at once.
      const delay = Math.max(distance / PULSE_SPEED, 0.25) + i * 0.09;
      const rate = 1.15 - (0.35 * distance) / PULSE_RANGE;
      audio.play('radarEcho', { at: position.clone(), volume: 1.3, reach: 1400, delay, rate });
    }
  }

  /** A lamp that has found something, and the call for help once it is sure. */
  private watch(watcher: Watcher): void {
    const { audio } = this.stage;
    const before = this.suspicion.get(watcher) ?? 0;
    const { suspicion, position } = watcher;
    this.suspicion.set(watcher, suspicion);
    if (before < 0.12 && suspicion >= 0.12) audio.play('spotted', { volume: 0.6 });
    if (before > 0.85 && suspicion < 0.2) {
      audio.play('alertCall', { at: position, volume: 1.3, reach: 900, reverb: 0.6 });
    }
  }

  private breathe(hazard: Hazard): void {
    if (!(hazard instanceof ColdBreath) || this.known.has(hazard)) return;
    this.known.add(hazard);
    const { origin, direction, length } = hazard;
    const at = this.stage.passing(origin, origin.add(direction.scale(length)));
    this.stage.audio.play('leviathanBreath', { at, volume: 1.2, reach: 350, reverb: 0.3 });
  }

  private follow(serpent: Leviathan, dt: number): void {
    const { audio } = this.stage;
    const { mode, position, links } = serpent;
    // The body grinds past, link after link: what is heard is the part that is closest.
    const near = this.stage.nearest(links) ?? serpent;
    const speed = Vector3.Distance(position, this.before) / Math.max(dt, 1e-3);
    this.before.copyFrom(position);
    const haste = clamp(speed / 340, 0, 1.6);
    audio.loop('serpent', 0.35 + 0.4 * haste, 0.75 + 0.35 * haste, near.position, SERPENT_REACH);
    if (this.crashes.of(serpent, serpent.crashes)) {
      audio.play('blastImpact', { at: position, volume: 2.4, rate: 0.75, reach: 500 });
      audio.play('iceBreak', { at: position, volume: 2, rate: 0.6, reach: 500 });
      audio.play('leviathanVoice', {
        at: position,
        volume: 0.8,
        rate: 0.7,
        reach: 600,
        delay: 0.5,
      });
    }
    if (!this.moods.of(serpent, mode)) return;
    if (mode === 'aim') audio.play('leviathanVoice', { at: position, reach: 700, rate: 1.15 });
    else if (mode === 'coil')
      audio.play('leviathanCoil', { at: position, volume: 1.2, reach: 700 });
    else if (mode === 'dash') audio.play('leviathanRush', { at: this.stage.ear, volume: 0.9 });
  }
}
