import type { HullId } from '@/gameplay/progression';
import type { Entity } from '@/gameplay/Entity';
import type { EntityLook } from '@/view/EntityViews';
import { MODEL_NAMES } from '@/view/ModelLibrary';
import type { ModelName } from '@/view/ModelLibrary';

/** Name of the paint that holds the livery chosen in the workshop. */
export const PLAYER_PAINT = 'player';

/** Models that stand in while the real one is not in the build. */
const STAND_INS: Readonly<Record<string, ModelName>> = {
  escort_drone: 'player_interceptor',
  decoy: 'player_interceptor',
  boss_revenant: 'alien_ace',
  revenant_decoy: 'alien_ace',
  alien_husk: 'player_interceptor',
  alien_scavenger: 'alien_courier',
  prop_scrap_heap: 'player_interceptor',
};

/** Sizes for as long as another model stands in. */
const STAND_IN_SCALES: Readonly<Record<string, number>> = {
  boss_revenant: 1.85,
  revenant_decoy: 1.85,
  alien_husk: 1.1,
  alien_scavenger: 1.5,
  prop_scrap_heap: 1.9,
};

/** Small enemies are drawn larger than life: they fight at 300 m, where 6 m is a few pixels. */
const SCALES: Readonly<Record<string, number>> = {
  alien_drone: 1.75,
  alien_interceptor: 1.25,
  alien_courier: 1.4,
};

export function modelFor(kind: string): ModelName | null {
  return MODEL_NAMES.find((name) => name === kind) ?? STAND_INS[kind] ?? null;
}

/** Chooses the model of an entity. Things without one, such as leeches of light, stay unseen. */
export function lookOf(entity: Entity, hull: HullId): EntityLook | null {
  const kind = entity.kind === 'player' ? `player_${hull}` : entity.kind;
  const model = modelFor(kind);
  if (!model) return null;
  const scale = SCALES[entity.kind] ?? (model === kind ? undefined : STAND_IN_SCALES[kind]);
  if (scale !== undefined) return { model, scale };
  // The only freighter without a side is the Halcyon, long lost in the ice.
  if (entity.kind === 'ship_freighter' && entity.faction === 'neutral') {
    return { model, paint: 'freighterFrost' };
  }
  if (entity.kind === 'escort_drone') return { model, paint: PLAYER_PAINT, scale: 0.32 };
  if (entity.kind === 'decoy') return { model, paint: PLAYER_PAINT, scale: 0.6 };
  return entity.faction === 'player' && entity.kind === 'player'
    ? { model, paint: PLAYER_PAINT }
    : { model };
}

const ALWAYS = ['prop_buoy', 'alien_mine', 'pickup_scrap', 'pickup_core', 'projectile_missile'];

/** Models that have to be loaded before a mission starts. */
export function modelsFor(kinds: readonly string[], hull: HullId): ModelName[] {
  const names = new Set<ModelName>();
  const all = [`player_${hull}`, 'escort_drone', ...ALWAYS, ...kinds];
  for (const kind of all) {
    const model = modelFor(kind);
    if (model) names.add(model);
  }
  return [...names];
}
