import { GameApp } from '@/game/GameApp';
import type { Page, PageContext } from '@/scenes/Page';

/** The game itself. `mission=1-1` starts a mission at once, without menus. */
export function createGamePage(context: PageContext): Promise<Page> {
  return GameApp.create(context);
}
