import type { PageFactory } from '../Page';

/**
 * Pages by name. Each area has its own test page, so it can be judged without playing to it.
 * Add new pages here; the default page is the game.
 */
export const PAGES: Readonly<Record<string, () => Promise<PageFactory>>> = {
  game: async () => (await import('./gamePage')).createGamePage,
  flight: async () => (await import('./flightPage')).createFlightPage,
  models: async () => (await import('./modelsPage')).createModelsPage,
  ui: async () => (await import('./uiPage')).createUiPage,
  vfx: async () => (await import('./vfxPage')).createVfxPage,
  world: async () => (await import('./worldPage')).createWorldPage,
};

export const DEFAULT_PAGE = 'game';
