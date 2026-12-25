import { Color3 } from '@babylonjs/core/Maths/math.color';

import type { DamageKind, Faction, SurfaceKind } from '@/contracts/surfaces';

/**
 * The one colour that means "a heavy attack lands here". Nothing else in the game may come
 * near this hue: fire cools down to dark orange, never to red.
 */
export const DANGER_RED = new Color3(1, 0.035, 0.03);
/** Warnings for players who find red hard to see, by the name of the setting. */
export const DANGER_LIGHTS: Readonly<Record<'red' | 'yellow' | 'white', Color3>> = {
  red: DANGER_RED,
  yellow: new Color3(1, 0.72, 0.02),
  white: new Color3(0.85, 0.85, 0.9),
};
/** The same red for HTML and canvas. */
export const DANGER_RED_CSS = '#ff2d28';

/** Light given off by each kind of damage, linear and above 1. */
export const DAMAGE_COLORS: Readonly<Record<DamageKind, Color3>> = {
  kinetic: new Color3(1, 0.62, 0.26),
  plasma: new Color3(0.2, 0.62, 1),
  laser: new Color3(0.95, 0.42, 1),
  explosive: new Color3(1, 0.55, 0.2),
  collision: new Color3(1, 0.66, 0.32),
  electric: new Color3(0.42, 0.68, 1),
  corrosive: new Color3(0.55, 1, 0.16),
  rift: new Color3(0.56, 0.36, 1),
};

/** Colour of plasma by owner: ours is blue, theirs violet and pink. */
export const FACTION_COLORS: Readonly<Record<Faction, Color3>> = {
  player: new Color3(0.16, 0.6, 1),
  alien: new Color3(1, 0.24, 0.82),
  neutral: new Color3(1, 0.72, 0.4),
};

export const SHIELD_COLORS: Readonly<Record<Faction, Color3>> = {
  player: new Color3(0.2, 0.66, 1),
  alien: new Color3(0.72, 0.3, 1),
  neutral: new Color3(0.4, 0.9, 1),
};

/** What dust, smoke and chips of a surface look like in white light. */
export const SURFACE_COLORS: Readonly<Record<SurfaceKind, Color3>> = {
  metal: new Color3(0.36, 0.37, 0.4),
  shield: new Color3(0.4, 0.6, 0.8),
  rock: new Color3(0.27, 0.225, 0.185),
  ice: new Color3(0.5, 0.64, 0.74),
  crystal: new Color3(0.5, 0.75, 1),
  flesh: new Color3(0.26, 0.31, 0.1),
  planet: new Color3(0.42, 0.36, 0.3),
};
