import type { PageFactory } from '../Page';

/**
 * Pages by name. Each area has its own test page, so it can be judged without playing to it.
 * Add new pages here; the default page is the game.
 */
export const PAGES: Readonly<Record<string, () => Promise<PageFactory>>> = {
  flight: async () => (await import('./flightPage')).createFlightPage,
};

export const DEFAULT_PAGE = 'flight';
