import { PartState } from '@/contracts/parts';
import { DISHES, JammerImage } from '@/gameplay/enemies/Jammer';
import type { Entity } from '@/gameplay/Entity';
import { damp } from '@/gameplay/mathUtils';
import { weakSpotsToRef } from '@/gameplay/weakSpots';
import type { WeakSpot } from '@/gameplay/weakSpots';

import type { ModelInstance } from '../ModelLibrary';

/**
 * One language for all large enemies: what can be shot now glows gold and beats, what is covered
 * has its fire banked, and the lights of the hull step back behind both.
 */

/** Brightness of the lines on hulls that would outshine the parts to shoot at. */
const HULL_GLOW: Readonly<Record<string, number>> = {
  // The rings of its lance.
  alien_frigate: 0.55,
  // The bright ladder of its mast.
  alien_jammer: 0.2,
  // The grille in its drum, and the seams.
  alien_smelter: 0.35,
  // Seams along her sides, eyes, and the pores of her skin.
  boss_broodmother: 0.6,
  boss_forge_titan: 0.5,
  // Rows of golden windows.
  alien_cruiser: 0.4,
  alien_siege_gun: 0.4,
};
/** Mouths, chimneys and nozzles in hulls, which shine by the light of engines. */
const HULL_FIRE: Readonly<Record<string, number>> = {
  alien_smelter: 0.35,
  boss_forge_titan: 0.35,
};
/** Parts of the model that only decorate, by kind: they dim together with the hull. */
const DECOR: Readonly<Record<string, readonly string[]>> = {
  alien_smelter: ['furnace_shutter'],
  boss_forge_titan: ['arm_l', 'arm_r', 'leg_l', 'leg_r', 'head'],
};
/** Kinds whose parts keep their own colours: their rigs tell the story in another way. */
const OWN_COLOURS = new Set(['boss_tempest_gale', 'boss_tempest_surge', 'boss_prism_warden']);

/** Lights the parts of an enemy by what a shot at them does. Call it after its rig has moved. */
export function showLure(entity: Entity, model: ModelInstance, dt: number): void {
  const { kind } = entity;
  if (entity.faction !== 'alien' || OWN_COLOURS.has(kind)) return;
  if (entity instanceof JammerImage) {
    // The picture lies in every detail, or nobody would need the radar.
    model.parts.get('hull')?.setStripGlow(HULL_GLOW[kind] ?? 1);
    for (const id of DISHES) model.parts.get(id)?.setLure(1);
    return;
  }
  const spots = weakSpotsToRef(entity, found);
  if (spots.length === 0) return;
  // Gold is the way to win. Guns and engines keep their colours unless nothing else can be hit.
  let hasKey = false;
  for (const { isOpen, isKey } of spots) hasKey ||= isOpen && isKey;
  for (const spot of spots) {
    const part = model.parts.get(spot.part);
    if (!part || spot.part === 'hull') continue;
    // Half open is half golden.
    const open = Math.min(1, Math.max(0, (spot.softness - 0.4) / 0.5));
    const wanted = !spot.isOpen ? -1 : spot.isKey || !hasKey ? open : 0;
    part.setLure(damp(part.lure, wanted, wanted > part.lure ? 0.12 : 0.25, dt));
  }
  for (const id of entity.parts.ids()) {
    // What is broken has nothing to say any more.
    if (entity.parts.stateOf(id) === PartState.Broken) model.parts.get(id)?.setLure(0);
  }
  const glow = HULL_GLOW[kind];
  if (glow === undefined) return;
  const hull = model.parts.get('hull');
  hull?.setStripGlow(glow);
  const fire = HULL_FIRE[kind];
  if (fire !== undefined) hull?.setEngineGlow(fire);
  for (const id of DECOR[kind] ?? []) model.parts.get(id)?.setStripGlow(glow);
}

const found: WeakSpot[] = [];
