// The shots of the trailer. What a shot may contain is explained in stage.mjs.

/** Node reads this file, too, and only knows the plain facts of a shot: the page sets this. */
let Vector3 = null;
export const useVectors = (made) => {
  Vector3 = made;
};

const v = (x, y, z) => new Vector3(x, y, z);
const mix = (a, b, t) => a + (b - a) * t;
const mix3 = (a, b, t) => Vector3.Lerp(a, b, t);
const clamp = (x) => Math.min(1, Math.max(0, x));
/** Starts and ends at rest. */
const ease = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x));
/** Shoots off and comes to rest. */
const settle = (x) => 1 - (1 - clamp(x)) ** 3;

const bodyNamed = (stage, id) => stage.world.bodies.find((body) => body.id.startsWith(id));

/** A direction, turned about an axis by an angle in degrees. */
const turned = (way, axis, degrees) => {
  const angle = (degrees * Math.PI) / 180;
  const k = axis.normalizeToNew();
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  return way
    .scale(c)
    .add(Vector3.Cross(k, way).scale(s))
    .add(k.scale(Vector3.Dot(k, way) * (1 - c)));
};

const ahead = (stage) => stage.lens.getDirection(v(0, 0, 1));
const rightOf = (way) => Vector3.Cross(v(0, 1, 0), way).normalize();
const upOf = (stage, entity) => stage.near(entity, 0, 1, 0).subtract(stage.place(entity));

/**
 * A boss from close by. Places are given in radii of the boss, in its own directions: right,
 * above, ahead. The eye goes from `from` to `to` and turns from `look` to `lookTo`. `ship` flies the
 * ship of the player through the picture, for the size of it all. `who` picks one of several bosses.
 */
const boss = ({
  mission,
  skip,
  seconds = 1.4,
  from,
  to,
  look = [0, 0, 0],
  lookTo = look,
  who = null,
  ship,
  fov = 0.95,
  ...more
}) => ({
  mission,
  skip,
  seconds,
  sub: 16,
  sturdy: 0,
  isDustless: true,
  isClean: true,
  set(stage) {
    const { memory: m } = stage;
    const it = who
      ? stage.world.entities.find((e) => e.kind.startsWith('boss_') && who(e))
      : stage.boss;
    m.size = it.boundingRadius;
    m.spot = ([x, y, z]) => stage.near(it, x * m.size, y * m.size, z * m.size);
    if (ship) {
      const [a, b] = ship.map((place) => m.spot(place));
      stage.steer((t) => a.add(b.subtract(a).scale(t / seconds)));
    }
  },
  pilot: ship ? (stage) => stage.command({ throttle: 1, boost: true }) : null,
  camera(stage, t) {
    const { spot } = stage.memory;
    const share = settle(t / seconds);
    return {
      from: mix3(spot(from), spot(to), share),
      to: mix3(spot(look), spot(lookTo), share),
      fov: mix(fov, fov * 0.93, share),
      shake: 1,
    };
  },
  ...more,
});

/**
 * A part is torn off a machine, seen from close by. Places are given in metres from the middle of
 * the part, in the directions of the machine: right, above, ahead. `at` is the second at which it
 * happens, `before` breaks other parts first, `ship` lets the ship of the player fly past.
 */
const tear = ({
  mission,
  skip,
  kind = 'boss_',
  nth = 0,
  part,
  from,
  to,
  at = 0.16,
  size = 14,
  ship,
  seconds = 0.9,
  look = [0, 0, 0],
  before = [],
  fov = 0.95,
  second = null,
  ...more
}) => ({
  mission,
  skip,
  seconds,
  sub: 14,
  sturdy: 0,
  isClean: true,
  isDustless: true,
  set(stage) {
    const { memory: m, world } = stage;
    const found = world.entities.filter((e) => e.kind.startsWith(kind) && e.isAlive);
    m.who = found[nth];
    for (const other of before) stage.wreck(m.who, other);
    const turn = stage.turn(m.who);
    const middle = stage.partPlace(m.who, part).subtract(stage.place(m.who));
    m.spot = ([x, y, z], now = stage.turn(m.who)) => {
      const local = v(x, y, z);
      local.rotateByQuaternionToRef(now, local);
      const moved = middle.clone();
      // The machine may turn while the film runs: the middle of the part turns with it.
      const change = now.multiply(turn.conjugate());
      moved.rotateByQuaternionToRef(change, moved);
      return stage.place(m.who).add(moved).add(local);
    };
    if (ship) {
      const [a, b] = ship.map((place) => m.spot(place));
      stage.steer((t) => a.add(b.subtract(a).scale(t / seconds)));
    }
  },
  pilot: (stage) =>
    stage.command({ throttle: 1, boost: Boolean(ship), firePrimary: Boolean(ship) }),
  step(stage, t) {
    const { memory: m } = stage;
    if (t >= at && !m.isTorn) {
      m.isTorn = true;
      const place = m.spot([0, 0, 0]);
      stage.wreck(m.who, part, m.spot([0, 1, 0]).subtract(place));
      stage.boom(place, size, m.who.velocity);
    }
    if (second && t >= second[0] && !m.isSecond) {
      m.isSecond = true;
      stage.boom(m.spot(second[1]), second[2], m.who.velocity);
    }
  },
  cues: [[at, 'partBreak', 1]],
  camera(stage, t) {
    const { spot } = stage.memory;
    const share = settle(t / seconds);
    return { from: mix3(spot(from), spot(to), share), to: spot(look), fov, shake: 2.5 };
  },
  ...more,
});

/** Eclipse and the ship before her, as at the start of the last mission. */
const beforeHer = (stage, metres) => {
  const { memory: m, player, boss: her } = stage;
  m.her = her.position.clone();
  m.way = m.her.subtract(player.position).normalize();
  m.side = rightOf(m.way);
  return m.her.subtract(m.way.scale(metres));
};

export const SHOTS = {
  /** The sun comes up behind a planet with rings, and a ship races along the edge of the night. */
  dawn: {
    sub: 8,
    cues: [[1.5, 'flyBy', 0.35, 0.3]],
    mission: '1-2',
    seconds: 4.2,
    skip: 0.5,
    settle: 1,
    set(stage) {
      const { memory: m, player } = stage;
      const planet = bodyNamed(stage, 'planet-0');
      const star = bodyNamed(stage, 'star');
      const sun = star.position.subtract(planet.position).normalize();
      m.sun = sun;
      m.axis = Vector3.Cross(sun, v(0.2, 1, 0.1)).normalize();
      const eye = (degrees) =>
        planet.position.subtract(turned(sun, m.axis, degrees).scale(planet.radius * 1.75));
      m.way = eye(32).subtract(eye(28)).normalize();
      player.flight.stats.boostSpeed = 300;
      stage.launch(eye(29.4).add(sun.scale(90)), m.way, 300, sun.scale(-1));
    },
    pilot: (stage) => stage.command({ boost: true, throttle: 1 }),
    camera(stage, t) {
      const { memory: m, player } = stage;
      const side = Vector3.Cross(m.way, m.sun).normalize();
      const from = stage
        .place(player)
        .subtract(m.sun.scale(74))
        .add(m.way.scale(mix(26, -2, t / 4.2)))
        .add(side.scale(8));
      const to = from.add(m.sun.scale(100)).add(m.way.scale(6)).add(side.scale(-10));
      return { from, to, up: m.way, fov: 0.72, roll: -1.2 };
    },
  },

  /** The last of the ten waits in front of a black hole, like a second dark sun. */
  abyss: {
    sub: 6,
    mission: '10-5',
    seconds: 4.2,
    skip: 2.4,
    sturdy: 0,
    isClean: true,
    set(stage) {
      const { memory: m, player } = stage;
      const { boss: her } = stage;
      const way = her.position.subtract(player.position).normalize();
      m.eye = her.position.subtract(way.scale(900));
      m.way = way;
      m.her = her.position.clone();
      const side = rightOf(way);
      const path = (t) =>
        m.eye
          .add(way.scale(105 + t * 42))
          .add(side.scale(-26 + t * 8.5))
          .add(v(0, -17 + t * 2, 0));
      stage.steer(path);
    },
    pilot: (stage) => stage.command({ throttle: 1 }),
    camera(stage, t) {
      const { eye, way, her } = stage.memory;
      return { from: eye.add(way.scale(t * 22)), to: her.add(v(0, 60, 0)), fov: 0.62 };
    },
  },

  /** Along the hull of the ship, close enough to read the paint. */
  hull: {
    mission: '1-2',
    seconds: 2.4,
    skip: 0.5,
    settle: 1,
    sub: 10,
    isDustless: true,
    set(stage) {
      const sun = stage.scene.vfx.frame.sunDirection;
      stage.launch(stage.player.position.clone(), turned(sun, v(0, 1, 0), 118), 0);
      stage.player.flight.throttle = 0;
    },
    pilot: (stage) => stage.command({ throttle: -1 }),
    camera(stage, t) {
      const { player } = stage;
      const share = t / 2.4;
      const from = stage.near(
        player,
        mix(-4.6, -8.4, share),
        mix(2.4, 1.7, share),
        mix(9.5, -3.4, share),
      );
      const to = stage.near(
        player,
        mix(0.4, -0.6, share),
        mix(0.7, 0.3, share),
        mix(3.4, -4.6, share),
      );
      return { from, to, fov: 0.72 };
    },
  },

  /** The engines light up, close enough to feel the heat. */
  ignite: {
    cues: [[0.93, 'engineIgnite']],
    mission: '1-2',
    seconds: 2,
    skip: 0.5,
    settle: 2,
    set(stage) {
      const sun = stage.scene.vfx.frame.sunDirection;
      stage.launch(stage.player.position.clone(), turned(sun, v(0, 1, 0), 118), 0);
      stage.player.flight.throttle = 0;
    },
    pilot(stage) {
      const isLit = stage.isFilming && stage.time > 0.92;
      return stage.command({ throttle: isLit ? 1 : -1, boost: isLit });
    },
    camera(stage, t) {
      const { player } = stage;
      const from = stage.near(
        player,
        mix(-12, -10.5, t / 2),
        mix(1.2, 0.8, t / 2),
        mix(-10, -8.6, t / 2),
      );
      return { from, to: stage.near(player, 0.4, 0.1, -5.4), fov: 0.78, shake: 0.6 };
    },
  },

  /** The drop: out of the fire of a frigate, past the camera, with a pack behind. */
  boost: {
    cues: [
      [0.1, 'explosionHuge'],
      [1.12, 'boostPass', 1, -0.4],
      [1.75, 'flyBy', 0.6, 0.3],
    ],
    sub: 16,
    mission: '1-2',
    seconds: 2.4,
    skip: 0.5,
    settle: 2.8,
    models: ['alien_frigate', 'alien_interceptor'],
    sturdy: 0,
    set(stage) {
      const { memory: m, player, kinds } = stage;
      const planet = bodyNamed(stage, 'planet-0').position;
      const way = player.position
        .subtract(planet)
        .add(v(4000, 0, 0))
        .normalize();
      const at = player.position.clone();
      const side = rightOf(way);
      m.way = way;
      m.side = side;
      m.speed = 340;
      const along =
        (z, x = 0, y = 0) =>
        (t) =>
          at
            .add(way.scale(z + m.speed * t))
            .add(side.scale(x))
            .add(v(0, y, 0));
      stage.steer(along(0));
      m.eye = at
        .add(way.scale(m.speed * 0.98))
        .add(side.scale(7.5))
        .add(v(0, -3, 0));
      const frigate = stage.spawn(new kinds.Frigate(), at.add(way.scale(105)), side);
      stage.puppet(
        frigate,
        () => at.add(way.scale(105)),
        () => side,
      );
      stage.doom(frigate, 0.1);
      for (const [x, y, z] of [
        [-15, 7, -62],
        [19, 13, -96],
        [6, -11, -128],
      ]) {
        stage.puppet(stage.spawn(new kinds.Interceptor(), at, way), along(z, x, y));
      }
    },
    pilot: (stage) => stage.command({ throttle: 1, boost: true }),
    camera(stage, t) {
      const { memory: m, player } = stage;
      const chase = Math.max(0, t - 0.9);
      const from = m.eye.add(m.way.scale(m.speed * 0.8 * chase)).add(m.side.scale(chase * 5));
      const to = stage.near(player, 0, 0.5, 2);
      return { from, to, fov: mix(0.42, 1, ease(t / 0.95)), shake: 1.4 };
    },
  },

  /** Right behind the wing: one enemy in the sights, then straight through its fire. */
  dogfight: {
    cues: [[0.36, 'explosionBig', 0.9]],
    sub: 16,
    mission: '4-1',
    seconds: 1.4,
    skip: 0.5,
    settle: 0.8,
    sturdy: 0,
    models: ['alien_interceptor'],
    set(stage) {
      const { memory: m, player, kinds } = stage;
      const at = player.position.clone();
      const way = ahead(stage);
      const side = rightOf(way);
      const sway = (t) => side.scale(Math.sin(t * 2.4) * 16).add(v(0, Math.cos(t * 1.9) * 7, 0));
      const place = (z, x, y, lag) => (t) =>
        at
          .add(way.scale(z + 300 * t))
          .add(side.scale(x))
          .add(v(0, y, 0))
          .add(sway(t - lag));
      stage.steer(place(0, 0, 0, 0), () => way);
      m.prey = [
        [78, -2, 5, -0.25],
        [130, 24, 18, -0.4],
        [165, -34, 12, -0.5],
      ].map(([z, x, y, lag]) =>
        stage.puppet(stage.spawn(new kinds.Interceptor(), at, way), place(z, x, y, lag), () => way),
      );
    },
    pilot: (stage) => stage.command({ throttle: 1, boost: true, firePrimary: true }),
    step(stage, t) {
      const { memory: m, world } = stage;
      if (t > 0.36 && m.prey[0].isAlive) world.destroy(m.prey[0]);
      if (t > 0.8 && m.prey[1].isAlive) world.destroy(m.prey[1]);
    },
    camera(stage, t) {
      const { player } = stage;
      const from = stage.near(player, mix(-5, 3, t), mix(4.6, 3.2, t), -15.5);
      return {
        from,
        to: stage.near(player, 0, 3.4, 40),
        fov: 1,
        shake: 2,
        roll: mix(-0.22, 0.05, t),
      };
    },
  },

  /** A swarm of rockets leaves the ship, the camera rides along, and a frigate breaks up. */
  missiles: {
    cues: [
      [0.1, 'missileLaunch', 1, 0.3],
      [0.3, 'missileLaunch', 0.8, 0.2],
      [0.74, 'explosionHuge', 0.9],
    ],
    sub: 16,
    mission: '2-1',
    hangar: { secondary: 'rocketSwarm' },
    seconds: 1.5,
    skip: 0.5,
    settle: 2.6,
    sturdy: 0,
    models: ['alien_frigate'],
    set(stage) {
      const { memory: m, player, kinds } = stage;
      const way = ahead(stage);
      const at = player.position.clone();
      const side = rightOf(way);
      stage.steer(
        (t) => at.add(way.scale(190 * t)),
        () => way,
      );
      m.way = way;
      m.side = side;
      m.at = at;
      m.goal = at.add(way.scale(430)).add(v(0, 8, 0));
      m.frigate = stage.spawn(new kinds.Frigate(), m.goal, side);
      stage.puppet(
        m.frigate,
        (t) => m.goal.add(side.scale(t * 30)),
        () => side.add(way.scale(0.35)).normalize(),
      );
      stage.doom(m.frigate, 0.74);
    },
    pilot(stage) {
      const t = stage.time;
      return stage.command({ throttle: 1, fireSecondary: t > -0.12 });
    },
    camera(stage, t) {
      const { memory: m } = stage;
      const run = 190 * t + 150 * ease(t / 0.9) * t;
      const from = m.at
        .add(m.way.scale(-19 + run))
        .add(m.side.scale(-7 - t * 5))
        .add(v(0, 5.5, 0));
      return {
        from,
        to: mix3(m.at.add(m.way.scale(200 + run)), m.goal, 0.8),
        fov: 0.88,
        shake: 1.6,
      };
    },
  },

  /** Through a forest of crystals, far too fast. */
  crystals: {
    cues: [
      [0.4, 'flyBy', 0.6, -0.6],
      [0.75, 'crystalBreak', 0.7, 0.5],
      [1.05, 'flyBy', 0.7, 0.6],
    ],
    sub: 16,
    mission: '5-1',
    seconds: 1.4,
    skip: 57.6,
    speed: 1.9,
    sturdy: 0,
    camera(stage, t) {
      const { player } = stage;
      const from = stage.near(player, mix(5, -3, t), 2.8, -13);
      return {
        from,
        to: stage.near(player, 0, 1.4, 30),
        fov: 1.15,
        up: upOf(stage, player),
        shake: 1.4,
      };
    },
  },

  /** Into a ring and out under another sky. */
  portal: {
    sub: 16,
    mission: '8-1',
    seconds: 1.4,
    skip: 41.65,
    sturdy: 0,
    speed: 1.3,
    camera(stage) {
      const { player } = stage;
      return {
        from: stage.near(player, 0, 2.6, -15),
        to: stage.near(player, 0, 1.4, 30),
        up: upOf(stage, player),
        fov: 1.1,
        shake: 1,
      };
    },
  },

  /** A wall of fire that covers the sky, and the ship running from it. */
  firestorm: {
    cues: [[0.34, 'fireWall']],
    sub: 16,
    mission: '3-4',
    seconds: 1.5,
    settle: 0.6,
    sturdy: 0,
    skip: (stage) => stage.world.hazards.some((hazard) => 'leadOf' in hazard),
    set(stage) {
      const { memory: m, player } = stage;
      const wave = stage.world.hazards.find((hazard) => 'leadOf' in hazard);
      for (const prop of stage.all('prop_relay')) stage.world.vanish(prop);
      wave.speed = 330;
      const at = player.position.clone();
      const way = wave.direction.clone();
      wave.front.copyFrom(at.subtract(way.scale(330 * 0.6 + 190)));
      m.way = way;
      m.side = rightOf(way);
      stage.steer((t) =>
        at
          .add(way.scale(300 * t))
          .add(m.side.scale(Math.sin(t * 3) * 8))
          .add(v(0, Math.sin(t * 2.2) * 4, 0)),
      );
    },
    pilot: (stage) => stage.command({ throttle: 1, boost: true }),
    camera(stage, t) {
      const { memory: m, player } = stage;
      const from = stage
        .place(player)
        .add(m.way.scale(mix(15, 19, t)))
        .add(m.side.scale(mix(-8, 5, t)))
        .add(v(0, mix(-5, -1, t), 0));
      return { from, to: stage.near(player, 0, 2, -4), fov: 0.95, shake: 3 };
    },
  },

  /** The ship lets go of an electric storm in the middle of a swarm. */
  lightning: {
    mission: '7-3',
    seconds: 1.4,
    skip: 0.5,
    settle: 0.4,
    sturdy: 0,
    set(stage) {
      const { memory: m, player } = stage;
      const way = ahead(stage);
      const at = player.position.clone();
      stage.launch(at, way, 150);
      const side = rightOf(way);
      m.swarm = stage.drones(11, at);
      m.swarm.forEach((drone, i) => {
        const angle = i * 2.4;
        const reach = 28 + i * 7;
        const place = at
          .add(way.scale(40 + ((i * 37) % 90)))
          .add(side.scale(Math.cos(angle) * reach))
          .add(v(0, Math.sin(angle) * reach * 0.7, 0));
        drone.teleport(place, stage.turn(player));
        drone.velocity.copyFrom(way.scale(150));
      });
    },
    pilot: (stage) =>
      stage.command({ throttle: 1, ability1: stage.time > 0.1 && stage.time < 0.2 }),
    step(stage, t) {
      stage.memory.swarm.forEach((drone, i) => {
        if (t > 0.4 + i * 0.045 && drone.isAlive) stage.world.destroy(drone);
      });
    },
    camera(stage, t) {
      const { player } = stage;
      return {
        from: stage.near(player, mix(15, 10, t), mix(-5, 2, t), mix(-24, -20, t)),
        to: stage.near(player, 0, 2, 14),
        fov: 0.95,
        shake: 1.5,
      };
    },
  },

  broodmother: boss({
    cues: [[0.12, 'roar', 0.7, -0.2]],
    mission: '1-5',
    skip: 7,
    exposure: 1.35,
    from: [1.0, 0.28, 1.5],
    to: [0.5, 0.08, 1.16],
    look: [0, 0, 0.2],
    lookTo: [0, 0, 0.55],
    ship: [
      [1.15, 0.25, 0.75],
      [-0.3, 0.02, 1.2],
    ],
  }),
  leviathan: {
    cues: [
      [0.12, 'roar'],
      [0.86, 'impactMetal', 1],
    ],
    sub: 16,
    isUnmarked: true,
    mission: '2-5',
    seconds: 1.5,
    skip: 11.55,
    sturdy: 0,
    isClean: true,
    set(stage) {
      const { memory: m, boss: head } = stage;
      const way = head.velocity.normalizeToNew();
      m.eye = head.position
        .add(way.scale(150))
        .add(rightOf(way).scale(-30))
        .add(v(0, -24, 0));
      m.way = way;
    },
    camera(stage, t) {
      const { memory: m, boss: head } = stage;
      const to = mix3(stage.place(head), m.eye.add(m.way.scale(-120)), 0.25);
      return { from: m.eye.add(m.way.scale(t * 20)), to, fov: 1.05, shake: 1.5 };
    },
  },
  titan: boss({
    isUnmarked: true,
    mission: '3-5',
    skip: 6,
    exposure: 1.9,
    from: [-0.35, -0.3, 1.3],
    to: [0.05, 0.4, 0.56],
    look: [0, 0.12, 0],
    lookTo: [0, 0.54, 0.05],
    ship: [
      [-0.7, 0.25, 0.5],
      [0.75, 0.62, 0.3],
    ],
  }),
  mycelion: boss({
    mission: '4-5',
    skip: 8,
    exposure: 1.25,
    // The maw looks towards -Z.
    from: [0.55, 0.12, -2.35],
    to: [0.12, -0.04, -1.95],
  }),
  prism: boss({
    mission: '5-5',
    skip: 5,
    exposure: 1.4,
    isClean: false,
    from: [0.95, 0.2, 1.05],
    to: [0.78, 0.06, 0.82],
  }),
  revenant: boss({
    isUnmarked: true,
    mission: '6-5',
    skip: 15,
    exposure: 1.7,
    // The bot would end it with a pulse that swallows the picture.
    pilot: (stage) => stage.command({ throttle: 1 }),
    from: [0.7, 0.42, 1.35],
    to: [-0.3, 0.24, 1.1],
    fov: 0.8,
  }),
  twins: boss({
    cues: [[0.68, 'lightning', 0.8, 0.4]],
    mission: '7-5',
    skip: 10,
    exposure: 1.3,
    // The other one hides in a bubble.
    who: (twin) => !twin.isShielded,
    from: [-0.75, 0.22, 1.3],
    to: [-0.38, 0.06, 1.12],
    look: [0, 0.05, 0.35],
    lookTo: [0, 0, 0.6],
  }),
  weaver: boss({
    isUnmarked: true,
    mission: '8-5',
    skip: 20,
    from: [0.95, -0.7, 0.8],
    to: [0.6, -0.55, 0.85],
  }),
  bastion: boss({
    mission: '9-5',
    skip: 3,
    from: [0.1, 0.5, -1.6],
    to: [0.03, 0.2, -1.2],
    look: [0, 0.08, 0],
  }),

  /** A hit, and time almost stops: the wing tears off. */
  torn: {
    cues: [
      [0.17, 'explosionBig'],
      [0.18, 'wingTear'],
      [1.5, 'alarm', 0.4],
    ],
    sub: 16,
    mission: '10-5',
    seconds: 3.4,
    skip: 0.6,
    settle: 0.4,
    isClean: true,
    speed: (t) => mix(1, 0.13, ease((t - 0.1) / 0.25)),
    set(stage) {
      const { memory: m, player } = stage;
      m.way = turned(ahead(stage), v(0, 1, 0), 150);
      stage.launch(player.position.clone(), m.way, 150);
    },
    pilot: (stage) => stage.command({ throttle: 0.4, roll: stage.time > 0.2 ? -0.8 : 0 }),
    step(stage, t) {
      const { memory: m } = stage;
      if (t < 0.16 || m.isHit) return;
      m.isHit = true;
      const blow = rightOf(m.way).scale(-1);
      stage.breakPart('wingR', blow);
      stage.breakPart('engineR', blow, 2);
    },
    camera(stage, t) {
      const { player } = stage;
      const share = t / 3.4;
      const from = stage.near(player, mix(13, 8.6, share), mix(2, 3.4, share), mix(9, 12.5, share));
      return { from, to: stage.near(player, 2.4, 0, -1), fov: 0.8, shake: 1.2 };
    },
  },

  /** What the pilot sees of it: the real ship beside the hologram, hit by hit. */
  damage: {
    cues: [
      [0.05, 'scan', 0.7, 0.4],
      [0.48, 'explosionSmall', 0.8, -0.4],
      [0.5, 'scan', 1, 0.4],
      [1.44, 'explosionSmall', 0.8, -0.4],
      [1.46, 'scan', 1, 0.4],
      [2.4, 'explosionSmall', 0.9, -0.4],
      [2.42, 'scan', 1, 0.4],
    ],
    sub: 10,
    mission: '1-2',
    seconds: 5.2,
    skip: 0.5,
    settle: 0.7,
    speed: 0.34,
    exposure: 1.45,
    isClean: true,
    isDustless: true,
    set(stage) {
      const { memory: m, player } = stage;
      const sun = stage.scene.vfx.frame.sunDirection;
      const way = turned(v(sun.x, 0, sun.z), v(0, 1, 0), 150);
      stage.launch(player.position.clone(), way, 90);
      m.blow = rightOf(way).scale(-1);
      m.hits = [
        [0.48, 'engineR', 2],
        [1.44, 'canopy', 2],
        [2.4, 'hull', 1],
        [2.4, 'wingL', 1],
      ];
      stage.breakPart('wingR', m.blow);
      stage.showHologram({ x: 0.5, y: 0.05, width: 0.34, height: 0.78 });
    },
    pilot: (stage) => stage.command({ throttle: 0 }),
    step(stage, t) {
      const { memory: m } = stage;
      for (const hit of m.hits) {
        if (hit.isDone || t < hit[0]) continue;
        hit.isDone = true;
        stage.breakPart(hit[1], m.blow, hit[2]);
      }
      stage.player.parts.step = () => false;
    },
    camera(stage, t) {
      // The same view as in the hologram: from behind and above. The ship keeps to the left.
      const { player } = stage;
      const away = mix(38, 35.5, t / 5.2);
      const aside = 0.248 * away;
      const from = stage.near(player, aside, away * 0.758, -away * 0.652);
      return { from, to: stage.near(player, aside, 0, 0), fov: 0.5, shake: 0.5 };
    },
  },

  /** What is left of the ship, and what it has to face. */
  drift: {
    sub: 6,
    mission: '10-5',
    seconds: 4.4,
    skip: 2.4,
    settle: 1.6,
    speed: 0.5,
    sturdy: 0,
    exposure: 1.15,
    isClean: true,
    set(stage) {
      const { memory: m, player, boss: her } = stage;
      const way = her.position.subtract(player.position).normalize();
      m.way = way;
      m.side = rightOf(way);
      m.her = her.position.clone();
      const start = her.position.subtract(way.scale(1250));
      const nose = way
        .subtract(m.side.scale(0.95))
        .add(v(0, 0.06, 0))
        .normalize();
      stage.steer(
        (t) => start.add(way.scale(9 * t)).subtract(m.side.scale(17 * t)),
        (t) => turned(nose, v(0, 1, 0), t * 2.4),
      );
      stage.breakPart('wingR', m.side);
      stage.breakPart('engineR', m.side, 2);
      player.parts.step = () => false;
    },
    pilot: (stage) => stage.command({ throttle: -1 }),
    camera(stage, t) {
      const { memory: m, player } = stage;
      const from = stage
        .place(player)
        .subtract(m.way.scale(mix(22, 25, t / 4.4)))
        .add(m.side.scale(mix(7.5, 9.5, t / 4.4)))
        .add(v(0, -1.2, 0));
      return { from, to: m.her.add(v(0, 20, 0)), fov: 0.62, shake: 0.4 };
    },
  },

  /** Down the trench of the fortress, flat out. */
  trench: {
    cues: [
      [0.15, 'boostPass', 0.7, -0.5],
      [0.55, 'flyBy', 0.8, 0.6],
      [0.95, 'flyBy', 0.9, -0.6],
      [1.3, 'flyBy', 1, 0.5],
    ],
    isBeamless: true,
    sub: 16,
    mission: '9-5',
    seconds: 2,
    skip: 8.6,
    speed: 2.6,
    sturdy: 0,
    isClean: true,
    camera(stage, t) {
      const { player } = stage;
      return {
        from: stage.near(player, mix(-3, 3, t / 1.5), mix(1, 2.4, t / 1.5), -13),
        to: stage.near(player, 0, 1.4, 30),
        up: upOf(stage, player),
        fov: 1.25,
        shake: 2,
      };
    },
  },

  /** The engine that still works coughs, coughs again, and lights. */
  relight: {
    cues: [
      [0.2, 'engineCough', 0.5],
      [0.46, 'engineCough', 0.7],
      [0.72, 'engineIgnite', 1],
    ],
    mission: '10-5',
    seconds: 2.4,
    skip: 2.4,
    settle: 1.4,
    sturdy: 0,
    isClean: true,
    isDustless: true,
    exposure: 1.6,
    set(stage) {
      const { memory: m, player } = stage;
      const start = beforeHer(stage, 1250);
      stage.launch(start, m.way.subtract(m.side.scale(0.5)), 0);
      stage.breakPart('wingR', m.side.scale(-1));
      player.parts.step = () => false;
    },
    pilot(stage) {
      const t = stage.isFilming ? stage.time : -1;
      const isCoughing = (t > 0.2 && t < 0.28) || (t > 0.46 && t < 0.55);
      const isLit = t > 0.72;
      return stage.command({
        throttle: isLit ? 1 : isCoughing ? 5 : -5,
        boost: isLit,
      });
    },
    camera(stage, t) {
      const { player } = stage;
      const share = t / 2.4;
      const from = stage.near(
        player,
        mix(-9.5, -8.2, share),
        mix(1.4, 1, share),
        mix(-12.5, -10.5, share),
      );
      return { from, to: stage.near(player, -0.6, 0.2, -4), fov: 0.72, shake: 0.7 };
    },
  },

  /** One small light on its way to something enormous. */
  approach: {
    sub: 6,
    mission: '10-5',
    seconds: 3.4,
    skip: 2.4,
    settle: 1,
    sturdy: 0,
    isClean: true,
    isDustless: true,
    set(stage) {
      const { memory: m, player } = stage;
      const start = beforeHer(stage, 1500);
      m.start = start;
      stage.steer((t) =>
        start
          .add(m.way.scale(95 * t))
          .add(m.side.scale(-10 + 5 * t))
          .add(v(0, -20 + 5 * t, 0)),
      );
      stage.breakPart('wingR', m.side.scale(-1));
      player.parts.step = () => false;
    },
    pilot: (stage) => stage.command({ throttle: 1, boost: true }),
    camera(stage, t) {
      const { memory: m } = stage;
      const from = m.start.subtract(m.way.scale(210 - 12 * t)).add(v(0, -8, 0));
      return { from, to: m.her.add(v(0, 60, 0)), fov: 0.34 };
    },
  },

  /** She looks back. */
  eye: {
    mission: '10-5',
    seconds: 1.8,
    // Her corona lights up again all around the dark disc.
    skip: 21.05,
    sturdy: 0,
    sub: 8,
    isClean: true,
    isDustless: true,
    set(stage) {
      stage.steer(() => stage.boss.position.add(v(0, 4000, 0)));
    },
    camera(stage, t) {
      const { boss: her } = stage;
      const k = her.boundingRadius;
      const share = ease(t / 1.8);
      const from = stage.near(
        her,
        mix(0.16, 0.06, share) * k,
        mix(-0.16, -0.08, share) * k,
        mix(1.02, 0.8, share) * k,
      );
      return { from, to: stage.near(her, 0, 0, 0), fov: 0.95, shake: 0.6 };
    },
  },

  /** Her gun charges, and there is nowhere to go. */
  charge: {
    cues: [[0.02, 'gunCharge', 1]],
    mission: '10-5',
    seconds: 1.8,
    // The iris opens and the lines of her gun fan out.
    skip: 30.75,
    sturdy: 0,
    sub: 8,
    isDustless: true,
    camera(stage, t) {
      const { boss: her } = stage;
      const k = her.boundingRadius;
      const from = stage.near(
        her,
        mix(0.42, 0.3, t / 1.8) * k,
        mix(-0.2, -0.12, t / 1.8) * k,
        mix(0.95, 0.72, t / 1.8) * k,
      );
      return { from, to: stage.near(her, 0.04 * k, 0, 0), fov: 0.95, shake: 1 + t };
    },
  },

  canopy: {
    mission: '10-5',
    seconds: 0.9,
    skip: 5.4,
    sturdy: 0,
    sub: 10,
    exposure: 1.7,
    isDustless: true,
    camera(stage, t) {
      const { player } = stage;
      const from = stage.near(player, mix(2.8, 2.2, t), mix(2, 1.7, t), mix(6.8, 5.9, t));
      return { from, to: stage.near(player, -0.2, 0.75, 1.8), fov: 0.68, shake: 1.2 };
    },
  },
  petal: {
    mission: '10-5',
    seconds: 0.9,
    skip: 27.5,
    sturdy: 0,
    isClean: true,
    isDustless: true,
    set(stage) {
      const { memory: m, boss: her } = stage;
      m.at = (x, y, z) =>
        stage
          .partPlace(her, 'generator_1')
          .add(stage.near(her, x, y, z).subtract(stage.place(her)));
    },
    camera(stage, t) {
      const { at } = stage.memory;
      return {
        from: at(mix(70, 40, t), mix(30, 20, t), mix(150, 105, t)),
        to: at(0, 0, 0),
        fov: 0.85,
        shake: 1.2,
      };
    },
  },
  exhaust: {
    mission: '1-2',
    seconds: 0.5,
    skip: 0.5,
    settle: 0.5,
    sub: 12,
    set(stage) {
      stage.launch(stage.player.position.clone(), ahead(stage), 300);
    },
    pilot: (stage) => stage.command({ throttle: 1, boost: true }),
    camera(stage, t) {
      const { player } = stage;
      return {
        from: stage.near(player, -5.4, 1.2, -9.6 - t * 2),
        to: stage.near(player, -2.1, 0.1, -5),
        fov: 0.8,
        shake: 2,
      };
    },
  },
  teeth: {
    mission: '10-5',
    seconds: 0.5,
    skip: 2.6,
    sturdy: 0,
    isClean: true,
    isDustless: true,
    camera(stage, t) {
      const { boss: her } = stage;
      const k = her.boundingRadius;
      const from = stage.near(her, mix(0.36, 0.3, t * 2) * k, 0.24 * k, 0.42 * k);
      return { from, to: stage.near(her, 0.2 * k, 0.12 * k, 0.1 * k), fov: 0.9, shake: 2 };
    },
  },
  muzzle: {
    mission: '1-2',
    seconds: 0.5,
    skip: 0.5,
    sturdy: 0,
    sub: 12,
    isClean: true,
    isDustless: true,
    pilot: (stage) => stage.command({ throttle: 1, firePrimary: true }),
    camera(stage) {
      const { player } = stage;
      return {
        from: stage.near(player, -7.4, 0.5, 7.6),
        to: stage.near(player, -3.6, -0.3, 1.6),
        fov: 0.7,
        shake: 2,
      };
    },
  },
  pupil: {
    mission: '10-5',
    seconds: 0.5,
    skip: 2.6,
    sturdy: 0,
    isClean: true,
    isDustless: true,
    camera(stage, t) {
      const { boss: her } = stage;
      const k = her.boundingRadius;
      return {
        from: stage.near(her, 0, 0, mix(0.42, 0.26, t * 2) * k),
        to: stage.near(her, 0, 0, 0),
        fov: 0.8,
        shake: 2,
      };
    },
  },
  /** Not a sound. The ship, and the dark. */
  hush: {
    sub: 4,
    mission: '10-5',
    seconds: 2.4,
    skip: 2.4,
    settle: 1,
    sturdy: 0,
    speed: 0.25,
    isClean: true,
    isDustless: true,
    set(stage) {
      const { memory: m } = stage;
      const start = beforeHer(stage, 620);
      m.start = start;
      stage.steer(
        (t) => start.add(m.way.scale(4 * t)).add(v(0, -14, 0)),
        () => m.way,
      );
    },
    pilot: (stage) => stage.command({ throttle: -1 }),
    camera(stage, t) {
      const { memory: m } = stage;
      const from = m.start.subtract(m.way.scale(74 - 3 * t)).add(v(0, -9, 0));
      return { from, to: m.her, fov: 0.7, shake: 0 };
    },
  },

  // The second drop: one blow for each beat ------------------------------------------------

  cannon: tear({
    mission: '9-5',
    skip: 3,
    part: 'cannon',
    size: 46,
    at: 0.12,
    from: [120, 46, -150],
    to: [92, 30, -118],
    second: [0.4, [0, -14, 0], 34],
    ship: [
      [40, 26, -140],
      [-90, 34, 60],
    ],
  }),
  ram: {
    cues: [[0.3, 'explosionBig', 1]],
    mission: '1-4',
    seconds: 0.9,
    skip: 0.5,
    settle: 0.4,
    sub: 14,
    sturdy: 0,
    models: ['alien_interceptor'],
    set(stage) {
      const { memory: m, player, kinds } = stage;
      const at = player.position.clone();
      const way = ahead(stage);
      const side = rightOf(way);
      m.eye = at.add(v(0, 3, 0));
      m.way = way;
      m.foe = stage.spawn(new kinds.Interceptor(), at.add(way.scale(150)), way.scale(-1));
      stage.puppet(m.foe, (t) =>
        at
          .add(way.scale(mix(150, 30, t / 0.3)))
          .add(side.scale(mix(20, -3, t / 0.3)))
          .add(v(0, 4, 0)),
      );
      stage.steer((t) =>
        at
          .add(way.scale(320 - 330 * t))
          .add(side.scale(34 - 24 * t))
          .add(v(0, 12, 0)),
      );
    },
    pilot: (stage) => stage.command({ throttle: 1, boost: true, firePrimary: true }),
    step(stage, t) {
      const { foe } = stage.memory;
      if (t > 0.27 && foe.isAlive) {
        stage.world.destroy(foe);
        stage.boom(foe.position, 12, foe.velocity.scale(0.4));
      }
    },
    camera(stage, t) {
      const { eye, way } = stage.memory;
      return { from: eye, to: eye.add(way.scale(60)).add(v(0, 4 * t, 0)), fov: 0.95, shake: 4 };
    },
  },
  hammer: tear({
    mission: '3-5',
    skip: 6,
    part: 'hammer',
    size: 34,
    exposure: 1.7,
    speed: 0.8,
    from: [-60, 40, 190],
    to: [-40, 26, 150],
    ship: [
      [90, -30, 120],
      [-120, 40, 60],
    ],
  }),
  bomber: {
    cues: [[0.25, 'explosionHuge', 0.8]],
    mission: '3-2',
    seconds: 0.9,
    skip: 0.6,
    settle: 0.4,
    sub: 14,
    sturdy: 0,
    models: ['alien_bomber'],
    set(stage) {
      const { memory: m, player, kinds } = stage;
      const at = player.position.clone();
      const way = ahead(stage);
      const side = rightOf(way);
      const place = at.add(way.scale(92)).add(v(0, 14, 0));
      m.at = at;
      m.place = place;
      m.foe = stage.spawn(new kinds.Bomber(), place, side);
      stage.puppet(
        m.foe,
        (t) => place.add(side.scale(26 * t)),
        () => side,
      );
      stage.steer((t) => at.add(way.scale(-20 + 330 * t)).add(v(0, -4 + 12 * t, 0)));
      m.way = way;
    },
    pilot: (stage) => stage.command({ throttle: 1, boost: true, firePrimary: true }),
    step(stage, t) {
      const { memory: m } = stage;
      if (t < 0.22 || m.isDone) return;
      m.isDone = true;
      const where = stage.place(m.foe);
      stage.world.vanish(m.foe);
      stage.boom(where, 34);
    },
    camera(stage, t) {
      const { memory: m } = stage;
      return {
        from: m.at.add(m.way.scale(-14 + 40 * t)).add(v(0, 5, 0)),
        to: m.place,
        fov: 0.9,
        shake: 3,
      };
    },
  },
  shatter: tear({
    mission: '5-5',
    skip: 6,
    part: 'prism_1',
    size: 13,
    at: 0.1,
    from: [62, 14, 58],
    to: [48, 8, 44],
    second: [0.34, [-30, 20, 0], 16],
    ship: [
      [30, 20, 70],
      [10, -20, -90],
    ],
    cues: [[0.1, 'crystalBreak', 1]],
  }),
  swarm: {
    mission: '6-1',
    hangar: { primary: 'gatlingRail' },
    seconds: 0.9,
    skip: 0.6,
    settle: 0.4,
    sub: 12,
    sturdy: 0,
    models: ['alien_drone'],
    set(stage) {
      const { memory: m, player } = stage;
      const way = ahead(stage);
      const at = player.position.clone();
      const side = rightOf(way);
      stage.steer(
        (t) => at.add(way.scale(300 * t)),
        () => way,
      );
      m.swarm = stage.drones(12, at);
      m.swarm.forEach((drone, i) => {
        const x = Math.sin(i * 2.2) * (10 + i * 2.6);
        const y = Math.cos(i * 1.7) * 11 + 4;
        stage.puppet(
          drone,
          (t) =>
            at
              .add(way.scale(74 + i * 9 + 290 * t))
              .add(side.scale(x))
              .add(v(0, y, 0)),
          () => way,
        );
      });
    },
    pilot: (stage) => stage.command({ throttle: 1, boost: true, firePrimary: true }),
    step(stage, t) {
      stage.memory.swarm.forEach((drone, i) => {
        if (t > 0.05 + i * 0.05 && drone.isAlive) stage.world.destroy(drone);
      });
    },
    camera(stage, t) {
      const { player } = stage;
      return {
        from: stage.near(player, mix(5, 2, t), 4.2, -15),
        to: stage.near(player, 0, 3.4, 40),
        fov: 1,
        shake: 2.5,
        roll: mix(0.2, -0.05, t),
      };
    },
  },
  leg: tear({
    mission: '8-5',
    skip: 20,
    part: 'leg_2',
    size: 18,
    at: 0.12,
    from: [70, -30, 90],
    to: [50, -22, 70],
    ship: [
      [40, -10, 80],
      [-60, 40, -70],
    ],
  }),
  /** Along the flank of a frigate while it blows up right behind the camera. */
  broadside: {
    cues: [
      [0.05, 'explosionBig', 0.8, -0.4],
      [0.3, 'explosionBig', 0.9, 0.2],
      [0.55, 'explosionHuge', 1],
    ],
    mission: '1-4',
    seconds: 0.95,
    skip: 0.5,
    settle: 0.5,
    sub: 14,
    sturdy: 0,
    models: ['alien_frigate'],
    set(stage) {
      const { memory: m, player, kinds } = stage;
      const way = ahead(stage);
      const side = rightOf(way);
      m.at = player.position.add(way.scale(160));
      m.way = way;
      m.side = side;
      m.foe = stage.spawn(new kinds.Frigate(), m.at, way);
      stage.puppet(
        m.foe,
        () => m.at,
        () => way,
      );
      stage.steer(
        (t) =>
          m.at
            .add(way.scale(-84 + 230 * t))
            .add(side.scale(27))
            .add(v(0, 6, 0)),
        () => way,
      );
      m.pops = [
        [0.04, -44, 18],
        [0.18, -22, 20],
        [0.32, 2, 22],
        [0.46, 24, 24],
        [0.58, 0, 52],
      ];
    },
    pilot: (stage) => stage.command({ throttle: 1, boost: true, firePrimary: true }),
    step(stage, t) {
      const { memory: m } = stage;
      for (const pop of m.pops) {
        if (pop.isDone || t < pop[0]) continue;
        pop.isDone = true;
        stage.boom(
          m.at
            .add(m.way.scale(pop[1]))
            .add(m.side.scale(9))
            .add(v(0, 5, 0)),
          pop[2],
        );
      }
    },
    camera(stage, t) {
      const { memory: m } = stage;
      const from = m.at
        .add(m.way.scale(84 + 30 * t))
        .add(m.side.scale(mix(40, 34, t)))
        .add(v(0, 9, 0));
      return { from, to: m.at.add(m.way.scale(mix(-6, 18, t))), fov: 0.9, shake: 3.5 };
    },
  },
  dodge: {
    cues: [[0.04, 'flyBy', 1, 0.4]],
    mission: '5-5',
    seconds: 0.55,
    skip: 5,
    sub: 14,
    sturdy: 0,
    pilot: (stage) => stage.command({ throttle: 1, dodge: stage.time < 0.03, strafe: 1 }),
    camera(stage) {
      const { player } = stage;
      const { aim } = player.flight;
      return {
        from: stage.near(player, 0, 5, -19, aim),
        to: stage.near(player, 0, 3, 40, aim),
        fov: 1.05,
        shake: 2,
      };
    },
  },
  bay: tear({
    mission: '1-5',
    skip: 7,
    part: 'bay_2',
    size: 26,
    at: 0.05,
    seconds: 0.55,
    exposure: 1.3,
    from: [150, 20, 70],
    to: [120, 14, 50],
  }),
  joint: tear({
    mission: '2-5',
    skip: 11,
    kind: 'boss_leviathan_body',
    nth: 1,
    part: 'joint',
    size: 22,
    at: 0.05,
    seconds: 0.55,
    from: [70, 30, 60],
    to: [56, 22, 46],
  }),
  claw: tear({
    isUnmarked: true,
    exposure: 1.6,
    mission: '6-5',
    skip: 15,
    part: 'claw',
    size: 8,
    at: 0.05,
    seconds: 0.55,
    from: [18, 8, 26],
    to: [14, 6, 21],
  }),
  cruiser: {
    cues: [[0.3, 'beam', 1, -0.3]],
    mission: '9-4',
    seconds: 1.4,
    skip: 6.2,
    sub: 10,
    sturdy: 0,
    camera(stage, t) {
      const { player, world } = stage;
      const ship = world.entities.find(({ kind }) => kind === 'alien_cruiser');
      const way = stage.place(ship).subtract(stage.place(player)).normalize();
      const from = stage
        .place(player)
        .subtract(way.scale(mix(26, 20, t)))
        .add(rightOf(way).scale(7))
        .add(v(0, 4, 0));
      return { from, to: stage.place(ship), fov: 0.9, shake: 2 };
    },
  },
  battery: tear({
    mission: '9-4',
    skip: 6,
    kind: 'alien_cruiser',
    part: 'battery_5',
    size: 20,
    from: [70, 26, -50],
    to: [52, 18, -36],
    second: [0.42, [0, 4, 34], 18],
    ship: [
      [34, 8, -80],
      [40, 14, 110],
    ],
  }),
  dome: tear({
    mission: '9-4',
    skip: 6,
    kind: 'alien_cruiser',
    part: 'projector_2',
    size: 24,
    before: ['projector_1', 'projector_3', 'projector_4'],
    from: [80, 34, 110],
    to: [62, 26, 86],
    ship: [
      [50, 0, 120],
      [20, 44, -120],
    ],
    cues: [
      [0.16, 'partBreak', 0.8],
      [0.2, 'shieldDown', 1],
    ],
  }),
  reactor: tear({
    isBeamless: true,
    mission: '9-5',
    skip: 8.6,
    part: 'reactor_1',
    size: 44,
    at: 0.1,
    from: [6, 16, -190],
    to: [2, 14, -215],
    look: [0, 4, -40],
    ship: [
      [0, 4, -50],
      [-6, 10, -260],
    ],
  }),
  coil: tear({
    mission: '7-5',
    skip: 10,
    kind: 'boss_tempest_gale',
    part: 'coil',
    size: 20,
    from: [70, 24, 60],
    to: [54, 18, 46],
    cues: [
      [0.1, 'lightning', 0.8],
      [0.16, 'partBreak', 1],
    ],
  }),
  lancer: {
    cues: [[0.12, 'explosionBig', 1]],
    mission: '10-3',
    seconds: 0.55,
    skip: 0.6,
    settle: 0.4,
    sub: 14,
    sturdy: 0,
    models: ['alien_interceptor'],
    set(stage) {
      const { memory: m, player, kinds } = stage;
      const at = player.position.clone();
      const way = ahead(stage);
      stage.steer(
        (t) => at.add(way.scale(320 * t)),
        () => way,
      );
      m.foe = stage.spawn(new kinds.Interceptor(), at, way);
      stage.puppet(
        m.foe,
        (t) => at.add(way.scale(62 + 280 * t)).add(v(0, 9, 0)),
        () => way,
      );
    },
    pilot: (stage) => stage.command({ throttle: 1, boost: true, firePrimary: true }),
    step(stage, t) {
      const { foe } = stage.memory;
      if (t > 0.1 && foe.isAlive) {
        stage.world.destroy(foe);
        stage.boom(foe.position, 13, foe.velocity);
      }
    },
    camera(stage) {
      const { player } = stage;
      return {
        from: stage.near(player, -6, 2, -14),
        to: stage.near(player, 1, 5, 40),
        fov: 1,
        shake: 3,
        roll: -0.25,
      };
    },
  },
  sac: {
    cues: [[0.05, 'explosionBig', 0.9]],
    mission: '4-5',
    seconds: 0.55,
    skip: 8,
    sub: 12,
    sturdy: 0,
    exposure: 1.25,
    isClean: true,
    isDustless: true,
    step(stage, t) {
      const { memory: m, boss: her } = stage;
      if (t < 0.04 || m.isDone) return;
      m.isDone = true;
      stage.boom(stage.near(her, 0, -0.1 * her.boundingRadius, her.boundingRadius * -0.95), 46);
    },
    camera(stage, t) {
      const { boss: her } = stage;
      const k = her.boundingRadius;
      return {
        from: stage.near(her, 0.5 * k, 0.2 * k, mix(-2.2, -2.05, t * 2) * k),
        to: stage.near(her, 0, -0.05 * k, -0.8 * k),
        fov: 0.9,
        shake: 3,
      };
    },
  },
  escort: {
    cues: [[0.1, 'explosionBig', 1]],
    mission: '3-1',
    seconds: 0.55,
    skip: 2.5,
    settle: 0.3,
    sub: 14,
    sturdy: 0,
    models: ['alien_interceptor'],
    set(stage) {
      const { memory: m, kinds, world } = stage;
      m.hauler = world.entities.find(({ kind }) => kind.startsWith('ship_'));
      const place = stage.near(m.hauler, 40, 30, 60);
      const way = stage.near(m.hauler, 0, 0, 1).subtract(stage.place(m.hauler));
      m.foe = stage.spawn(new kinds.Interceptor(), place, way.scale(-1));
      stage.puppet(m.foe, (t) => place.subtract(way.scale(150 * t)));
      stage.steer((t) => place.add(way.scale(-150 + 300 * t)).add(v(0, -10 + 10 * t, 0)));
    },
    pilot: (stage) => stage.command({ throttle: 1, boost: true, firePrimary: true }),
    step(stage, t) {
      const { foe } = stage.memory;
      if (t > 0.08 && foe.isAlive) {
        stage.world.destroy(foe);
        stage.boom(foe.position, 15, foe.velocity);
      }
    },
    camera(stage) {
      const { hauler } = stage.memory;
      return {
        from: stage.near(hauler, 85, 44, 95),
        to: stage.near(hauler, 20, 16, 20),
        fov: 0.95,
        shake: 3,
      };
    },
  },
  mirror: {
    cues: [[0.06, 'crystalBreak', 1]],
    mission: '5-5',
    seconds: 0.55,
    skip: 6,
    sub: 12,
    sturdy: 0,
    isClean: true,
    isDustless: true,
    step(stage, t) {
      const { memory: m } = stage;
      m.foe ??= stage.all('prism_warden_mirror')[1];
      m.at ??= stage.place(m.foe);
      if (t < 0.05 || m.isDone) return;
      m.isDone = true;
      stage.world.destroy(m.foe);
      stage.boom(m.at, 16);
    },
    camera(stage) {
      const { memory: m } = stage;
      const at = m.at ?? stage.place(stage.all('prism_warden_mirror')[1]);
      const way = stage.place(stage.boss).subtract(at).normalize();
      return {
        from: at.subtract(way.scale(74)).add(v(0, 16, 0)),
        to: at.add(v(0, 4, 0)),
        fov: 0.85,
        shake: 3,
      };
    },
  },
  generatorA: tear({
    mission: '10-5',
    skip: 35.2,
    part: 'generator_1',
    size: 60,
    at: 0.12,
    second: [0.42, [0, -30, -20], 30],
    from: [90, 40, 190],
    to: [70, 30, 150],
    ship: [
      [60, -10, 190],
      [-60, 60, 60],
    ],
  }),
  generatorB: tear({
    mission: '10-5',
    skip: 35.2,
    part: 'generator_3',
    size: 60,
    at: 0.12,
    from: [-110, 60, 150],
    to: [-84, 46, 118],
    ship: [
      [-60, 50, 160],
      [90, -30, 40],
    ],
  }),
  generatorC: tear({
    mission: '10-5',
    skip: 35.2,
    part: 'generator_5',
    size: 60,
    at: 0.05,
    seconds: 0.55,
    from: [60, -70, 150],
    to: [44, -52, 120],
  }),
  generatorD: tear({
    mission: '10-5',
    skip: 35.2,
    part: 'generator_2',
    size: 64,
    at: 0.05,
    seconds: 0.55,
    from: [120, 30, 100],
    to: [96, 22, 80],
  }),
  /** Straight at the heart. */
  heart: {
    cues: [[0.3, 'explosionHuge', 0.9]],
    mission: '10-5',
    seconds: 0.9,
    skip: 27,
    sub: 12,
    sturdy: 0,
    isClean: true,
    isDustless: true,
    set(stage) {
      const { memory: m, boss: her } = stage;
      const k = her.boundingRadius;
      m.at = (x, y, z) => stage.near(her, x * k, y * k, z * k);
      const [a, b] = [m.at(0.2, 0.12, 1.1), m.at(-0.3, -0.1, 0.35)];
      stage.steer((t) => a.add(b.subtract(a).scale(t / 0.9)));
    },
    pilot: (stage) => stage.command({ throttle: 1, boost: true, firePrimary: true }),
    step(stage, t) {
      const { memory: m } = stage;
      for (const [i, [when, x, y, size]] of [
        [0.08, 0.1, 0.12, 30],
        [0.22, -0.12, -0.05, 40],
        [0.38, 0.02, 0.02, 80],
      ].entries()) {
        if (t < when || m[`pop${i}`]) continue;
        m[`pop${i}`] = true;
        stage.boom(m.at(x, y, 0.16), size);
      }
    },
    camera(stage, t) {
      const { at } = stage.memory;
      return {
        from: mix3(at(0.3, 0.16, 1.15), at(0.22, 0.1, 0.95), t),
        to: at(0, 0, 0.1),
        fov: 0.85,
        shake: 4,
      };
    },
  },
  /** The last run: she fills the sky, everything on her burns. */
  lastrun: {
    cues: [
      [0.1, 'boostPass', 1],
      [0.35, 'explosionBig', 1, -0.5],
      [0.7, 'explosionBig', 1, 0.5],
    ],
    mission: '10-5',
    seconds: 1.4,
    skip: 27,
    sub: 14,
    sturdy: 0,
    isClean: true,
    set(stage) {
      const { memory: m, boss: her } = stage;
      const k = her.boundingRadius;
      m.at = (x, y, z) => stage.near(her, x * k, y * k, z * k);
      const [a, b] = [m.at(0.05, 0.04, 1.75), m.at(0, 0, 0.5)];
      stage.steer((t) => a.add(b.subtract(a).scale((t / 1.4) ** 1.25)));
    },
    pilot: (stage) => stage.command({ throttle: 1, boost: true, firePrimary: true }),
    step(stage, t) {
      const { memory: m } = stage;
      for (const [i, [when, x, y, size]] of [
        [0.15, 0.24, 0.1, 34],
        [0.4, -0.22, 0.16, 38],
        [0.65, 0.1, -0.24, 40],
        [0.9, -0.12, -0.2, 46],
      ].entries()) {
        if (t < when || m[`pop${i}`]) continue;
        m[`pop${i}`] = true;
        stage.boom(m.at(x, y, 0.2), size);
      }
    },
    camera(stage, t) {
      const { player } = stage;
      return {
        from: stage.near(player, mix(5, 0, t), mix(2, 3.4, t), -16),
        to: stage.near(player, 0, 1.6, 40),
        fov: mix(0.9, 1.25, t / 1.4),
        shake: 3 + 2 * t,
      };
    },
  },

  /** Eclipse fires her main gun. */
  crown: {
    cues: [[0.45, 'beam', 1, 0.4]],
    mission: '10-5',
    seconds: 1.8,
    skip: 33.2,
    sturdy: 0,
    camera(stage, t) {
      const { player, boss: her } = stage;
      const way = stage.place(her).subtract(stage.place(player)).normalize();
      const side = rightOf(way);
      const from = stage
        .place(player)
        .subtract(way.scale(mix(24, 17, t / 1.8)))
        .add(side.scale(mix(9, 6, t / 1.8)))
        .add(v(0, 5, 0));
      return { from, to: stage.place(her), fov: 0.85, shake: 2 };
    },
  },

  /** Eclipse breaks open from within, slower and slower, and goes dark. */
  collapse: {
    cues: [[0.02, 'impactMetal', 0.5]],
    mission: '10-5',
    seconds: 4,
    skip: 2,
    settle: 0.4,
    sturdy: 0,
    sub: 10,
    isClean: true,
    isDustless: true,
    // Her light goes out after 1.5 s of her own time and bursts at 1.66 s: just not yet.
    speed: (t) => (t < 3.1 ? 0.455 : 0.28),
    set(stage) {
      const { memory: m } = stage;
      const start = beforeHer(stage, 640);
      stage.steer((t) =>
        start
          .subtract(m.way.scale(46 * t))
          .add(m.side.scale(30))
          .add(v(0, 9 * t, 0)),
      );
      m.start = start;
    },
    pilot: (stage) => stage.command({ throttle: 1, boost: true }),
    step(stage, t) {
      const { memory: m, boss: her, world } = stage;
      if (m.isDone || t < 0 || !her) return;
      m.isDone = true;
      world.destroy(her);
    },
    camera(stage, t) {
      const { memory: m } = stage;
      const from = m.start.subtract(m.way.scale(150 + 30 * t)).add(v(0, -22, 0));
      return { from, to: m.her.add(v(0, 22, 0)), fov: mix(0.72, 0.62, ease(t / 3.8)), shake: 1.2 };
    },
  },

  /** The blast itself. The shock wave rolls over the camera while the ship outruns it. */
  blast: {
    cues: [[0.02, 'explosionHuge', 1]],
    mission: '10-5',
    seconds: 4.4,
    skip: 2,
    settle: 1.7,
    sturdy: 0,
    sub: 10,
    isClean: true,
    isDustless: true,
    // Time nearly stands still under the white, then the wave passes 1.7 s after the burst.
    speed: (t) => (t < 0.8 ? 0.13 : t < 1.75 ? 0.42 : 0.4),
    set(stage) {
      const { memory: m, boss: her, world } = stage;
      const start = beforeHer(stage, 700);
      m.start = start;
      stage.steer((t) =>
        start
          .subtract(m.way.scale(60 * t))
          .add(m.side.scale(34 - 4 * t))
          .add(v(0, 10 + 5 * t, 0)),
      );
      world.destroy(her);
    },
    pilot: (stage) => stage.command({ throttle: 1, boost: true }),
    camera(stage, t) {
      const { memory: m } = stage;
      const from = m.start.subtract(m.way.scale(120 + 74 * t)).add(v(0, -16, 0));
      return { from, to: m.her.add(v(0, 20, 0)), fov: 0.8, shake: 2.4 * Math.exp(-t * 0.7) };
    },
  },

  /** What is left of her: embers, and one small ship. */
  aftermath: {
    cues: [[0.2, 'emberDrift', 0.8]],
    mission: '10-5',
    seconds: 5.4,
    skip: 2,
    settle: 9,
    sturdy: 0,
    sub: 6,
    isClean: true,
    isDustless: true,
    exposure: 1.1,
    speed: 0.6,
    set(stage) {
      const { memory: m, boss: her, world, player } = stage;
      const start = beforeHer(stage, 520);
      m.start = start;
      m.wreck = null;
      stage.steer(
        (t) => start.add(m.side.scale(-44 + 7 * t)).add(v(0, -22 + 1.5 * t, 0)),
        () => m.side.add(m.way.scale(0.35)).normalize(),
      );
      world.destroy(her);
      stage.breakPart('wingR', m.side.scale(-1));
      player.parts.step = () => false;
    },
    pilot: (stage) => stage.command({ throttle: -0.5 }),
    camera(stage, t) {
      const { memory: m, world } = stage;
      const wreck = world.entities.find(({ kind }) => kind === 'boss_eclipse_hulk');
      const target = wreck ? stage.place(wreck) : m.her;
      const from = m.start.subtract(m.way.scale(92 - 5 * t)).add(v(0, -28, 0));
      return { from, to: mix3(target, m.her, 0.4).add(v(0, 10, 0)), fov: 0.75, shake: 0.2 };
    },
  },

  /** The night side of a planet, and the sun coming up over its edge right on the last beat. */
  logo: {
    sub: 4,
    mission: '1-2',
    seconds: 8.4,
    skip: 0.5,
    settle: 0.5,
    set(stage) {
      const { memory: m } = stage;
      const planet = bodyNamed(stage, 'planet-0');
      const star = bodyNamed(stage, 'star').position;
      const sun = star.subtract(planet.position).normalize();
      const axis = Vector3.Cross(sun, v(0.2, 1, 0.1)).normalize();
      m.eye = (degrees) =>
        planet.position.subtract(turned(sun, axis, degrees).scale(planet.radius * 1.75));
      m.up = m.eye(32).subtract(m.eye(28)).normalize();
      m.star = star;
      const start = m.eye(37.4);
      const way = star.subtract(start).normalize();
      stage.launch(start.add(way.scale(170)).subtract(m.up.scale(34)), way, 60, m.up);
    },
    pilot: (stage) => stage.command({ throttle: -1 }),
    camera(stage, t) {
      const { memory: m } = stage;
      const from = m.eye(mix(37.2, 40.2, settle((t + 0.2) / 8.4)));
      const way = m.star.subtract(from).normalize();
      return { from, to: from.add(way.scale(100)).subtract(m.up.scale(24)), up: m.up, fov: 0.8 };
    },
  },
};

/** `scout:<mission>:<seconds>` films a mission as the bot plays it, to find places worth a shot. */
export function shotOf(name) {
  if (name.startsWith('scout:')) {
    const [, mission, seconds] = name.split(':');
    return { name, mission, seconds: Number(seconds ?? 60), skip: 1, sturdy: 0.2 };
  }
  if (name.startsWith('look:')) {
    // `look:<mission>:<skip>:<distance>` shows a boss from twelve sides.
    const [, mission, skip, reach] = name.split(':');
    const sides = [
      [0, 0, 1],
      [0.7, 0, 0.7],
      [1, 0, 0],
      [0.7, 0, -0.7],
      [0, 0, -1],
      [-0.8, 0.1, 0.6],
      [0, 0.7, 0.7],
      [0, -0.6, 0.8],
      [0.7, 0.5, 0.5],
      [0.7, -0.5, 0.5],
      [0, 1, 0.1],
      [-0.6, -0.4, -0.7],
    ];
    return {
      name,
      mission,
      skip: Number(skip),
      seconds: 1.2,
      speed: 0.3,
      sturdy: 0,
      camera(stage, t) {
        const { boss } = stage;
        const k = boss.boundingRadius * Number(reach ?? 1.5);
        const [x, y, z] = sides[Math.floor(t * 10 + 0.01)] ?? sides[0];
        return { from: stage.near(boss, x * k, y * k, z * k), to: stage.place(boss), fov: 1 };
      },
    };
  }
  if (name.startsWith('front:')) {
    // `front:<mission>:<skip>:<seconds>` watches the face of a boss.
    const [, mission, skip, seconds] = name.split(':');
    const camera = (stage) => {
      const k = stage.boss.boundingRadius;
      return { from: stage.near(stage.boss, 0.2 * k, 0, k), to: stage.place(stage.boss), fov: 1.1 };
    };
    return { name, mission, skip: Number(skip), seconds: Number(seconds), sturdy: 0, camera };
  }
  if (name.startsWith('parts:')) {
    // `parts:<mission>:<skip>` prints the parts of everything large.
    const [, mission, skip] = name.split(':');
    const set = (stage) => {
      const seen = new Set();
      for (const entity of stage.world.entities) {
        if (seen.has(entity.kind) || entity.kind === 'player') continue;
        seen.add(entity.kind);
        const model = stage.scene.views.views.get(entity.id)?.model;
        const parts = [...(model?.parts.keys() ?? [])].join(' ');
        console.log(`stage: ${entity.kind} r${Math.round(entity.boundingRadius)} | ${parts}`);
      }
    };
    return { name, mission, skip: Number(skip), seconds: 0.05, set };
  }
  const shot = SHOTS[name];
  if (!shot) throw new Error(`There is no shot "${name}"`);
  return { name, ...shot };
}
