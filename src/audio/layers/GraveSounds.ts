import type { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { GameEvents } from '@/contracts/events';
import { AdriftShip } from '@/gameplay/AdriftShip';
import { BlackBox } from '@/gameplay/BlackBox';
import { AbandonedStation, Collector, Turbine } from '@/gameplay/Derelict';
import { Eclipse } from '@/gameplay/enemies/Eclipse';
import { Revenant } from '@/gameplay/enemies/Revenant';
import type { RevenantMood } from '@/gameplay/enemies/Revenant';
import { PulsarBeam } from '@/gameplay/hazards/PulsarBeam';
import { HeatTrace, ReactorWreck } from '@/gameplay/HeatTrace';
import { clamp } from '@/gameplay/mathUtils';

import { Changes, Flip } from './Stage';
import type { SoundLayer, Stage } from './Stage';

/** Seconds that the recording of a passing beam takes to reach its loudest moment. */
const PASS_RISE = 1.9;
/** The instruments call for shelter this long before the beam is there. */
const CALL_SECONDS = 6;
const REVENANT_REACH = 380;

/** Chapter 6: the pulsar, cables, the station that wakes up, and the Revenant. */
export class GraveSounds implements SoundLayer {
  private readonly boxes: readonly BlackBox[];
  private readonly adrift: readonly AdriftShip[];
  private readonly turbines: readonly Turbine[];
  private readonly collectors: readonly Collector[];
  private readonly stations: readonly AbandonedStation[];
  private readonly reactors: readonly ReactorWreck[];
  private readonly revenants: readonly Revenant[];
  private readonly passes = new Flip();
  private readonly calls = new Flip();
  private readonly hunted = new Flip();
  private readonly carriers = new Changes<unknown>();
  private readonly power = new Changes<number>();
  private readonly moods = new Changes<RevenantMood>();

  constructor(private readonly stage: Stage) {
    const { audio, roster, world } = stage;
    this.boxes = roster.of(BlackBox);
    this.adrift = roster.of(AdriftShip);
    this.turbines = roster.of(Turbine);
    this.collectors = roster.of(Collector);
    this.stations = roster.of(AbandonedStation);
    this.reactors = roster.of(ReactorWreck);
    this.revenants = roster.of(Revenant);
    stage.on('abilityUsed', ({ ability }) => {
      if (ability === 'tow') audio.play('cableHook', { volume: 0.9 });
      else if (ability === 'release') audio.play('cableLoose', { volume: 0.9 });
    });
    stage.on('telegraphEnded', ({ telegraph, wasCancelled }) => {
      if (wasCancelled || telegraph.shape.kind !== 'corridor') return;
      const owner = world.entity(telegraph.ownerId);
      const isSlash =
        owner instanceof Revenant ||
        (owner instanceof Eclipse && owner.remembered === 'boss_revenant');
      if (isSlash) audio.play('slash', { at: stage.place(telegraph), volume: 1.2, reach: 260 });
    });
  }

  update(): void {
    const { audio, world, ear } = this.stage;
    const beam = PulsarBeam.of(world);
    if (beam?.isActive) this.sweep(beam, beam.secondsUntil(ear, world.time));
    const trace = HeatTrace.of(world);
    if (this.hunted.to((trace?.hunters ?? 0) > 0) > 0) audio.play('swarmWakes', { volume: 0.7 });
    for (const box of this.boxes) this.carry(box);
    for (const ship of this.adrift) {
      if (ship.state === 'towed') this.strain(0.32);
      else if (ship.hook > 0) audio.loop('cable', 0.25, 0.7 + 0.6 * ship.hook);
    }
    const turbine = this.stage.nearest(this.turbines);
    if (turbine && turbine.spin > 0.02) {
      const { position: at, spin } = turbine;
      audio.loop('turbine', 0.35 + 0.75 * spin, 0.35 + 0.75 * spin, at, 340);
    }
    for (const wreck of this.reactors) {
      if (wreck.isBurning) audio.loop('storm', 0.7, 1.25, wreck.position, 240);
    }
    for (const station of this.stations) {
      if (!this.power.of(station, station.power)) continue;
      const rate = 0.85 + 0.12 * station.power;
      audio.play('stationWake', { at: station.position, volume: 1.4, rate, reach: 900 });
    }
    for (const revenant of this.revenants) this.follow(revenant);
  }

  /** The beam that burns the hull is one long crackle and not a row of blows. */
  onHit({ targetId, damage, severity }: GameEvents['hit']): boolean {
    if (damage !== 'electric' || severity > 0.2) return false;
    const { world } = this.stage;
    const beam = PulsarBeam.of(world);
    const place = world.entity(targetId)?.position;
    return beam !== null && place !== undefined && beam.secondsUntil(place, world.time) === 0;
  }

  onBlast({ position: at, damage, radius }: GameEvents['blast']): boolean {
    const { audio } = this.stage;
    if (damage === 'plasma' && this.turbines.some((entry) => isAt(entry.position, at))) {
      audio.play('turbineKick', { at, volume: 1.2, reach: 400, reverb: 0.3 });
      return true;
    }
    if (damage === 'electric' && this.collectors.some((entry) => isAt(entry.position, at))) {
      audio.play('charge', { at, volume: 1.2, reach: 900 });
      return true;
    }
    if (damage === 'plasma' && this.stations.some((entry) => isAt(entry.position, at))) return true;
    if (damage !== 'rift' || radius !== 120) return false;
    const risen = this.revenants.some((entry) => isAt(entry.position, at));
    if (risen) audio.play('revenantRise', { at, volume: 1.3, reach: 600, reverb: 0.6 });
    return risen;
  }

  private sweep(beam: PulsarBeam, seconds: number): void {
    const { audio } = this.stage;
    if (this.calls.to(seconds < CALL_SECONDS) > 0 && !beam.isPlayerCovered) {
      audio.play('shelterCall', { volume: 0.95 });
    }
    const quiet = beam.isPlayerCovered ? 0.4 : 1;
    if (this.passes.to(seconds < PASS_RISE) > 0) audio.play('pulsarPass', { volume: 0.9 * quiet });
    if (beam.glare > 0.02) audio.loop('radiation', 0.6 * beam.glare * quiet);
  }

  private carry(box: BlackBox): void {
    const { audio, world } = this.stage;
    const { carrier, position: at } = box;
    if (this.carriers.of(box, carrier)) {
      audio.play(carrier ? 'cableHook' : 'cableLoose', { at, volume: 1 });
    }
    if (carrier && carrier === world.player) this.strain(0.26);
  }

  /** A cable under load groans more the faster the tug pulls. */
  private strain(volume: number): void {
    const { audio, world } = this.stage;
    const pull = clamp((world.player?.velocity.length() ?? 0) / 160, 0, 1);
    audio.loop('cable', volume * (0.4 + 0.6 * pull), 0.85 + 0.25 * pull);
  }

  private follow(revenant: Revenant): void {
    const { audio } = this.stage;
    const { mood, position: at } = revenant;
    if (mood === 'mend') audio.loop('mending', 1, 1, at, REVENANT_REACH);
    if (!this.moods.of(revenant, mood)) return;
    if (mood === 'dead') {
      audio.play('revenantVoice', { at, volume: 1.2, rate: 0.7, reach: 800, reverb: 0.7 });
      audio.duckMusic(0.6, 4);
    } else if (mood === 'reel') {
      audio.play('revenantVoice', { at, volume: 1, rate: 1.3, reach: 600, reverb: 0.4 });
    }
  }
}

const isAt = (place: Vector3, at: Vector3): boolean => place.subtract(at).lengthSquared() < 1;
