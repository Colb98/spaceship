import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { describe, expect, it } from 'vitest';

import { createPilotCommand } from '@/contracts/command';
import { Broodmother } from '@/gameplay/enemies/Broodmother';
import { lookRotationToRef } from '@/gameplay/mathUtils';
import type { MissionMarker } from '@/gameplay/Mission';
import { PlayerShip } from '@/gameplay/PlayerShip';
import { Prop } from '@/gameplay/Prop';
import { World } from '@/gameplay/World';

import { SpotTracker } from './SpotTracker';
import type { TrackedSpot } from './SpotTracker';

const idle = createPilotCommand();
const PIXEL = 0.0013;

/** The Broodmother asleep in the middle, and somebody who looks at her. */
class Scene {
  readonly world = new World('spots');
  readonly player = this.world.spawnPlayer(new PlayerShip());
  readonly mother = this.world.spawn(new Broodmother());
  readonly tracker = new SpotTracker(this.world);

  constructor() {
    this.mother.teleport(Vector3.Zero(), Quaternion.Identity());
    this.mother.parts.setArmour('core', 1);
    this.mother.stunned = 1e6;
  }

  /** Stays at `from` and looks at `goal` for that many seconds. */
  look(from: Vector3, goal: Vector3, seconds = 1): void {
    const { world, player, tracker } = this;
    const ahead = goal.subtract(from).normalize();
    const aim = lookRotationToRef(ahead, Vector3.UpReadOnly, new Quaternion());
    for (let t = 0; t < seconds; t += 1 / 60) {
      player.place(from, aim);
      player.flight.throttle = 0;
      world.step(idle);
      tracker.update(from, ahead, PIXEL, 1, 1 / 60);
    }
  }

  spot(part: string): TrackedSpot | undefined {
    return this.tracker.spots.find((spot) => spot.part === part);
  }
}

describe('marks on weak spots', () => {
  it('has the part under the crosshair in focus, and marks the others on this side', () => {
    const scene = new Scene();
    scene.look(new Vector3(620, 0, 95), new Vector3(128, 0, 95));
    const { tracker } = scene;
    expect(tracker.focus?.part).toBe('bay_2');
    expect(tracker.covered).toBeNull();
    expect(scene.spot('bay_4')?.presence).toBeGreaterThan(0.95);
    expect(scene.spot('bay_4')?.sight).toBeGreaterThan(0.95);
    expect(scene.spot('bay_4')?.weight).toBeGreaterThan(0.7);
    // On the far side only a hint of it is left, and guns away from the crosshair are quiet.
    expect(scene.spot('bay_1')?.sight).toBeLessThan(0.05);
    expect(scene.spot('launcher')?.weight).toBeLessThan(0.05);
  });

  it('says of a part that is shut that it is shut', () => {
    const scene = new Scene();
    scene.look(new Vector3(700, 0, 20), new Vector3(0, 0, 10));
    expect(scene.tracker.focus).toBeNull();
    expect(scene.tracker.covered?.part).toBe('core');
    expect(scene.tracker.coverage).toBeGreaterThan(0.9);
    expect(scene.spot('core')?.presence).toBe(0);
  });

  it('shows the way round when everything open lies behind the hull', () => {
    const scene = new Scene();
    const { mother, tracker, world, player } = scene;
    for (const part of ['bay_2', 'bay_4']) {
      world.damageEntity(
        mother,
        part,
        1e5,
        'kinetic',
        Vector3.Zero(),
        Vector3.Up(),
        Vector3.Up(),
        player.id,
      );
    }
    scene.look(new Vector3(700, 60, 20), new Vector3(0, 0, 20), 2);
    expect(tracker.wayRound.strength).toBeGreaterThan(0.9);
    // Along the picture, not into it.
    expect(Math.abs(tracker.wayRound.direction.x)).toBeLessThan(0.2);
    scene.look(new Vector3(-700, 0, 20), new Vector3(0, 0, 20), 2);
    expect(tracker.wayRound.strength).toBeLessThan(0.1);
  });

  it('puts the same brackets around something harmless that the mission wants shot', () => {
    const { world, player, tracker } = new Scene();
    const crate = world.spawn(new Prop('prop_clamp', 9));
    crate.teleport(new Vector3(0, 900, -400));
    const eye = new Vector3(0, 900, -800);
    const update = (): void => {
      for (let i = 0; i < 60; i++) tracker.update(eye, Vector3.Forward(), PIXEL, 1, 1 / 60);
    };
    const mark = (): TrackedSpot | undefined =>
      tracker.spots.find(({ entity }) => entity === crate);
    const hit = (): void => {
      const [at, up] = [crate.position.clone(), Vector3.Up()];
      world.damageEntity(crate, 'hull', 5, 'kinetic', at, up, up, player.id);
    };
    update();
    hit();
    expect(mark()).toBeUndefined();
    expect(tracker.hits).toBe(0);
    // A place to visit gets no brackets, a target does, and each shot at it is answered.
    const marker: MissionMarker = { kind: 'objective', target: crate, label: null };
    tracker.markers = [marker];
    update();
    expect(mark()).toBeUndefined();
    marker.isTarget = true;
    update();
    hit();
    expect(mark()?.presence).toBeGreaterThan(0.9);
    expect(tracker.hits).toBe(1);
    expect(tracker.wayRound.strength).toBeLessThan(0.1);
  });

  it('counts what got through and what did not', () => {
    const { world, mother, player, tracker } = new Scene();
    const shoot = (part: string, sourceId = player.id): void => {
      const [at, up] = [Vector3.Zero(), Vector3.Up()];
      world.damageEntity(mother, part, 5, 'kinetic', at, up, up, sourceId);
    };
    shoot('bay_1');
    shoot('hull');
    shoot('core');
    shoot('bay_1', mother.id);
    expect([tracker.hits, tracker.wasted]).toEqual([1, 2]);
    expect(tracker.wastedOn).toBe(mother.id);
  });
});
