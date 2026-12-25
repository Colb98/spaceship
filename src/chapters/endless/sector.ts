import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';

import { PartState } from '@/contracts/parts';
import type { Text } from '@/contracts/text';
import { STEP_SECONDS } from '@/core/FixedLoop';
import type { EnemyShip } from '@/gameplay/enemies/EnemyShip';
import { Phantom } from '@/gameplay/enemies/Phantom';
import { BOONS } from '@/gameplay/endless/boons';
import type { BoonId } from '@/gameplay/endless/boons';
import { applyPlating } from '@/gameplay/endless/EndlessRun';
import type { EndlessRun } from '@/gameplay/endless/EndlessRun';
import { biteOf, FOES, planSector, wearinessOf } from '@/gameplay/endless/waves';
import type { FoeKind, SectorPlan, WavePlan } from '@/gameplay/endless/waves';
import type { Entity } from '@/gameplay/Entity';
import { GravityField } from '@/gameplay/hazards/GravityField';
import type { Mission, MissionDef, MissionMarker } from '@/gameplay/Mission';
import type { Script } from '@/gameplay/Script';
import { Station } from '@/gameplay/Station';
import type { StationService } from '@/gameplay/Station';
import { sendWingman, Wingman } from '@/gameplay/Wingman';

import { ARENA_RADIUS, HARBOURS, ringOfRocks, START, t } from './arena';
import { BOSS_DEFS, MODIFIER_NAMES, startBoss } from './bosses';
import { FOE_NAMES, holdTogether, sendGroup } from './foes';
import { HAZARD_HINTS, startHazard } from './hazards';
import { RunClock } from './RunClock';

/** Ids of all missions of the endless mode begin with this. */
export const ENDLESS_PREFIX = 'endless';

/** Ships that may be left when the next group arrives, and seconds after which it comes anyway. */
const NEXT_GROUP_AT = 2;
const GROUP_SECONDS = 55;
/** With so many still flying nothing else arrives, however long it takes. */
const CROWD = 9;
const CALM_SECONDS = 4.5;
const REST_SECONDS = 40;
/** Metres from the middle at which a ship has strayed, and at which it is back again. */
const STRAYED = { from: 3000, back: 1500 } as const;
/** Flying through this place ends a break early. */
const GATES = [new Vector3(0, 60, -350), new Vector3(0, 60, 750)] as const;
const GATE_RANGE = 170;
const REFLEX_SECONDS = 6;
const SIPHON = 9;

type Rest = 'wave' | 'boss' | 'jump';

export function isEndless(missionId: string): boolean {
  return missionId.startsWith(ENDLESS_PREFIX);
}

/** The next five waves of a run as a mission of their own, in a star system of their own. */
export function createSector(
  run: EndlessRun,
  plan: SectorPlan = planSector(run.seed, run.sector),
): MissionDef {
  const id = `${ENDLESS_PREFIX}-${run.seed}-${String(plan.index)}`;
  const boss = BOSS_DEFS[plan.boss.kind];
  const kinds = new Set<string>(boss.entities);
  for (const { groups } of plan.waves) {
    for (const { foes } of groups) {
      for (const { kind } of foes) for (const entity of FOES[kind].entities) kinds.add(entity);
    }
  }
  if (plan.boss.modifiers.includes('escorted')) {
    kinds.add('alien_interceptor').add('alien_drone');
  }
  return {
    id,
    chapter: plan.chapter,
    kind: 'defend',
    title: t('Chế độ vô tận', 'Endless mode'),
    briefing: t(
      'Eclipse đã rơi, nhưng bầy đàn của mụ vẫn lang thang khắp mười hệ sao. Mason có một danh sách, và danh sách đó không bao giờ hết.',
      'Eclipse has fallen, but her swarms still drift through all ten systems. Mason keeps a list, and the list never ends.',
    ),
    goal: t('Trụ được càng lâu càng tốt', 'Hold out for as long as you can'),
    threats: [...kinds],
    extras: ['station_repair', 'station_fuel', 'player_vanguard', 'player_gunship'],
    bonus: t(
      'Không hỏng bộ phận nào để giữ chuỗi điểm',
      'Break no part of the ship to keep the streak',
    ),
    reward: 0,
    // The stations only come in for the breaks; until then their places stay empty.
    stations: [],
    start: { position: START, yaw: 0 },
    clearings: [
      { position: START, radius: 450 },
      { position: Vector3.Zero(), radius: ARENA_RADIUS + 550 },
      ...HARBOURS.map(({ position }) => ({ position, radius: 620 })),
    ],
    landmarks: ringOfRocks(id),
    terrain(world) {
      const needsWells = plan.hazard === 'wells' || plan.boss.modifiers.includes('torn');
      if (needsWells) GravityField.of(world);
    },
    script: (m) => new Sector(m, run, plan).play(),
  };
}

/** Runs the waves, the breaks and the boss of one star system. */
class Sector {
  private readonly clock: RunClock;
  private readonly foes: EnemyShip[] = [];
  private readonly wings: Wingman[] = [];
  private readonly docks = new Map<StationService, { station: Station; marker: MissionMarker }>();
  /** A part of the ship broke since the wave began. */
  private hasBroken = false;
  private hasReflexes = true;
  /** How hard hits are in the present wave. */
  private bite = 1;
  private title: Text = t('Chế độ vô tận', 'Endless mode');
  private progress: (() => number) | null = null;
  private shownScore = -1;
  private wayBack: MissionMarker | null = null;

  constructor(
    private readonly m: Mission,
    private readonly run: EndlessRun,
    private readonly plan: SectorPlan,
  ) {
    const { world, player } = m;
    run.board(player);
    this.armour();
    this.clock = new RunClock(world);
    world.events.on('explosion', ({ entityId }) => {
      const entity = world.entity(entityId);
      if (entity?.faction === 'alien') this.onKill(entity);
    });
    world.events.on('partChanged', ({ entityId, part, state }) => {
      if (entityId !== player.id) return;
      if (state === PartState.Broken) this.hasBroken = true;
      if (part === 'hull' && state >= PartState.Critical) this.useReflexes();
    });
    m.watch(() => {
      this.showScore();
      this.showWayBack();
    });
  }

  *play(): Script {
    const { m, run, plan } = this;
    yield 1;
    m.say(
      'trader',
      plan.index === 0
        ? t(
            'Danh sách của tôi đây. Hạ được bao nhiêu thì hạ, tôi trả theo đầu con. Đừng ham quá!',
            'Here is my list. Take down as many as you can, I pay by the head. Just do not get greedy!',
          )
        : t(
            'Hệ sao mới, bầy mới. Chúng dữ hơn lần trước đấy.',
            'New system, new swarm. They are meaner than the last one.',
          ),
      6,
    );
    this.callWings();
    yield 3;
    let endHazard: (() => void) | null = null;
    for (const [i, wave] of plan.waves.entries()) {
      if (wave.hazard && !endHazard) {
        endHazard = startHazard(m, wave.hazard);
        m.say('scientist', HAZARD_HINTS[wave.hazard], 7);
        yield 2.5;
      }
      yield* this.fight(wave);
      if (i === plan.waves.length - 1) endHazard?.();
      if (i % 2 === 1) yield* this.rest(i === plan.waves.length - 1 ? 'boss' : 'wave');
      else {
        this.show(t('Tạm yên', 'A moment of calm'), null);
        yield CALM_SECONDS;
      }
    }
    yield* this.fightBoss();
    yield 3;
    yield* this.rest('jump');
    run.leave(m.player, m.world.time);
    m.concludeGoals();
    m.say('trader', t('Nhảy tới chỗ tiếp theo!', 'Off to the next place on the list!'), 3);
    yield 1;
  }

  // -------------------------------------------------------------------------------- fights

  private *fight(plan: WavePlan): Script {
    const { m, run, foes } = this;
    const { world } = m;
    this.beginWave(plan.bite);
    const all: EnemyShip[] = [];
    const total = plan.groups.length;
    let arrived = 0;
    const number = String(plan.wave);
    this.show(t(`Đợt ${number}`, `Wave ${number}`), () => {
      const gone = all.filter(({ isAlive }) => !isAlive).length / Math.max(1, all.length);
      return ((arrived - 1 + gone) / total) * (arrived > 0 ? 1 : 0);
    });
    for (const [index, group] of plan.groups.entries()) {
      const ships = sendGroup(m, group, plan.vigour, index === 0 ? 1350 : 1250);
      arrived++;
      all.push(...ships);
      foes.push(...ships);
      if (index === 0 || group.foes.some(({ kind }) => kind === 'frigate' || kind === 'aces')) {
        m.say('scout', describe(group.foes.map(({ kind }) => kind)), 4.5);
      }
      const limit = world.time + GROUP_SECONDS;
      const isLast = index === total - 1;
      const since = world.time;
      let isTired = false;
      yield () => {
        const weariness = isLast ? wearinessOf('wave', world.time - since) : 1;
        for (const ship of foes) {
          ship.parts.damageScale = weariness / plan.vigour;
          // No power, no cloak: the last one of a wave must be there to be found.
          if (weariness > 1 && ship instanceof Phantom) ship.cloak = Math.min(ship.cloak, 0.3);
        }
        holdTogether(foes, STEP_SECONDS);
        if (weariness > 1 && !isTired) {
          isTired = true;
          m.say(
            'scout',
            t(
              'Chúng cạn năng lượng rồi! Dồn tới đi!',
              'They are running out of power! Press them!',
            ),
            4,
          );
        }
        const left = this.countFoes();
        if (isLast) return left === 0;
        return left <= NEXT_GROUP_AT || (world.time > limit && left <= CROWD);
      };
    }
    run.finishWave(!this.hasBroken);
  }

  private *fightBoss(): Script {
    const { m, run, plan } = this;
    const { boss: bossPlan } = plan;
    const def = BOSS_DEFS[bossPlan.kind];
    this.beginWave(biteOf(bossPlan.wave));
    const names = bossPlan.modifiers.map((modifier) => MODIFIER_NAMES[modifier]);
    this.show(def.name, null);
    m.say(
      'scout',
      t(
        `${def.name.vi} đang tới, lần này ${names.map(({ vi }) => vi).join(', ')}!`,
        `${def.name.en} is coming, and this one is ${names.map(({ en }) => en).join(', ')}!`,
      ),
      7,
    );
    if (m.distanceTo(Vector3.Zero()) < def.room) {
      const refuge = m.mark(START, 'objective', t('Lùi ra', 'Fall back'), 'fly');
      yield () => m.distanceTo(Vector3.Zero()) > def.room;
      m.unmark(refuge);
    } else yield 2;
    // The repair station usually is still here from the break; if not, it comes now.
    this.openStations('repair');
    const fight = startBoss(m, bossPlan, this.clock);
    m.goal(def.name, def.hint, () => {
      const parts = fight.bodies.flatMap((body) =>
        [...body.parts.ids()]
          .filter((id) => id !== 'hull' && id !== 'door')
          .map((id) => body.parts.conditionOf(id)),
      );
      return 1 - parts.reduce((sum, value) => sum + value, 0) / Math.max(1, parts.length);
    });
    this.title = def.name;
    this.shownScore = Infinity;
    yield () => {
      fight.watch();
      return fight.isDown();
    };
    fight.stop();
    const fromBoss = m.markers.filter(
      (marker) => marker.kind === 'objective' && marker !== this.wayBack,
    );
    for (const marker of fromBoss) m.unmark(marker);
    run.finishWave(!this.hasBroken);
    m.say(
      'trader',
      t(`${def.name.vi} bị gạch tên! Lần nữa.`, `${def.name.en} is off the list! Again.`),
      5,
    );
  }

  private countFoes(): number {
    return this.foes.filter(({ isAlive }) => isAlive).length;
  }

  private beginWave(bite: number): void {
    this.bite = bite;
    this.hasBroken = false;
    this.hasReflexes = true;
    this.foes.length = 0;
    this.armour();
    this.callWings();
  }

  // -------------------------------------------------------------------------------- breaks

  /** A gift, a station of each kind, and a way to go on before the time is up. */
  private *rest(next: Rest): Script {
    const { m } = this;
    const { world, player } = m;
    m.isResting = true;
    this.show(t('Nghỉ giữa trận', 'A break'), null);
    yield 1.6;
    this.offerGift();
    yield () => m.choice === null;
    this.openStations();
    let until = world.time + REST_SECONDS;
    m.deadline = until;
    const gate = m.distanceTo(GATES[0]) > 600 ? GATES[0] : GATES[1];
    const labels: Readonly<Record<Rest, Text>> = {
      wave: t('Vào đợt kế tiếp', 'Start the next wave'),
      boss: t('Gọi trùm tới', 'Call the boss'),
      jump: t('Nhảy tới hệ sao kế tiếp', 'Jump to the next system'),
    };
    const go = m.mark(gate, 'objective', labels[next]);
    this.show(
      t('Nghỉ giữa trận', 'A break'),
      null,
      t(
        'Trạm sửa chữa vá tàu, trạm nhiên liệu nạp cả tên lửa. Bay tới mốc để đi tiếp',
        'One station repairs, the other fills tank and missiles. Fly to the marker to go on',
      ),
    );
    yield () => {
      // Time in a bay does not count, so that there is enough for both stations.
      if (player.docking) {
        until += STEP_SECONDS;
        m.deadline = until;
        return false;
      }
      return world.time > until || m.distanceTo(gate) < GATE_RANGE;
    };
    m.deadline = null;
    m.unmark(go);
    // Nobody should have to face a boss without a place to mend the ship.
    this.closeStations(next === 'boss' ? 'fuel' : null);
    m.isResting = false;
  }

  private openStations(only?: StationService): void {
    const { m, docks } = this;
    const { world } = m;
    for (const { service, position, yaw } of HARBOURS) {
      // Never on top of the ship; and the one that stayed for the boss is there already.
      if (docks.has(service) || m.distanceTo(position) < 330) continue;
      if (only && service !== only) continue;
      const station = world.spawn(new Station(service, position, turn(yaw)));
      const name =
        service === 'repair'
          ? t('Trạm sửa chữa', 'Repair station')
          : t('Trạm nhiên liệu', 'Fuel station');
      docks.set(service, { station, marker: m.mark(station, 'station', name) });
      world.events.emit('abilityUsed', {
        entityId: station.id,
        ability: 'blink',
        position: position.clone(),
      });
    }
  }

  /** The stations jump out again: all of them, or only those of one service. */
  private closeStations(only: StationService | null): void {
    const { m, docks } = this;
    for (const [service, { station, marker }] of docks) {
      if (only && service !== only) continue;
      m.unmark(marker);
      m.world.vanish(station);
      docks.delete(service);
    }
  }

  private offerGift(): void {
    const { m, run } = this;
    const offer = run.offer();
    if (offer.length === 0) return;
    m.offer(
      {
        title: t('Chọn một món', 'Choose one'),
        options: offer.map((id) => ({
          id,
          name: BOONS[id].name,
          effect: BOONS[id].effect,
          glyph: BOONS[id].glyph,
          taken: run.count(id),
          most: BOONS[id].most,
        })),
      },
      (id) => {
        const boon = offer.find((known) => known === id);
        if (boon) this.take(boon);
      },
    );
  }

  private take(boon: BoonId): void {
    const { m, run } = this;
    run.take(boon, m.player);
    this.armour();
    if (boon === 'wingman') this.callWings();
    m.world.events.emit('pickupCollected', {
      pickupId: 0,
      kind: 'core',
      amount: 1,
      position: m.player.position.clone(),
    });
  }

  // --------------------------------------------------------------------------------- gifts

  private armour(): void {
    const { playerDamage: difficulty } = this.m.world.director;
    applyPlating(this.m.player, this.run, { difficulty, bite: this.bite });
  }

  private onKill(entity: Entity): void {
    const { run, m } = this;
    if (run.scoreKill(entity.kind) === 0) return;
    const { parts } = m.player;
    const capacity = parts.shieldSpec?.capacity ?? 0;
    const siphon = SIPHON * run.count('siphon');
    if (siphon > 0 && parts.isShieldUp) {
      parts.shield = Math.max(parts.shield, Math.min(capacity, parts.shield + siphon));
    }
  }

  private useReflexes(): void {
    if (this.run.count('reflexes') === 0 || !this.hasReflexes) return;
    this.hasReflexes = false;
    this.clock.reflexes = REFLEX_SECONDS;
    this.m.say('scout', t('Phản xạ Ace! Thoát ra đi!', 'Ace reflexes! Get out of there!'), 3);
  }

  /** Friends who had to turn home come back for the next wave. */
  private callWings(): void {
    const { m, run, wings } = this;
    const { world, player } = m;
    const wanted = run.count('wingman');
    for (let i = 0; i < wanted; i++) {
      const old = wings[i];
      if (old?.isAlive && !old.isLeaving) continue;
      const pilot = new Wingman(i === 0 ? 'player_vanguard' : 'player_gunship', i);
      pilot.order = { kind: 'attack', target: () => this.nearestFoe(pilot) ?? player };
      const at = m.around(-260, i === 0 ? 120 : -120, 60);
      wings[i] = sendWingman(world, pilot, at, player.position.subtract(at));
      m.mark(pilot, 'ally', i === 0 ? t('Riley', 'Riley') : null);
    }
  }

  private nearestFoe(pilot: Wingman): Entity | null {
    let best: Entity | null = null;
    let nearest = Infinity;
    for (const entity of this.m.world.entities) {
      if (entity.faction !== 'alien' || !entity.isAlive || entity.isUntouchable) continue;
      const gap = Vector3.Distance(entity.position, pilot.position) - entity.boundingRadius;
      if (gap >= nearest) continue;
      nearest = gap;
      best = entity;
    }
    return best;
  }

  // ------------------------------------------------------------------------------- display

  private show(title: Text, progress: (() => number) | null, detail?: Text): void {
    this.title = title;
    this.progress = progress;
    this.shownScore = detail ? Infinity : -1;
    if (detail) this.m.goal(title, detail, progress);
    else this.showScore();
  }

  /** Whoever strays from the arena sees the way back: foes stay there, and so do the stations. */
  private showWayBack(): void {
    const { m } = this;
    const distance = m.distanceTo(Vector3.Zero());
    if (this.wayBack && distance < STRAYED.back) {
      m.unmark(this.wayBack);
      this.wayBack = null;
    } else if (!this.wayBack && distance > STRAYED.from) {
      const label = t('Về lại chiến trường', 'Back to the arena');
      this.wayBack = m.mark(Vector3.Zero(), 'objective', label, 'fly');
    }
  }

  /** The score under the title, written anew only when it has changed. */
  private showScore(): void {
    const { run, m } = this;
    if (this.shownScore === Infinity || this.shownScore === run.score) return;
    this.shownScore = run.score;
    const streak = run.multiplier > 1 ? `   ×${run.multiplier.toFixed(1)}` : '';
    m.goal(
      this.title,
      t(
        `${run.score.toLocaleString('vi-VN')} điểm${streak}`,
        `${run.score.toLocaleString('en-GB')} points${streak}`,
      ),
      this.progress,
    );
  }
}

/** "Bombers and Interceptors!" */
function describe(kinds: readonly FoeKind[]): Text {
  const list = (language: 'vi' | 'en', and: string): string =>
    kinds.map((kind) => FOE_NAMES[kind][language]).join(and);
  const upper = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
  return t(`${upper(list('vi', ' và '))} đang tới!`, `${upper(list('en', ' and '))} incoming!`);
}

function turn(yaw: number): Quaternion {
  return Quaternion.RotationAxis(Vector3.UpReadOnly, yaw);
}
