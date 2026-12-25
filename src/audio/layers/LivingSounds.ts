import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { GameEvents } from '@/contracts/events';
import { Eclipse } from '@/gameplay/enemies/Eclipse';
import { Mycelion } from '@/gameplay/enemies/Mycelion';
import type { MycelionMood, Tentacle } from '@/gameplay/enemies/Mycelion';
import { Grazer } from '@/gameplay/Grazer';
import { LivingBody } from '@/gameplay/hazards/LivingBody';
import { SporeField } from '@/gameplay/hazards/SporeField';
import { Infection } from '@/gameplay/InfectedStation';
import { clamp } from '@/gameplay/mathUtils';

import type { SoundName } from '../sounds';
import { Changes, Flip } from './Stage';
import type { SoundLayer, Stage } from './Stage';

/** Wind in metres per second from which on a breath is a cough. */
const COUGH_WIND = 95;
/** Valves further away than this along the passage are not heard, metres. */
const VALVE_RANGE = 420;
/** Seconds between two calls of a grazing giant, shortest and longest. */
const SONG_PAUSE = [11, 19] as const;
/** A lash strikes in three places at once; each of these bursts has this radius, metres. */
const LASH_BLAST = 20;
/** Puff of a growth that the serum has killed, metres, as in `InfectedStation.ts`. */
const CURE_BLAST = 24;
const GIANT_REACH = 480;

const MOODS: Partial<Record<MycelionMood, SoundName>> = {
  gaping: 'mawOpen',
  digesting: 'swallow',
  spitting: 'spit',
};

/** Chapter 4: spores, the inside of a giant, grazing giants, and the Mycelion. */
export class LivingSounds implements SoundLayer {
  private readonly giants: readonly Mycelion[];
  private readonly grazers: readonly Grazer[];
  private readonly eclipses: readonly Eclipse[];
  private readonly moods = new Changes<MycelionMood>();
  private readonly strikes = new Changes<Tentacle['strike']>();
  private readonly gates = new Changes<boolean>();
  private readonly flinches = new Changes<number>();
  private readonly songs = new WeakMap<Grazer, number>();
  private readonly cough = new Flip();
  private lastCloud = 0;
  private cured = 0;

  constructor(private readonly stage: Stage) {
    this.giants = stage.roster.of(Mycelion);
    this.grazers = stage.roster.of(Grazer);
    this.eclipses = stage.roster.of(Eclipse);
    stage.on('telegraphStarted', ({ telegraph }) => {
      const { ownerId, shape } = telegraph;
      if (shape.kind !== 'corridor') return;
      const remembers = this.eclipses.some(
        ({ id, remembered }) => id === ownerId && remembered === 'boss_mycelion',
      );
      if (remembers) stage.audio.play('tentacleRise', { at: stage.place(telegraph), volume: 1 });
    });
  }

  update(): void {
    const { audio, world } = this.stage;
    const field = this.stage.hazard(SporeField);
    if (field) this.drift(field);
    let isCoughing = false;
    for (const hazard of world.hazards) {
      if (hazard instanceof LivingBody) isCoughing = this.fly(hazard) || isCoughing;
    }
    // The Mycelion spits, and that has a sound of its own.
    if (this.cough.to(isCoughing) > 0 && this.giants.length === 0) {
      audio.play('cough', { volume: 1, reverb: 0.5 });
    }
    const infection = this.stage.hazard(Infection);
    if (infection && infection.cured > this.cured) {
      this.cured = infection.cured;
      audio.play('serum', { volume: 0.7 });
    }
    for (const giant of this.giants) this.follow(giant);
    this.sing();
  }

  /** Spores that eat at the hull are heard as they hiss, not as blow after blow. */
  onHit({ targetId, damage, severity }: GameEvents['hit']): boolean {
    return damage === 'corrosive' && severity < 0.1 && this.stage.isPlayer(targetId);
  }

  onBlast({ damage, radius, position: at }: GameEvents['blast']): boolean {
    if (damage === 'kinetic' && radius === LASH_BLAST) {
      this.stage.audio.play('tentacleHit', { at, volume: 1.3, reach: 300, reverb: 0.3 });
      return true;
    }
    // The serum has a sound of its own.
    return damage === 'plasma' && radius === CURE_BLAST && this.stage.hazard(Infection) !== null;
  }

  onBeam({ damage, origin, end }: GameEvents['beamFired']): boolean {
    if (damage !== 'corrosive') return false;
    this.stage.audio.play('acid', { at: this.stage.passing(origin, end), volume: 1 });
    return true;
  }

  private drift({ density, clouds }: SporeField): void {
    const { audio } = this.stage;
    if (density > 0.02) audio.loop('spores', 0.65 * density ** 0.7, 0.85 + 0.3 * density);
    for (const { id, position, radius, fullRadius } of clouds) {
      if (id <= this.lastCloud) continue;
      this.lastCloud = id;
      // Clouds that were there from the start make no sound, those that swell up do.
      if (radius < fullRadius) audio.play('sporePuff', { at: position, volume: 1.2, reach: 260 });
    }
  }

  /** Inside a giant: its wind, its heart, its valves. Returns whether it coughs. */
  private fly(body: LivingBody): boolean {
    if (!body.isPlayerInside) return false;
    const { audio, world } = this.stage;
    const force = Math.abs(body.wind);
    this.stage.dull(0.32);
    audio.loop('stomach', 0.34);
    audio.loop('heartbeat', 0.3);
    audio.loop(
      'breathing',
      0.12 + 0.75 * clamp(force / 120, 0, 1),
      (body.wind < 0 ? 0.82 : 1.05) + clamp(force / 600, 0, 0.3),
    );
    for (const gate of body.gates) {
      const isOpen = gate.isOpenAt(world.time);
      if (!this.gates.of(gate, isOpen)) continue;
      if (Math.abs(gate.along - body.player.along) > VALVE_RANGE) continue;
      const at = body.passage.pointToRef(gate.along, new Vector3());
      audio.play(isOpen ? 'valveOpen' : 'valveClose', { at, volume: 1.2, reverb: 0.5 });
    }
    return force > COUGH_WIND;
  }

  private follow(giant: Mycelion): void {
    const { audio } = this.stage;
    const { position: at, mood, tentacles, phase, stomach } = giant;
    if (!stomach.isPlayerInside) {
      audio.loop('heartbeat', 0.6, 0.75 + 0.18 * phase, at, GIANT_REACH);
    }
    if (mood === 'inhaling') audio.loop('breathing', 1, 0.8, at, GIANT_REACH);
    const name = MOODS[mood];
    if (this.moods.of(giant, mood) && name) {
      if (stomach.isPlayerInside) audio.play(name, { volume: 1, reverb: 0.4 });
      else audio.play(name, { at, volume: 1.3, reach: GIANT_REACH, reverb: 0.4 });
    }
    for (const arm of tentacles) {
      if (!this.strikes.of(arm, arm.strike) || !arm.strike) continue;
      audio.play('tentacleRise', { at: arm.root, volume: 1.1, reach: GIANT_REACH });
    }
  }

  /** Giants call to each other across the fields, and cry out when somebody hurts them. */
  private sing(): void {
    const { audio, world } = this.stage;
    for (const grazer of this.grazers) {
      const { position: at, scale } = grazer;
      const isHurt = this.flinches.of(grazer, grazer.strays);
      const due = this.songs.get(grazer) ?? world.time + 2 + (grazer.id % 5) * 2.3;
      if (!isHurt && world.time < due) {
        this.songs.set(grazer, due);
        continue;
      }
      const [least, most] = SONG_PAUSE;
      this.songs.set(grazer, world.time + least + ((grazer.id * 0.618) % 1) * (most - least));
      const rate = (isHurt ? 1.35 : 1) / Math.sqrt(scale);
      audio.play('grazerSong', { at, volume: 1.1, rate, reach: 900, reverb: 0.9 });
    }
  }
}
