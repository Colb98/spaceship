import type { HudStatus } from '@/contracts/hud';
import { AdriftShip } from '@/gameplay/AdriftShip';
import { BlackBox } from '@/gameplay/BlackBox';
import { AccretionStream } from '@/gameplay/hazards/AccretionStream';
import { GunFrost } from '@/gameplay/hazards/ColdBreath';
import { FireWave } from '@/gameplay/hazards/FireWave';
import { GravityField } from '@/gameplay/hazards/GravityField';
import { LivingBody } from '@/gameplay/hazards/LivingBody';
import { PulsarBeam } from '@/gameplay/hazards/PulsarBeam';
import { SolarStorm } from '@/gameplay/hazards/SolarStorm';
import { HARMFUL_DENSITY, SporeField } from '@/gameplay/hazards/SporeField';
import { HeatTrace } from '@/gameplay/HeatTrace';
import { DOSE, Infection } from '@/gameplay/InfectedStation';
import { clamp } from '@/gameplay/mathUtils';
import type { World } from '@/gameplay/World';

/** Distance at which the fire wave starts to be mentioned. */
const FIRE_NEAR = 1500;
/** Breath of a giant from which on it is worth a sign, and its full strength, metres per second. */
const BREEZE = 9;
const GALE = 60;
/** Seconds before the beam of the neutron star arrives at which its sign comes up. */
const BEAM_NOTICE = 8;

/** The signs under the crosshair: what the place does to the ship right now. */
export function statusesOf(world: World): HudStatus[] {
  const { player, visibility } = world;
  const statuses: HudStatus[] = [];
  if (!player?.isAlive) return statuses;
  if (player.disrupted > 0) statuses.push({ id: 'noInstruments', tone: 'alert', level: null });
  for (const hazard of world.hazards) {
    if (hazard instanceof SolarStorm) {
      if (!hazard.isDangerous) continue;
      const isSafe = !hazard.isPlayerExposed;
      statuses.push({
        id: isSafe ? 'shade' : hazard.phase === 'burning' ? 'exposed' : 'stormSoon',
        tone: isSafe ? 'good' : 'alert',
        level: clamp((hazard.phaseEndsAt - world.time) / 12, 0, 1),
      });
    } else if (hazard instanceof FireWave) {
      const lead = hazard.leadOf(player.position);
      if (lead > FIRE_NEAR) continue;
      statuses.push({ id: 'fireBehind', tone: 'alert', level: clamp(lead / FIRE_NEAR, 0, 1) });
    } else if (hazard instanceof GunFrost) {
      statuses.push({ id: 'gunsFrozen', tone: 'alert', level: null });
    } else if (hazard instanceof SporeField) {
      if (hazard.density < HARMFUL_DENSITY) continue;
      statuses.push({ id: 'spores', tone: 'alert', level: hazard.density });
    } else if (hazard instanceof Infection) {
      const { serum } = hazard;
      statuses.push({ id: 'serum', tone: serum < DOSE ? 'alert' : 'info', level: serum });
    } else if (hazard instanceof PulsarBeam) {
      const seconds = hazard.secondsUntil(player.position, world.time);
      if (seconds > BEAM_NOTICE) continue;
      const isSafe = hazard.isPlayerCovered;
      statuses.push({
        id: isSafe ? 'beamCover' : seconds === 0 ? 'beamHit' : 'beamSoon',
        tone: isSafe ? 'good' : 'alert',
        level: clamp(seconds / BEAM_NOTICE, 0, 1),
      });
    } else if (hazard instanceof HeatTrace) {
      const { isCold, heat } = hazard;
      statuses.push({ id: isCold ? 'cold' : 'hot', tone: isCold ? 'good' : 'alert', level: heat });
    } else if (hazard instanceof LivingBody) {
      const { wind } = hazard;
      if (!hazard.isPlayerInside || Math.abs(wind) < BREEZE) continue;
      const level = clamp(Math.abs(wind) / GALE, 0, 1);
      statuses.push({ id: wind > 0 ? 'breathOut' : 'breathIn', tone: 'info', level });
    } else if (hazard instanceof GravityField) {
      if (hazard.isCrushed) statuses.push({ id: 'crushed', tone: 'alert', level: null });
      if (hazard.sling > 0.12) {
        statuses.push({ id: 'slingshot', tone: 'good', level: hazard.sling });
      }
      if (hazard.slowness > 0.25) {
        statuses.push({ id: 'slowTime', tone: 'info', level: hazard.slowness });
      }
    } else if (hazard instanceof AccretionStream) {
      if (hazard.isInLee) statuses.push({ id: 'lee', tone: 'good', level: null });
      else if (hazard.exposure > 0.15) {
        statuses.push({ id: 'stream', tone: 'alert', level: hazard.exposure });
      }
    }
  }
  if (world.entities.some((entity) => entity instanceof BlackBox && entity.isTowedBy(player))) {
    statuses.push({ id: 'towing', tone: 'info', level: null });
  }
  const load = world.entities.find(
    (entity) => entity instanceof AdriftShip && entity.hook > 0 && entity.state !== 'safe',
  );
  if (load instanceof AdriftShip) {
    const isFast = load.state === 'towed';
    statuses.push(
      isFast
        ? { id: 'inTow', tone: 'info', level: null }
        : { id: 'hooking', tone: 'good', level: load.hook },
    );
  }
  if (visibility) {
    if (visibility.isConcealed) statuses.push({ id: 'hidden', tone: 'good', level: null });
    if (visibility.isJammed(player.position)) {
      statuses.push({ id: 'jammed', tone: 'alert', level: null });
    }
    statuses.push({ id: 'pulse', tone: 'info', level: visibility.pulseReadiness });
  }
  return statuses.slice(0, 3);
}
