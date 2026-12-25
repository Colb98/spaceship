import type { HudStatus } from '@/contracts/hud';
import { GunFrost } from '@/gameplay/hazards/ColdBreath';
import { FireWave } from '@/gameplay/hazards/FireWave';
import { SolarStorm } from '@/gameplay/hazards/SolarStorm';
import { clamp } from '@/gameplay/mathUtils';
import type { World } from '@/gameplay/World';

/** Distance at which the fire wave starts to be mentioned. */
const FIRE_NEAR = 1500;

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
    }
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
