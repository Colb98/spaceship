import type { Camera } from '@babylonjs/core/Cameras/camera';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { describe, expect, it } from 'vitest';

import { findMission } from '@/campaign/campaign';
import type { HudMarker } from '@/contracts/hud';
import { createPilotCommand } from '@/contracts/command';
import { STEP_SECONDS } from '@/core/FixedLoop';
import { TurningMirror } from '@/gameplay/Mirror';
import type { Mission } from '@/gameplay/Mission';
import { buildLoadout, createHangar } from '@/gameplay/progression';

import { HudStateBuilder } from './HudStateBuilder';
import { createMissionWorld } from './missionWorld';

const camera = {
  fov: 1,
  globalPosition: Vector3.Zero(),
  getTransformationMatrix: () => Matrix.Identity(),
  getDirectionToRef: (_: Vector3, out: Vector3) => out.set(0, 0, 1),
} as unknown as Camera;

function start(id: string): { mission: Mission; hud: HudStateBuilder } {
  const def = findMission(id);
  if (!def) throw new Error(`${id} is missing`);
  const { mission } = createMissionWorld(def, buildLoadout(createHangar(), 1), 'normal');
  return { mission, hud: new HudStateBuilder(mission, camera, 'en') };
}

function run(mission: Mission, seconds: number): void {
  const idle = { ...createPilotCommand(), throttle: -1 };
  for (let t = 0; t < seconds; t += STEP_SECONDS) {
    mission.world.step(idle);
    mission.step(STEP_SECONDS);
  }
}

const read = (hud: HudStateBuilder): readonly HudMarker[] =>
  hud.update(1600, 900, { scrap: 0, cores: 0 }).markers;
const count = (markers: readonly HudMarker[], kind: HudMarker['kind']): number =>
  markers.filter((marker) => marker.kind === kind).length;

describe('signs on the display', () => {
  it('tell what has to be shot from where to fly', () => {
    const { mission, hud } = start('6-4');
    run(mission, 2);
    const markers = read(hud);
    // Two pieces of wreckage on each of three collectors; two guns and the turbine to fly to.
    expect(count(markers, 'target')).toBe(6);
    expect(count(markers, 'objective')).toBe(3);
    for (const { kind, label } of markers) if (kind === 'target') expect(label).toMatch(/^Shoot/);
    // The Leeches on the guns are pointed out, and still look like the enemies that they are.
    expect(count(markers, 'enemy')).toBeGreaterThan(5);
    const jobs = hud.state.objective?.jobs ?? [];
    expect(jobs.map(({ cue, count: done }) => `${cue} ${done}`)).toEqual([
      'shoot 0/3',
      'fly 0%',
      'shoot 0/2',
    ]);
  });

  it('point at the side of a mirror, and at what its light has to reach', () => {
    const { mission, hud } = start('5-3');
    run(mission, 2);
    const mirror = mission.markers.find(({ target }) => target instanceof TurningMirror)?.target;
    if (!(mirror instanceof TurningMirror)) throw new Error('No mirror is marked');
    // Seen from its edge there is nothing to hit: first the way round to its face.
    mission.player.teleport(
      mirror.position.add(new Vector3(-mirror.face.z, 0, mirror.face.x).scale(300)),
    );
    run(mission, 0.1);
    expect(count(read(hud), 'target')).toBe(0);
    mission.player.teleport(mirror.position.add(mirror.face.scale(300)));
    run(mission, 0.1);
    expect(count(read(hud), 'target')).toBe(1);
    expect(count(read(hud), 'lightGoal')).toBe(1);
  });

  it('lead to cover, unless the pilot wants to find it alone', () => {
    const { mission, hud } = start('6-4');
    for (let t = 0; t < 30 && !mission.markers.some(({ kind }) => kind === 'cover'); t++) {
      run(mission, 1);
    }
    expect(count(read(hud), 'cover')).toBe(1);
    expect(hud.state.radar.some(({ kind }) => kind === 'cover')).toBe(true);
    hud.showsCover = false;
    expect(count(read(hud), 'cover')).toBe(0);
    expect(hud.state.radar.some(({ kind }) => kind === 'cover')).toBe(false);
  });
});
