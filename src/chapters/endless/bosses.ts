import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { Text } from '@/contracts/text';
import { STEP_SECONDS } from '@/core/FixedLoop';
import { startStorms } from '@/chapters/03/storms';
import { Bastion, BLAST_RADIUS } from '@/gameplay/enemies/Bastion';
import { Broodmother } from '@/gameplay/enemies/Broodmother';
import { spawnDrones } from '@/gameplay/enemies/Drone';
import type { EnemyShip } from '@/gameplay/enemies/EnemyShip';
import { ForgeTitan } from '@/gameplay/enemies/ForgeTitan';
import { Interceptor } from '@/gameplay/enemies/Interceptor';
import { Leviathan } from '@/gameplay/enemies/Leviathan';
import { PrismWarden } from '@/gameplay/enemies/PrismWarden';
import { Revenant, ScrapHeap } from '@/gameplay/enemies/Revenant';
import { Riftweaver } from '@/gameplay/enemies/Riftweaver';
import { TempestPair } from '@/gameplay/enemies/TempestTwins';
import { wearinessOf } from '@/gameplay/endless/waves';
import type { BossKind, BossModifier, BossPlan } from '@/gameplay/endless/waves';
import { Storm } from '@/gameplay/hazards/Storm';
import type { Mission, MissionMarker } from '@/gameplay/Mission';
import type { World } from '@/gameplay/World';

import { t } from './arena';
import { holdTogether } from './foes';
import { openWells } from './hazards';
import type { RunClock } from './RunClock';

/** Damage a boss takes with extra armour, and its pace when it is swift. */
const ARMOURED = 0.78;
const SWIFT = 1.22;
/** Seconds between two flights of the escort, and how many there are in all. */
const ESCORT_EVERY = 38;
const ESCORT_FLIGHTS = 5;

interface BossDef {
  name: Text;
  /** How it is beaten, in one line. */
  hint: Text;
  /** Kinds of its entities, for the models to load. */
  entities: readonly string[];
  /** Radius that has to be free of the player when it arrives. */
  room: number;
  /** Brings it in. Returns its bodies and what has to run on every step. */
  enter: (m: Mission) => { bodies: EnemyShip[]; watch?: () => void; stop?: () => void };
}

const AT = new Vector3(0, 0, 250);
/** Wrecks that the Revenant can mend himself with. */
const HEAPS = 8;

export const BOSS_DEFS: Readonly<Record<BossKind, BossDef>> = {
  broodmother: {
    name: t('Broodmother', 'Broodmother'),
    hint: t(
      'Phá bốn khoang ấp, rồi bay vào cửa sau bắn lõi',
      'Break four hatcheries, then fly in from behind and hit the core',
    ),
    entities: ['boss_broodmother', 'alien_drone'],
    room: 700,
    enter(m) {
      const mother = m.enter(new Broodmother(), AT);
      mother.velocity.setAll(0);
      let isShown = false;
      return {
        bodies: [mother],
        watch() {
          if (!mother.lane) return;
          // She drifts, and the rocks lie elsewhere in every run: none may ever plug the way in.
          sweepLane(m.world, mother.lane);
          if (isShown) return;
          isShown = true;
          m.mark(mother.lane.from, 'objective', t('Lối vào', 'Way in'));
        },
      };
    },
  },
  leviathan: {
    name: t('Leviathan', 'Leviathan'),
    hint: t(
      'Đứng trước khối đá lớn cho nó đâm vào, rồi bắn các khớp',
      'Stand before a large rock, let it crash, then shoot its joints',
    ),
    entities: ['boss_leviathan', 'boss_leviathan_body', 'boss_leviathan_tail', 'ice_chunk'],
    room: 600,
    enter(m) {
      const serpent = new Leviathan();
      serpent.lair.copyFrom(AT);
      return { bodies: [m.enter(serpent, new Vector3(0, 60, 800))] };
    },
  },
  forgeTitan: {
    name: t('Forge Titan', 'Forge Titan'),
    hint: t(
      'Bắn tấm giáp nào đang đỏ; bão mặt trời làm mềm cả bộ giáp',
      'Shoot the plate that glows; a solar storm softens all of them',
    ),
    entities: ['boss_forge_titan', 'forge_core'],
    room: 700,
    enter(m) {
      const titan = new ForgeTitan();
      titan.home.copyFrom(AT);
      m.enter(titan, AT);
      titan.velocity.setAll(0);
      const storm = startStorms(m, { first: 34, calm: 36, warning: 12, burn: 9 });
      return {
        bodies: [titan],
        stop() {
          storm.isActive = false;
          storm.phase = 'calm';
          storm.phaseEndsAt = Infinity;
          m.deadline = null;
        },
      };
    },
  },
  prismWarden: {
    name: t('Prism Warden', 'Prism Warden'),
    hint: t(
      'Phá gương khi vệt đỏ gấp trên đó, tim nó sẽ hở ra',
      'Break a mirror while the red line bends on it, and its heart opens',
    ),
    entities: ['boss_prism_warden', 'prism_warden_mirror'],
    room: 650,
    enter(m) {
      const warden = m.enter(new PrismWarden(), AT);
      warden.velocity.setAll(0);
      warden.rotation.set(0, 0, 0, 1);
      return { bodies: [warden] };
    },
  },
  revenant: {
    name: t('Revenant', 'The Revenant'),
    hint: t(
      'Phá từng bộ phận, và bắn vỡ xác tàu trước khi hắn kịp vá',
      'Take him apart, and shoot the wreck before he can mend himself',
    ),
    entities: ['boss_revenant', 'alien_husk', 'revenant_decoy', 'prop_scrap_heap'],
    room: 500,
    enter(m) {
      const ace = new Revenant();
      for (let i = 0; i < HEAPS; i++) {
        const angle = (i / HEAPS) * 2 * Math.PI;
        const reach = i % 2 === 0 ? 560 : 800;
        const place = new Vector3(
          Math.sin(angle) * reach,
          (i % 4) * 90 - 135,
          Math.cos(angle) * reach,
        ).addInPlace(AT);
        const heap = m.world.spawn(new ScrapHeap(place, i * 1.9));
        heap.rememberState();
        ace.heaps.push(heap);
      }
      let marker: MissionMarker | null = null;
      let marked: ScrapHeap | null = null;
      return {
        bodies: [m.enter(ace, AT.add(new Vector3(0, 160, 450)))],
        watch() {
          const goal = ace.isAlive && ace.goal?.isAlive ? ace.goal : null;
          if (goal === marked) return;
          if (marker) m.unmark(marker);
          marker = goal && m.markTarget(goal, t('Bắn vỡ xác tàu này', 'Shoot this wreck'));
          marked = goal;
        },
        stop() {
          if (marker) m.unmark(marker);
          // Only he could wear them; they would lie in the way of the next wave.
          for (const heap of ace.heaps) if (heap.isAlive) m.world.vanish(heap);
        },
      };
    },
  },
  riftweaver: {
    name: t('Riftweaver', 'Riftweaver'),
    hint: t(
      'Bắn ngược vào cổng mà sợi tơ vừa bay ra',
      'Shoot back into the portal its thread came from',
    ),
    entities: ['boss_riftweaver', 'alien_blinker'],
    room: 600,
    enter(m) {
      const boss = new Riftweaver();
      m.enter(boss, AT);
      boss.velocity.setAll(0);
      boss.home.copyFrom(boss.position);
      let marker: MissionMarker | null = null;
      return {
        bodies: [boss],
        watch() {
          const open = boss.threads.filter(({ portal }) => portal.isOpen(m.world.time));
          const target = boss.isAlive ? (open.at(-1)?.at ?? null) : null;
          if (marker && marker.target !== target) {
            m.unmark(marker);
            marker = null;
          }
          if (target && !marker) {
            marker = m.mark(target, 'objective', t('Bắn vào đây', 'Shoot in here'), 'shoot');
          }
        },
      };
    },
  },
  tempestTwins: {
    name: t('Tempest Twins', 'Tempest Twins'),
    hint: t(
      'Bào mòn cả hai, rồi hạ cả hai trong mười giây',
      'Wear both down, then finish both within ten seconds',
    ),
    entities: ['boss_tempest_gale', 'boss_tempest_surge'],
    room: 700,
    enter(m) {
      const clouds = CLOUDS.map((at) => ({ at, radius: 170, gain: 0.012 }));
      const storm = new Storm({ clouds });
      m.world.hazards.push(storm);
      const pair = new TempestPair(storm);
      pair.enter(m.world, [new Vector3(520, 160, 500), new Vector3(-520, 40, 500)]);
      return {
        bodies: [...pair.twins],
        watch() {
          m.deadline = pair.fallen?.until ?? null;
        },
        stop() {
          storm.isActive = false;
          m.deadline = null;
        },
      };
    },
  },
  bastion: {
    name: t('Bastion', 'Bastion'),
    hint: t(
      'Bay trong hào phá ba lò phản ứng, rồi thoát ra trước khi nó nổ',
      'Fly into the trench, break three reactors, and be gone before it blows',
    ),
    entities: ['boss_bastion', 'alien_turret', 'alien_drone', 'alien_interceptor'],
    room: 1050,
    enter(m) {
      const { world, player } = m;
      const boss = new Bastion();
      boss.teleport(new Vector3(0, -50, 0));
      world.spawn(boss);
      boss.arm(world);
      let way: MissionMarker | null = null;
      return {
        bodies: [boss],
        watch() {
          const isGoing = boss.isAlive && boss.isCollapsing;
          m.deadline = isGoing ? boss.blowsAt : null;
          const banner = m.markers.find(({ target }) => target === boss);
          if (banner) {
            if (isGoing) delete banner.order;
            else banner.order = 'shoot';
          }
          if (!isGoing || way) return;
          // Along the trench to the nearer end, then on into the open.
          const isAhead = boss.toLocal(player.position).z > -40;
          const out = boss.toWorld(new Vector3(0, 55, (isAhead ? 1 : -1) * (BLAST_RADIUS + 1250)));
          way = m.mark(out, 'objective', t('Lối ra', 'Way out'), 'fly');
          m.say(
            'commander',
            t('Nó sắp nổ! Ra khỏi đó ngay!', 'It is going up! Get out of there now!'),
            6,
          );
        },
        stop() {
          m.deadline = null;
          if (way) m.unmark(way);
        },
      };
    },
  },
};

export const MODIFIER_NAMES: Readonly<Record<BossModifier, Text>> = {
  armoured: t('giáp dày', 'armoured'),
  swift: t('nhanh nhẹn', 'swift'),
  escorted: t('có hộ tống', 'escorted'),
  torn: t('giữa hai giếng hấp dẫn', 'between two gravity wells'),
};

export interface BossFight {
  def: BossDef;
  bodies: readonly EnemyShip[];
  isDown: () => boolean;
  /** Call on every step of the fight. */
  watch: () => void;
  stop: () => void;
}

function setDamageScale(body: EnemyShip, scale: number): void {
  body.parts.damageScale = scale;
  // The joints of the serpent take the damage, one link each, and pass it on.
  if (body instanceof Leviathan) for (const link of body.links) link.parts.damageScale = scale;
}

/** Brings the boss of a sector in, with everything that makes it different this time. */
export function startBoss(m: Mission, plan: BossPlan, clock: RunClock): BossFight {
  const { world } = m;
  const def = BOSS_DEFS[plan.kind];
  const { bodies, watch, stop } = def.enter(m);
  const has = (modifier: BossModifier): boolean => plan.modifiers.includes(modifier);
  for (const body of bodies) {
    setDamageScale(body, (has('armoured') ? ARMOURED : 1) / plan.vigour);
    if (has('swift')) clock.haste.set(body, SWIFT);
    m.mark(body, 'boss', bodies.length === 1 ? def.name : null);
  }
  const closeWells = has('torn') ? openWells(m, 2) : null;
  let nextEscort = has('escorted') ? world.time + 12 : Infinity;
  let flights = 0;
  let escort: EnemyShip[] = [];
  const armour = bodies.map((body) => body.parts.damageScale);
  const since = world.time;
  return {
    def,
    bodies,
    isDown: () => bodies.every((body) => !body.isAlive),
    watch() {
      watch?.();
      const weariness = wearinessOf('boss', world.time - since);
      bodies.forEach((body, i) => {
        setDamageScale(body, (armour[i] ?? 1) * weariness);
      });
      holdTogether(escort, STEP_SECONDS);
      if (world.time < nextEscort || flights >= ESCORT_FLIGHTS) return;
      nextEscort = world.time + ESCORT_EVERY;
      escort = escort.filter(({ isAlive }) => isAlive);
      if (escort.length > 3) return;
      flights++;
      const at = m.around(1100, world.rng.range(-500, 500), 200);
      escort.push(
        ...(world.rng.chance(0.5)
          ? spawnDrones(world, 5, at)
          : m.squad(2, () => new Interceptor(), at)),
      );
    },
    stop() {
      stop?.();
      closeWells?.();
      for (const ship of escort) if (ship.isAlive) world.destroy(ship);
    },
  };
}

/** Room around the way into a boss, and how far in front of it. */
const LANE_WIDTH = 90;
const LANE_RUN_UP = 350;

/** Shatters whatever lies in a lane that a boss has opened, or right in front of it. */
function sweepLane(world: World, { from, to }: { from: Vector3; to: Vector3 }): void {
  const inwards = to.subtract(from);
  const length = inwards.length();
  inwards.scaleInPlace(1 / Math.max(length, 1));
  for (let along = -LANE_RUN_UP; along < length; along += LANE_WIDTH) {
    const place = from.add(inwards.scale(along));
    for (const rock of [...world.obstacles.near(place, LANE_WIDTH)]) {
      if (Vector3.Distance(rock.position, place) < rock.radius + LANE_WIDTH) {
        world.damageObstacle(rock, Infinity);
      }
    }
  }
}

const CLOUDS = [
  new Vector3(-900, 260, 200),
  new Vector3(850, 200, 350),
  new Vector3(50, 380, 1000),
  new Vector3(-150, -300, -800),
  new Vector3(900, -180, -650),
  new Vector3(-950, -160, -550),
];
