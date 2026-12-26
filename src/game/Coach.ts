import { Vector3 } from '@babylonjs/core/Maths/math.vector';

import type { PilotCommand } from '@/contracts/command';
import { PartState, SHIP_PARTS } from '@/contracts/parts';
import type { TelegraphShape } from '@/contracts/telegraph';
import type { Text } from '@/contracts/text';
import { STEP_SECONDS } from '@/core/FixedLoop';
import type { AbilitySlot } from '@/gameplay/abilities';
import { closestOnSegmentToRef } from '@/gameplay/collision';
import type { Entity } from '@/gameplay/Entity';
import { forwardToRef } from '@/gameplay/mathUtils';
import { asksForShots } from '@/gameplay/Mission';
import type { Mission } from '@/gameplay/Mission';
import { Station } from '@/gameplay/Station';
import type { StationService } from '@/gameplay/Station';
import { OPEN_ARMOUR, weakSpotsToRef } from '@/gameplay/weakSpots';
import type { WeakSpot } from '@/gameplay/weakSpots';
import { en } from '@/ui/i18n/en';
import { vi } from '@/ui/i18n/vi';

import { coverOf } from './covers';
import { nameOfZone } from './names';

const t = (vietnamese: string, english: string): Text => ({ vi: vietnamese, en: english });

type Control =
  | 'aim'
  | 'throttle'
  | 'strafe'
  | 'roll'
  | 'boost'
  | 'dodge'
  | 'firePrimary'
  | 'fireSecondary'
  | 'ability1'
  | 'ability2'
  | 'nextTarget'
  | 'repairKit'
  | 'lookBack';

interface Lesson {
  id: string;
  /** Signs for keys are written `{dodge}`. */
  text: Text;
  /** The moment has come. */
  isDue: (coach: Coach) => boolean;
  /** Using this control ends the lesson, and whoever used it before needs none. */
  control?: Control;
  /** Seconds it stays when nothing ends it earlier. */
  seconds: number;
  /** Comes at once, in place of another lesson. */
  isUrgent?: boolean;
}

const NEAR = 1100;
/** Metres at which a thing to shoot at has its brackets, and is worth a word. */
const MARKED_NEAR = 1500;

/** From the most pressing to the least. Each one is shown once, in the moment it is about. */
const LESSONS: readonly Lesson[] = [
  {
    id: 'telegraph',
    text: t(
      'Vùng đang sáng lên là nơi đòn mạnh sắp đánh tới. Ra khỏi đó ngay!',
      'The zone that lights up is where a heavy attack is about to land. Get out of it!',
    ),
    isDue: (coach) => coach.isInRed,
    seconds: 4.5,
    isUrgent: true,
  },
  {
    id: 'coverMark',
    text: t(
      'Dấu xanh lục chỉ chỗ nấp. Bay vào vòng xanh và ở yên đó tới khi an toàn.',
      'The green sign leads to cover. Fly into the green ring and stay there until it is over.',
    ),
    isDue: (coach) =>
      coach.showsCover && coach.mission.markers.some(({ kind }) => kind === 'cover'),
    seconds: 6,
    isUrgent: true,
  },
  {
    id: 'repairKit',
    text: t(
      '{repairKit} dùng bộ sửa khẩn cấp: bộ phận hư nặng nhất lên một mức',
      '{repairKit} uses a repair kit: the worst part goes up by one step',
    ),
    isDue: ({ mission: { player } }) =>
      player.repairKits > 0 &&
      SHIP_PARTS.some((part) => player.parts.stateOf(part) >= PartState.Critical),
    control: 'repairKit',
    seconds: 9,
    isUrgent: true,
  },
  {
    id: 'aim',
    text: t('{aim} hướng mũi tàu', '{aim} points the nose of the ship'),
    isDue: () => true,
    control: 'aim',
    seconds: 14,
  },
  {
    id: 'throttle',
    text: t('{throttle} tăng và giảm ga', '{throttle} throttle up and down'),
    isDue: () => true,
    control: 'throttle',
    seconds: 14,
  },
  {
    id: 'firePrimary',
    text: t(
      'Giữ {firePrimary} để bắn. Ngắm vào chấm nhỏ trước mũi địch.',
      'Hold {firePrimary} to fire. Aim at the small mark ahead of the enemy.',
    ),
    isDue: (coach) => coach.countEnemies(NEAR) > 0,
    control: 'firePrimary',
    seconds: 12,
  },
  {
    id: 'targetMark',
    text: t(
      'Khung vàng là thứ cần bắn. Hình thoi vàng là nơi cần bay tới.',
      'Gold brackets mark what to shoot. A gold diamond marks where to fly.',
    ),
    isDue: (coach) => coach.isTargetNear,
    seconds: 7,
  },
  {
    id: 'boost',
    text: t('Giữ {boost} để tăng tốc. Tốn nhiên liệu.', 'Hold {boost} to boost. It burns fuel.'),
    isDue: (coach) => coach.countEnemies(1600) === 0 && coach.wayToGo > 700,
    control: 'boost',
    seconds: 10,
  },
  {
    id: 'dodge',
    text: t(
      '{dodge} để né: trong khoảnh khắc đó đạn xuyên qua tàu',
      '{dodge} dodges: for a moment shots pass right through the ship',
    ),
    isDue: (coach) => coach.secondsUnderFire > 0.1 && coach.countEnemies(500) > 0,
    control: 'dodge',
    seconds: 9,
  },
  {
    id: 'fireSecondary',
    text: t(
      'Đã khoá mục tiêu: {fireSecondary} phóng vũ khí phụ',
      'Locked on: {fireSecondary} launches the secondary weapon',
    ),
    isDue: ({ mission: { player, world } }) =>
      player.targeting.lockProgress >= 1 &&
      player.secondaryAmmo > 0 &&
      // Not worth a missile, and not worth teaching to waste one.
      world.entity(player.targetId)?.kind !== 'alien_drone',
    control: 'fireSecondary',
    seconds: 9,
  },
  {
    id: 'shield',
    text: t(
      'Mất khiên. Tránh đạn vài giây, khiên sẽ tự hồi.',
      'Shield down. Stay out of fire for a few seconds and it comes back.',
    ),
    isDue: ({ mission: { player } }) => !player.parts.isShieldUp,
    seconds: 5.5,
  },
  {
    id: 'condition',
    text: t(
      'Hình con tàu ở góc trái cho thấy chỗ nào đang hỏng',
      'The small ship at the lower left shows what is damaged',
    ),
    isDue: ({ mission: { player } }) =>
      SHIP_PARTS.some((part) => player.parts.stateOf(part) !== PartState.Intact),
    seconds: 6,
  },
  {
    id: 'overheated',
    text: t(
      'Súng quá nhiệt phải nguội hẳn mới bắn tiếp. Nhả cò sớm một chút.',
      'An overheated gun has to cool down completely. Let go a little earlier.',
    ),
    isDue: ({ mission: { player } }) => player.isOverheated,
    seconds: 5.5,
  },
  {
    id: 'repairStation',
    text: t(
      'Trạm viền hổ phách sửa mọi hư hại. Lại gần rồi bấm {interact}.',
      'The station with amber lights repairs everything. Fly close, then press {interact}.',
    ),
    isDue: (coach) =>
      coach.hasStation('repair') &&
      SHIP_PARTS.some((part) => coach.mission.player.parts.stateOf(part) >= PartState.Critical),
    seconds: 8,
  },
  {
    id: 'fuelStation',
    text: t(
      'Sắp hết nhiên liệu. Trạm viền xanh tiếp đầy nhiên liệu và vũ khí phụ: bấm {interact}.',
      'Fuel is low. The station with blue lights refills fuel and secondary weapons: press {interact}.',
    ),
    isDue: (coach) => coach.isLowOnFuel && coach.hasStation('fuel'),
    seconds: 8,
  },
  {
    id: 'noFuel',
    text: t(
      'Hết nhiên liệu tàu vẫn bay bình thường, chỉ không tăng tốc được.',
      'Without fuel the ship still flies as usual. It only cannot boost.',
    ),
    isDue: (coach) => coach.isLowOnFuel && !coach.hasStation('fuel'),
    seconds: 6,
  },
  {
    id: 'strafe',
    text: t(
      '{strafe} lướt ngang: vừa ngắm bắn vừa tránh đạn',
      '{strafe} slides sideways: keep your aim and slip out of their fire',
    ),
    isDue: (coach) => coach.knows('dodge') && coach.secondsUnderFire > 0.1,
    control: 'strafe',
    seconds: 9,
  },
  {
    id: 'nextTarget',
    text: t('{nextTarget} chọn mục tiêu khác', '{nextTarget} selects another target'),
    isDue: (coach) => coach.countEnemies(1500, 9) >= 2,
    control: 'nextTarget',
    seconds: 8,
  },
  {
    id: 'lookBack',
    text: t(
      'Địch bám đuôi! Giữ {lookBack} để nhìn phía sau.',
      'Somebody is on your tail! Hold {lookBack} to look behind you.',
    ),
    isDue: (coach) => coach.isTailed,
    control: 'lookBack',
    seconds: 8,
  },
  {
    id: 'roll',
    text: t('{roll} lăn tàu sang hai bên', '{roll} rolls the ship to either side'),
    isDue: (coach) =>
      coach.knows('strafe') && coach.countEnemies(2500) === 0 && coach.wayToGo > 500,
    control: 'roll',
    seconds: 8,
  },
];

/** Shots in a row that armour has stopped before somebody says so, and the gap that ends the row. */
const WASTED_SHOTS = 9;
const WASTED_GAP = 2.5;
/** Names of parts in one line. */
const MOST_NAMES = 3;

const FIRST_SECONDS = 1.6;
/** Pause between two lessons, and how long a finished one stays to be read to its end. */
const PAUSE_SECONDS = 1.4;
const AFTERGLOW_SECONDS = 0.7;
/** The situation is judged a few times per second: nobody reads faster. */
const LOOK_SECONDS = 0.2;
/** How much of a control has to be used before it counts as understood: radians or seconds. */
const ENOUGH: Readonly<Partial<Record<Control, number>>> = {
  aim: 0.7,
  throttle: 0.35,
  firePrimary: 0.5,
  boost: 0.5,
  strafe: 0.3,
  roll: 0.3,
  lookBack: 0.2,
};

/**
 * Explains the controls to somebody who plays for the first time: one short line with the key,
 * in the moment it is needed, and never twice. What the pilot does already needs no words.
 */
export class Coach {
  isEnabled = true;
  /** Cover has its signs. Without them there is nothing to explain. */
  showsCover = true;
  /** Line on screen now, or null. */
  line: Text | null = null;
  /** Shots that hit or barely missed count for a moment. */
  secondsUnderFire = 0;
  isInRed = false;
  isTailed = false;
  isLowOnFuel = false;
  /** Something that the mission wants shot is close by. */
  isTargetNear = false;
  /** Metres to the objective, or 0. */
  wayToGo = 0;

  private readonly use = new Map<Control, number>();
  private current: Lesson | null = null;
  private left = 0;
  private pause = FIRST_SECONDS;
  private lookIn = 0;
  private tailedFor = 0;
  private readonly lessons: readonly Lesson[];
  /** Shots that the armour of `wastedOn` has stopped, one after the other. */
  private wasted = 0;
  private wastedOn: Entity | null = null;
  private sinceWasted = 0;

  constructor(
    readonly mission: Mission,
    /** Ids of the lessons that were given, also in earlier flights. */
    private readonly taught: Set<string>,
    private readonly onTaught: () => void = () => undefined,
  ) {
    this.lessons = [...LESSONS, ...mission.player.abilities.map(abilityLesson)];
    const { player, world } = mission;
    world.events.on('hit', ({ targetId, damage }) => {
      if (targetId === player.id && damage !== 'collision') this.secondsUnderFire = 1.5;
    });
    world.events.on('hit', ({ targetId, part, sourceId, damage }) => {
      const target = world.entity(targetId);
      if (sourceId !== player.id || damage === 'collision' || !target || !part) return;
      if (target.faction !== 'alien') return;
      if (target.parts.armourOf(part) <= OPEN_ARMOUR) {
        this.wasted = 0;
        return;
      }
      this.wasted = target === this.wastedOn ? this.wasted + 1 : 1;
      this.wastedOn = target;
      this.sinceWasted = 0;
    });
  }

  /** Whether the pilot has used a control or was told about it. */
  knows(control: Control): boolean {
    return this.taught.has(control) || (this.use.get(control) ?? 0) >= (ENOUGH[control] ?? 1e-6);
  }

  hasStation(service: StationService): boolean {
    return this.mission.world.entities.some(
      (entity) => entity instanceof Station && entity.isAlive && entity.service === service,
    );
  }

  /** Enemies within that many metres, from a certain size on. */
  countEnemies(range: number, size = 0): number {
    const { world, player } = this.mission;
    return world.entities.filter(
      (entity) =>
        entity.isAlive &&
        entity.faction === 'alien' &&
        entity.boundingRadius >= size &&
        Vector3.Distance(entity.position, player.position) < range,
    ).length;
  }

  /** What the pilot did in this step of the simulation. */
  watch(command: Readonly<PilotCommand>, isLookingBack = false): void {
    const add = (control: Control, amount: number): void => {
      if (amount > 0) this.use.set(control, (this.use.get(control) ?? 0) + amount);
    };
    const held = (isOn: boolean): number => (isOn ? STEP_SECONDS : 0);
    add('aim', Math.hypot(command.aimYaw, command.aimPitch));
    add('throttle', Math.abs(command.throttle) * STEP_SECONDS);
    add('strafe', Math.abs(command.strafe) * STEP_SECONDS);
    add('roll', Math.abs(command.roll) * STEP_SECONDS);
    add('boost', held(command.boost));
    add('firePrimary', held(command.firePrimary));
    add('fireSecondary', held(command.fireSecondary));
    add('lookBack', held(isLookingBack));
    for (const key of ['dodge', 'ability1', 'ability2', 'nextTarget', 'repairKit'] as const) {
      add(key, command[key] ? 1 : 0);
    }
  }

  update(dt: number): void {
    const { mission } = this;
    if (!this.isEnabled || mission.status !== 'running' || mission.player.docking) {
      this.line = null;
      return;
    }
    this.secondsUnderFire = Math.max(0, this.secondsUnderFire - dt);
    this.pause = Math.max(0, this.pause - dt);
    this.sinceWasted += dt;
    if (this.sinceWasted > WASTED_GAP) this.wasted = 0;
    this.lookIn -= dt;
    const isLooking = this.lookIn <= 0;
    if (isLooking) {
      this.lookIn = LOOK_SECONDS;
      this.lookAround();
    }
    const { current } = this;
    if (current) {
      this.left -= dt;
      const { control } = current;
      if (control && this.isUnderstood(control)) this.left = Math.min(this.left, AFTERGLOW_SECONDS);
      const isOutranked = isLooking && !current.isUrgent && this.find(true) !== null;
      if (this.left > 0 && !isOutranked) return;
      // Pushed aside before anybody could read it: it comes again later.
      if (!isOutranked) this.finish(current);
      this.current = null;
      this.line = null;
      this.pause = isOutranked ? 0 : PAUSE_SECONDS;
    }
    if (!isLooking) return;
    const next = this.find(this.pause > 0);
    if (!next) return;
    this.current = next;
    this.left = next.seconds;
    this.line = next.text;
  }

  private isUnderstood(control: Control): boolean {
    return (this.use.get(control) ?? 0) >= (ENOUGH[control] ?? 1e-6);
  }

  private finish({ id }: Lesson): void {
    this.taught.add(id);
    this.onTaught();
  }

  private find(onlyUrgent: boolean): Lesson | null {
    const urgent = this.search(true);
    if (urgent || onlyUrgent) return urgent;
    return this.armourLesson() ?? this.search(false);
  }

  private search(onlyUrgent: boolean): Lesson | null {
    for (const lesson of this.lessons) {
      if (this.taught.has(lesson.id) || (onlyUrgent && !lesson.isUrgent)) continue;
      if (lesson.control && this.isUnderstood(lesson.control)) {
        this.finish(lesson);
        continue;
      }
      if (lesson.isDue(this)) return lesson;
    }
    return null;
  }

  /** Somebody fires at armour that nothing gets through. Said once for each kind of enemy. */
  private armourLesson(): Lesson | null {
    const { wastedOn, wasted } = this;
    if (wasted < WASTED_SHOTS || !wastedOn?.isAlive) return null;
    const id = `armour-${wastedOn.kind}`;
    if (this.taught.has(id)) return null;
    const spots = weakSpotsToRef(wastedOn, found);
    if (spots.length === 0) return null;
    this.wasted = 0;
    const open = spots.filter(({ isOpen }) => isOpen);
    const best = open.some(({ isKey }) => isKey) ? open.filter(({ isKey }) => isKey) : open;
    const { position } = this.mission.player;
    const names = best
      .sort(
        (a, b) => Vector3.Distance(a.position, position) - Vector3.Distance(b.position, position),
      )
      .slice(0, MOST_NAMES)
      .map(({ zone }) => nameOfZone(zone));
    const shut = spots.find(({ isVital }) => isVital) ?? spots[0];
    const reason = shut ? coverOf(wastedOn, shut.part) : null;
    const text =
      names.length > 0 || !reason
        ? t(
            `Giáp chỗ này chặn hết đạn. Nhắm vào khung vàng: ${names.map((name) => name.vi).join(', ')}.`,
            `Armour stops your shots here. Aim for the gold brackets: ${names.map((name) => name.en).join(', ')}.`,
          )
        : t(
            `Giáp chỗ này chặn hết đạn. ${reason.vi}.`,
            `Armour stops your shots here. ${reason.en}.`,
          );
    return { id, text, isDue: () => true, seconds: 7 };
  }

  private lookAround(): void {
    const { world, player, markers } = this.mission;
    const goal = markers.find(({ kind }) => kind === 'objective' || kind === 'station')?.target;
    const place = goal instanceof Vector3 ? goal : goal?.position;
    this.wayToGo = place ? Vector3.Distance(place, player.position) : 0;
    this.isLowOnFuel = player.flight.fuel < player.flight.stats.fuelCapacity * 0.25;
    this.isTargetNear = markers.some((marker) => {
      const at = marker.target instanceof Vector3 ? marker.target : marker.target.position;
      return asksForShots(marker) && Vector3.Distance(at, player.position) < MARKED_NEAR;
    });
    this.isInRed = world.telegraphs.active.some(
      ({ shape, ownerId }) =>
        world.entity(ownerId)?.faction !== 'player' && isInside(shape, player.position, 25),
    );
    forwardToRef(player.flight.aim, forward);
    const isTailed = world.entities.some((entity) => this.isOnTail(entity));
    this.tailedFor = isTailed ? this.tailedFor + LOOK_SECONDS : 0;
    this.isTailed = this.tailedFor > 1.2;
  }

  private isOnTail(entity: Entity): boolean {
    if (entity.faction !== 'alien' || !entity.isAlive || entity.boundingRadius < 9) return false;
    entity.position.subtractToRef(this.mission.player.position, offset);
    const distance = offset.length();
    return distance < 700 && Vector3.Dot(offset, forward) < -0.6 * distance;
  }
}

/** Abilities are explained by the words of the workshop, each in the moment it helps. */
function abilityLesson(slot: AbilitySlot, index: number): Lesson {
  const control = index === 0 ? 'ability1' : 'ability2';
  const text = (language: Readonly<Record<string, string>>): string =>
    `{${control}} ${language[`ability.${slot.id}`] ?? ''}: ${language[`abilityInfo.${slot.id}`] ?? ''}`;
  return {
    id: `ability-${slot.id}`,
    text: { vi: text(vi), en: text(en) },
    isDue: (coach) => {
      if (slot.readiness < 1) return false;
      if (slot.id === 'shieldBurst') return !coach.mission.player.parts.isShieldUp;
      if (slot.id === 'emp') return coach.countEnemies(430) >= 2;
      return coach.countEnemies(900, 9) >= 1;
    },
    control,
    seconds: 9,
  };
}

/** Whether a place is inside a red volume, or closer to it than the margin. */
function isInside(shape: TelegraphShape, place: Vector3, margin: number): boolean {
  if (shape.kind === 'sphere') {
    return Vector3.Distance(shape.center, place) < shape.radius + margin;
  }
  shape.direction.scaleToRef(shape.length, end).addInPlace(shape.origin);
  closestOnSegmentToRef(place, shape.origin, end, nearest);
  const radius =
    shape.kind === 'cone'
      ? Vector3.Distance(shape.origin, nearest) * Math.tan(shape.halfAngle)
      : shape.radius;
  return Vector3.Distance(nearest, place) < radius + margin;
}

const found: WeakSpot[] = [];
const forward = new Vector3();
const offset = new Vector3();
const end = new Vector3();
const nearest = new Vector3();
