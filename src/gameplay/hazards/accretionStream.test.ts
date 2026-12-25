import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { describe, expect, it } from 'vitest';

import { createPilotCommand } from '@/contracts/command';
import { discDensity, discFlowToRef } from '@/world/gen/places/accretionStorm';
import type { AccretionDisc } from '@/world/gen/places/accretionStorm';

import { PlayerShip } from '../PlayerShip';
import { World } from '../World';
import { AccretionStream, leeOf, streamShare } from './AccretionStream';

const DISC: AccretionDisc = {
  center: new Vector3(0, 0, 6000),
  normal: Vector3.Up(),
  thickness: 420,
  speed: 200,
};

function addRock(world: World, rock: { position: Vector3; radius: number }): void {
  world.obstacles.add({
    id: 900,
    ...rock,
    rotation: Quaternion.Identity(),
    shapes: null,
    surface: 'rock',
    variant: 0,
    toughness: Infinity,
  });
}

function shipAt(world: World, place: Vector3): PlayerShip {
  const ship = world.spawnPlayer(new PlayerShip());
  ship.position.copyFrom(place);
  return ship;
}

function burn(world: World, ship: PlayerShip, seconds: number): number {
  const place = ship.position.clone();
  let taken = 0;
  world.events.on('hit', ({ targetId, severity }) => {
    if (targetId === ship.id) taken += severity * 90;
  });
  for (let i = 0; i < seconds * 60; i++) {
    world.step(createPilotCommand());
    // Held in place: this is about the place, not about the way.
    ship.position.copyFrom(place);
  }
  return taken;
}

describe('accretion stream', () => {
  it('leaves quiet water behind a large rock, and only there', () => {
    const world = new World('lee');
    const rock = { position: new Vector3(0, 0, 0), radius: 150 };
    addRock(world, rock);
    const lee = leeOf(DISC, rock);
    const flow = discFlowToRef(DISC, rock.position, new Vector3());
    expect(discDensity(DISC, lee)).toBeGreaterThan(0.5);
    expect(streamShare(world, DISC, lee)).toBeLessThan(0.1);
    expect(streamShare(world, DISC, rock.position.add(flow.scale(-260)))).toBe(1);
    expect(streamShare(world, DISC, lee.add(new Vector3(0, 400, 0)))).toBe(1);
  });

  it('grinds the shield down in the open and spares it in a lee', () => {
    const open = new World('open');
    const ship = shipAt(open, Vector3.Zero());
    open.hazards.push(new AccretionStream(DISC));
    const inOpen = burn(open, ship, 5);

    const world = new World('lee');
    const rock = { position: Vector3.Zero(), radius: 150 };
    addRock(world, rock);
    const hidden = shipAt(world, leeOf(DISC, rock));
    const stream = new AccretionStream(DISC);
    world.hazards.push(stream);
    const inLee = burn(world, hidden, 5);
    expect(stream.isInLee).toBe(true);
    expect(inOpen).toBeGreaterThan(40);
    expect(inLee).toBeLessThan(inOpen * 0.15);
  });

  it('throws its threads of white heat only with a warning, and never at a ship in a lee', () => {
    const world = new World('threads');
    const ship = shipAt(world, Vector3.Zero());
    const stream = new AccretionStream(DISC);
    stream.lanes = { every: 2, count: 1 };
    world.hazards.push(stream);
    let warnings = 0;
    world.events.on('telegraphStarted', ({ telegraph }) => {
      warnings++;
      expect(telegraph.landsAt - telegraph.startsAt).toBeGreaterThanOrEqual(0.8);
    });
    burn(world, ship, 6);
    expect(warnings).toBeGreaterThan(0);

    warnings = 0;
    const rock = { position: Vector3.Zero(), radius: 150 };
    addRock(world, rock);
    ship.position.copyFrom(leeOf(DISC, rock));
    burn(world, ship, 1);
    warnings = 0;
    burn(world, ship, 6);
    expect(warnings).toBe(0);
  });
});
