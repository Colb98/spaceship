import { buildLoadout, createHangar } from '@/gameplay/progression';
import type { PlayerLoadout } from '@/gameplay/PlayerShip';

/** What a player brings to chapter 8: parts at level 4 and a gun from an earlier chapter. */
export function chapter8Loadout(): PlayerLoadout {
  const hangar = createHangar();
  hangar.upgrades = { engine: 4, wings: 4, hull: 4, cockpit: 4, reactor: 4 };
  hangar.primary = 'gatlingRail';
  hangar.abilities = ['emp', 'shieldBurst'];
  return buildLoadout(hangar, 0.022);
}
