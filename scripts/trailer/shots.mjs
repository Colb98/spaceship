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
 * above, ahead. `ship` flies the ship of the player through the picture, for the size of it all.
 */
const boss = ({
  mission,
  skip,
  seconds = 1.4,
  from,
  to,
  look = [0, 0, 0],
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
    m.size = stage.boss.boundingRadius;
    m.spot = ([x, y, z]) => stage.near(stage.boss, x * m.size, y * m.size, z * m.size);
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
      to: spot(look),
      fov: mix(fov, fov * 0.93, share),
      shake: 1,
    };
  },
  ...more,
});

export const SHOTS = {
  /** The sun comes up behind a planet with rings, and a ship races along the edge of the night. */
  dawn: {
    cues: [[1.5, 'flyBy', 0.35, 0.3]],
    mission: '1-2',
    seconds: 3,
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
      player.flight.stats.boostSpeed = 420;
      stage.launch(eye(30.3).add(sun.scale(90)), m.way, 420, sun.scale(-1));
    },
    pilot: (stage) => stage.command({ boost: true, throttle: 1 }),
    camera(stage, t) {
      const { memory: m, player } = stage;
      const side = Vector3.Cross(m.way, m.sun).normalize();
      const from = stage
        .place(player)
        .subtract(m.sun.scale(74))
        .add(m.way.scale(mix(26, -2, t / 3)))
        .add(side.scale(8));
      const to = from.add(m.sun.scale(100)).add(m.way.scale(6)).add(side.scale(-10));
      return { from, to, up: m.way, fov: 0.72, roll: -1.2 };
    },
  },

  /** The last of the ten waits in front of a black hole, like a second dark sun. */
  abyss: {
    mission: '10-5',
    seconds: 2.6,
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
          .add(way.scale(105 + t * 60))
          .add(side.scale(-26 + t * 13))
          .add(v(0, -17 + t * 2, 0));
      stage.steer(path);
    },
    pilot: (stage) => stage.command({ throttle: 1 }),
    camera(stage, t) {
      const { eye, way, her } = stage.memory;
      return { from: eye.add(way.scale(t * 34)), to: her.add(v(0, 60, 0)), fov: 0.62 };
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
    from: [1.05, 0.3, 1.55],
    to: [0.7, 0.12, 1.4],
    look: [0, 0, 0.2],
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
    mission: '3-5',
    skip: 6,
    exposure: 1.9,
    from: [-0.4, -0.35, 1.5],
    to: [-0.05, -0.3, 1.25],
    look: [0, 0.12, 0],
    ship: [
      [-0.75, -0.35, 1.0],
      [0.75, 0.35, 0.5],
    ],
  }),
  mycelion: boss({
    mission: '4-5',
    skip: 8,
    exposure: 1.25,
    from: [0.35, 0.2, 1.45],
    to: [0.1, 0.05, 1.15],
  }),
  prism: boss({
    mission: '5-5',
    skip: 6,
    isClean: false,
    from: [1.35, 0.1, 0.25],
    to: [1.1, 0.0, -0.1],
  }),
  revenant: boss({
    mission: '6-5',
    skip: 15,
    from: [0.9, 0.5, 1.6],
    to: [-0.4, 0.3, 1.5],
    fov: 0.8,
  }),
  twins: boss({
    cues: [[0.68, 'lightning', 0.8, 0.4]],
    mission: '7-5',
    skip: 10,
    from: [-1.5, 0.1, 1.0],
    to: [-1.2, 0.3, 0.9],
  }),
  weaver: boss({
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

  /** A hit in slow motion: the wing tears off. */
  torn: {
    cues: [
      [0.17, 'explosionBig'],
      [0.18, 'wingTear'],
      [1.1, 'alarm', 0.4],
    ],
    sub: 16,
    mission: '10-5',
    seconds: 2.6,
    skip: 0.6,
    settle: 0.4,
    isClean: true,
    speed: (t) => mix(1, 0.16, ease((t - 0.1) / 0.25)),
    set(stage) {
      const { memory: m, player } = stage;
      const way = turned(ahead(stage), v(0, 1, 0), 150);
      m.way = way;
      stage.launch(player.position.clone(), way, 150);
    },
    pilot: (stage) => stage.command({ throttle: 0.4, roll: stage.time > 0.2 ? 0.8 : 0 }),
    step(stage, t) {
      const { memory: m } = stage;
      if (t < 0.16 || m.isHit) return;
      m.isHit = true;
      stage.breakPart('wingL', rightOf(m.way));
      stage.breakPart('engineL', rightOf(m.way));
    },
    camera(stage, t) {
      const { player } = stage;
      const from = stage.near(player, mix(-13, -9, t / 2), mix(2, 3.2, t / 2), mix(9, 12, t / 2));
      return { from, to: stage.near(player, -2.4, 0, -1), fov: 0.8, shake: 1.4 };
    },
  },

  /** What is left of the ship, and what it has to face. */
  drift: {
    mission: '10-5',
    seconds: 2.6,
    skip: 2.4,
    settle: 1.6,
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
        (t) => start.add(way.scale(9 * t)).subtract(m.side.scale(24 * t)),
        (t) => turned(nose, v(0, 1, 0), t * 4),
      );
      stage.breakPart('wingR', m.side);
      stage.breakPart('engineR', m.side);
      player.parts.step = () => false;
    },
    pilot: (stage) => stage.command({ throttle: -1 }),
    camera(stage, t) {
      const { memory: m, player } = stage;
      const from = stage
        .place(player)
        .subtract(m.way.scale(mix(22, 25, t / 2.6)))
        .add(m.side.scale(mix(7.5, 9.5, t / 2.6)))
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

  /** Eclipse goes out, and takes everything with her. */
  finale: {
    mission: '10-5',
    seconds: 2.6,
    skip: 2,
    settle: 0.4,
    sturdy: 0,
    isClean: true,
    set(stage) {
      const { memory: m, player, boss: her } = stage;
      m.her = her.position.clone();
      const way = player.position.subtract(m.her).normalize();
      m.way = way;
      m.side = rightOf(way);
      const start = m.her.add(way.scale(430)).add(m.side.scale(60));
      stage.steer((t) => start.add(way.scale(330 * t)).add(v(0, 14 * t, 0)));
      m.start = start;
    },
    pilot: (stage) => stage.command({ throttle: 1, boost: true }),
    step(stage, t) {
      const { memory: m, boss: her, world } = stage;
      if (!m.isDone && t >= 0 && her) {
        m.isDone = true;
        world.destroy(her);
      }
    },
    camera(stage, t) {
      const { memory: m, player } = stage;
      const ship = stage.place(player);
      const from = ship
        .add(m.way.scale(mix(40, 22, t / 2.2)))
        .add(m.side.scale(mix(13, 8, t / 2.2)))
        .add(v(0, -3, 0));
      const near = ship.subtract(from).normalize();
      const far = m.her.subtract(from).normalize();
      return { from, to: from.add(near.scale(0.42)).add(far.scale(0.58)), fov: 0.95, shake: 2 };
    },
  },

  /** The night side of a planet, and the sun coming up over its edge right on the last beat. */
  logo: {
    mission: '1-2',
    seconds: 5,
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
      const from = m.eye(mix(37.2, 40.2, settle((t + 0.2) / 5)));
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
  const shot = SHOTS[name];
  if (!shot) throw new Error(`There is no shot "${name}"`);
  return { name, ...shot };
}
