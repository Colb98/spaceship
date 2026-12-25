import type { InputController } from '@/core/InputController';
import type { PlayerShip } from '@/gameplay/PlayerShip';
import type { World } from '@/gameplay/World';

/** Explosions further away than this many times their size are not felt. */
const BLAST_REACH = 14;

/** Lets the pilot feel hits, crashes, explosions and the own guns in the controller. */
export class Rumble {
  /** Setting of the player, 0 to 1. */
  strength = 1;

  constructor(
    world: World,
    player: PlayerShip,
    private readonly input: InputController,
  ) {
    const { events } = world;
    events.on('hit', ({ targetId, severity, surface }) => {
      if (targetId !== player.id) return;
      const isSoft = surface === 'shield';
      this.shake(isSoft ? 0.1 : 0.25 + severity * 0.75, isSoft ? 0.35 : 0.5, 0.1 + severity * 0.25);
    });
    events.on('collision', ({ entityId, impactSpeed, isGraze }) => {
      if (entityId !== player.id) return;
      if (isGraze) this.shake(0.12, 0.3, 0.06);
      else this.shake(Math.min(1, impactSpeed / 120), 0.6, 0.28);
    });
    events.on('shieldChanged', ({ entityId, isUp }) => {
      if (entityId === player.id && !isUp) this.shake(0.7, 0.9, 0.3);
    });
    events.on('explosion', ({ entityId, position, size }) => {
      if (entityId === player.id) return;
      const reach = size * BLAST_REACH + 120;
      const share = 1 - position.subtract(player.position).length() / reach;
      if (share > 0) this.shake(share, share * 0.5, 0.15 + Math.min(0.9, size / 160));
    });
    events.on('boostChanged', ({ entityId, isOn }) => {
      if (entityId === player.id && isOn) this.shake(0.45, 0.25, 0.22);
    });
    events.on('shotFired', ({ shooterId, weapon }) => {
      if (shooterId !== player.id) return;
      // A light tick for guns that fire many times per second, a kick for the large ones.
      const isHeavy =
        weapon === player.loadout.secondary.id || player.loadout.primary.interval > 0.4;
      this.shake(isHeavy ? 0.4 : 0, isHeavy ? 0.5 : 0.12, isHeavy ? 0.14 : 0.05);
    });
    events.on('playerDestroyed', () => {
      this.shake(1, 1, 0.9);
    });
  }

  private shake(low: number, high: number, seconds: number): void {
    if (this.strength <= 0) return;
    this.input.rumble(low * this.strength, high * this.strength, seconds);
  }
}
