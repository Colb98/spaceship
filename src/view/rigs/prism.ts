import type { BurningGlass } from '@/gameplay/enemies/BurningGlass';
import type { Hauler } from '@/gameplay/enemies/Hauler';
import { Mirage, PRISM_IDS } from '@/gameplay/enemies/PrismWarden';
import type { PrismWarden, WardenMirror } from '@/gameplay/enemies/PrismWarden';
import { LightBeam } from '@/gameplay/hazards/LightBeam';
import type { Lighthouse } from '@/gameplay/Lighthouse';
import { clamp } from '@/gameplay/mathUtils';
import type { ResonantCrystal } from '@/gameplay/ResonantCrystal';
import type { World } from '@/gameplay/World';

import type { ModelInstance } from '../ModelLibrary';
import { pose, warm, works } from './pose';

const PETALS = ['door_1', 'door_2', 'door_3', 'door_4', 'door_5', 'door_6'] as const;

/** The Warden and its images. The images always stand open: that is part of the lie. */
export function openWarden(
  warden: PrismWarden | Mirage,
  model: ModelInstance,
  world: World,
  dt: number,
): void {
  const openness = warden instanceof Mirage ? 1 : warden.openness;
  for (const id of PETALS) pose(model, id, 1.15 * openness, 0, 0, 0.08, dt);
  const beat = 0.12 * openness * Math.sin(world.time * 5);
  model.parts.get('core')?.setStripGlow(0.6 + 0.8 * openness + beat);
  for (const id of PRISM_IDS) model.parts.get(id)?.setVisible(works(warden, id));
}

/** A lit mirror fills with light from the rim inwards: the moment to break it. */
export function lightMirror(mirror: WardenMirror, model: ModelInstance, dt: number): void {
  for (const [i, id] of ['glow_1', 'glow_2', 'glow_3'].entries()) {
    warm(model, id, mirror.lit > 0 ? 9 : 1, dt, 0.08 + i * 0.1);
  }
}

export function narrowPupil(
  glass: BurningGlass,
  model: ModelInstance,
  world: World,
  dt: number,
): void {
  const isAiming = world.telegraphs.active.some(({ ownerId }) => ownerId === glass.id);
  warm(model, 'focus', isAiming ? 4 : 0.3, dt, isAiming ? 0.5 : 0.15);
}

export function strainPods(hauler: Hauler, model: ModelInstance, world: World): void {
  for (const id of ['pod_1', 'pod_2', 'pod_3']) {
    const part = model.parts.get(id);
    if (!part) continue;
    const damage = 1 - hauler.parts.conditionOf(id);
    part.setVisible(works(hauler, id));
    part.setEngineGlow(1 + damage * (1 + 0.4 * Math.sin(world.time * 17)));
  }
}

export function chargeLens(lighthouse: Lighthouse, model: ModelInstance, world: World): void {
  const beam = world.hazards.find((hazard) => hazard instanceof LightBeam);
  const charge = beam instanceof LightBeam && lighthouse.isAlive ? beam.charge : 0;
  model.parts.get('fresnel')?.setEngineGlow(1 + 0.8 * charge ** 2);
}

/** Under tension: it shivers, and more so with every shot that it has taken. */
export function shiver(crystal: ResonantCrystal, model: ModelInstance, world: World): void {
  const strain = clamp(1 - crystal.parts.conditionOf('hull'), 0, 1);
  const speed = 21 + 40 * strain;
  const reach = 0.006 + 0.02 * strain;
  const t = world.time * speed + crystal.id;
  pose(model, 'hull', reach * Math.sin(t), reach * Math.sin(t * 1.31), 0, 0.001, 1);
  model.parts.get('hull')?.setEngineGlow(1 + strain);
}
