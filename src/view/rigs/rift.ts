import type { RiftAnchor } from '@/gameplay/enemies/RiftAnchor';
import type { Riftweaver } from '@/gameplay/enemies/Riftweaver';
import type { World } from '@/gameplay/World';

import type { ModelInstance } from '../ModelLibrary';
import { pose, warm, works } from './pose';

const LEGS = 6;

/** Claws that fold over the core, and let go of it right after gravity has turned. */
export function openClaws(anchor: RiftAnchor, model: ModelInstance, dt: number): void {
  const grip = anchor.isOpen ? 0 : 1;
  const half = anchor.isOpen ? 0.12 : 0.3;
  pose(model, 'claw_1', 0, -0.35 * grip, 0, half, dt);
  pose(model, 'claw_2', 0, 0.175 * grip, 0.3 * grip, half, dt);
  pose(model, 'claw_3', 0, 0.175 * grip, -0.3 * grip, half, dt);
  warm(model, 'core', anchor.isOpen ? 1.6 : 0.5, dt, 0.15);
}

/** Her legs feel their way along threads that nobody else can see. */
export function weave(weaver: Riftweaver, model: ModelInstance, world: World, dt: number): void {
  const isDazed = weaver.dazed > 0 || weaver.stunned > 0;
  for (let i = 1; i <= LEGS; i++) {
    const around = ((i * 2 - 1) * Math.PI) / LEGS;
    const reach = isDazed
      ? 0.05 * Math.sin(world.time * 19 + i * 2.1)
      : 0.032 * Math.sin(world.time * 1.3 + i * 1.7);
    const leg = `leg_${String(i)}`;
    pose(model, leg, -reach * Math.sin(around), reach * Math.cos(around), 0, 0.1, dt);
    // A web hangs between two legs and falls with either of them.
    const next = `leg_${String((i % LEGS) + 1)}`;
    model.parts.get(`web_${String(i)}`)?.setVisible(works(weaver, leg) && works(weaver, next));
  }
  const isBare = weaver.parts.armourOf('loom') < 0.05;
  warm(model, 'loom', isBare ? 1.6 + 0.3 * Math.sin(world.time * 8) : 0.8, dt, 0.15);
}
