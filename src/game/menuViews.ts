import type { Text } from '@/contracts/text';
import {
  CHAPTER_COUNT,
  CHAPTERS,
  finishedChapters,
  isChapterFinished,
  isFinished,
  isUnlocked,
  MISSIONS_PER_CHAPTER,
  upgradeCap,
} from '@/campaign/campaign';
import type { EndlessOutcome } from '@/campaign/endless';
import type { SaveData } from '@/campaign/save';
import { isEndlessOpen } from '@/campaign/endless';
import { ABILITY_IDS, chapterOf, hasAffordable, isForSale, priceOf } from '@/campaign/shop';
import { ABILITIES } from '@/gameplay/abilities';
import { BOONS } from '@/gameplay/endless/boons';
import type { EndlessRun } from '@/gameplay/endless/EndlessRun';
import type { MissionDef, MissionKind } from '@/gameplay/Mission';
import {
  AMMO_IDS,
  buildLoadout,
  CHAPTER_UNLOCKS,
  HULL_DEFS,
  HULLS,
  LEVEL_OPENS_AFTER,
  MAX_LEVEL,
  PRIMARY_IDS,
  SECONDARY_IDS,
  UPGRADE_IDS,
  upgradePrice,
} from '@/gameplay/progression';
import type { Hangar, HullId, UpgradeId } from '@/gameplay/progression';
import { PLAYER_WEAPONS } from '@/gameplay/weapons';
import type { WeaponDef } from '@/gameplay/weapons';
import type {
  BriefingView,
  ColourOption,
  EndlessOverView,
  EndlessView,
  LoadoutView,
  MissionType,
  MissionView,
  Ownership,
  ShopItem,
  StarMapView,
  Stat,
  SystemView,
  Unlock,
  UpgradeView,
  WorkshopView,
} from '@/ui';

import { ENTITY_NAMES } from './names';
import { NEONS, PAINTS } from './liveries';

/** Text keys of the ten star systems, by chapter. */
export const SYSTEM_IDS = [
  'heliosReach',
  'cryoVeil',
  'emberForge',
  'verdantMaw',
  'prismExpanse',
  'ironGraveyard',
  'tempestCrown',
  'binaryRift',
  'citadelLine',
  'nullCrown',
] as const;

export function systemId(chapter: number): string {
  return SYSTEM_IDS[chapter - 1] ?? SYSTEM_IDS[0];
}

const MISSION_TYPES: Readonly<Record<MissionKind, MissionType>> = {
  patrol: 'patrol',
  race: 'chase',
  defend: 'defend',
  escort: 'escort',
  assault: 'assault',
  recon: 'scan',
  rescue: 'rescue',
  sabotage: 'sabotage',
  boss: 'boss',
};

export const STAR_GOALS: readonly [Text, Text, Text] = [
  { vi: 'Hoàn thành ải', en: 'Finish the mission' },
  { vi: 'Không bộ phận nào bị hỏng', en: 'Lose no part of the ship' },
  { vi: 'Đạt mục tiêu phụ', en: 'Reach the bonus objective' },
];

export function missionView(save: SaveData, chapter: number, number: number): MissionView {
  const id = `${String(chapter)}-${String(number)}`;
  const def = CHAPTERS[chapter]?.[number - 1];
  return {
    id,
    type: number === MISSIONS_PER_CHAPTER ? 'boss' : def ? MISSION_TYPES[def.kind] : 'patrol',
    // Chapters that are not in this build stay closed however far the player got.
    progress: isFinished(save, id) ? 'done' : def && isUnlocked(save, id) ? 'open' : 'locked',
    stars: save.stars[id] ?? 0,
    bestSeconds: save.times[id] ?? null,
  };
}

/** The kind of thing that an id of the workshop stands for. */
export function unlockOf(id: string): Unlock {
  const isIn = (ids: readonly string[]): boolean => ids.includes(id);
  const kind = isIn(HULLS)
    ? 'hull'
    : isIn(AMMO_IDS)
      ? 'ammo'
      : isIn(PRIMARY_IDS) || isIn(SECONDARY_IDS)
        ? 'weapon'
        : 'ability';
  return { kind, id };
}

/** Everything that comes with the fall of the boss of a chapter. */
export function unlocksOf(chapter: number): Unlock[] {
  const unlocks = (CHAPTER_UNLOCKS[chapter] ?? []).map(unlockOf);
  if (LEVEL_OPENS_AFTER[MAX_LEVEL] === chapter) {
    unlocks.push({ kind: 'level', id: String(MAX_LEVEL) });
  }
  if (chapter === CHAPTER_COUNT) unlocks.push({ kind: 'mode', id: 'endless' });
  return unlocks;
}

export function starMapView(save: SaveData, selectedChapter?: number): StarMapView {
  const systems: SystemView[] = SYSTEM_IDS.map((id, index) => {
    const chapter = index + 1;
    const missions = Array.from({ length: MISSIONS_PER_CHAPTER }, (_, i) =>
      missionView(save, chapter, i + 1),
    );
    const progress = isChapterFinished(save, chapter)
      ? 'done'
      : missions.some((mission) => mission.progress !== 'locked')
        ? 'open'
        : 'locked';
    return {
      chapter,
      id,
      progress,
      missions,
      isBossKnown: missions.at(-1)?.progress !== 'locked',
      unlocks: unlocksOf(chapter),
    };
  });
  const finished = finishedChapters(save);
  return {
    scrap: save.hangar.scrap,
    cores: save.hangar.cores,
    keyShards: Math.min(9, finished),
    systems,
    canBuy: hasAffordable(save),
    selectedChapter: selectedChapter ?? Math.min(CHAPTER_COUNT, finished + 1),
    endless: isEndlessOpen(save) ? save.endless : null,
  };
}

/** The mission to go on with: the first open one that is not finished yet. */
export function nextMission(save: SaveData): MissionDef | null {
  for (const missions of Object.values(CHAPTERS)) {
    const open = missions.find((def) => !isFinished(save, def.id) && isUnlocked(save, def.id));
    if (open) return open;
  }
  return null;
}

/** Before a run of the endless mode; `chapter` is the star system of its first jump. */
export function endlessView(save: SaveData, chapter: number): EndlessView {
  return {
    systemId: systemId(chapter),
    ...save.endless,
    loadout: loadoutView(save.hangar),
  };
}

/** After a run: what it was worth, and the gifts it was flown with. */
export function endlessOverView(
  run: EndlessRun,
  outcome: EndlessOutcome,
  chapter: number,
): EndlessOverView {
  const taken = [...new Set(run.boons)];
  return {
    systemId: systemId(chapter),
    ...outcome,
    boons: taken.map((id) => ({
      name: BOONS[id].name,
      glyph: BOONS[id].glyph,
      count: run.count(id),
    })),
  };
}

export function loadoutView(hangar: Hangar): LoadoutView {
  return {
    hull: hangar.hull,
    primary: hangar.primary,
    secondary: hangar.secondary,
    ammo: hangar.ammo,
    abilities: [hangar.abilities[0] ?? null, hangar.abilities[1] ?? null],
  };
}

export function briefingView(save: SaveData, def: MissionDef): BriefingView {
  const number = Number(def.id.split('-')[1]);
  const known = new Set<string>();
  for (const missions of Object.values(CHAPTERS)) {
    for (const earlier of missions) {
      if (earlier === def) break;
      if (earlier.chapter <= def.chapter) for (const kind of earlier.threats) known.add(kind);
    }
  }
  return {
    mission: missionView(save, def.chapter, number),
    systemId: systemId(def.chapter),
    chapter: def.chapter,
    speaker: 'commander',
    story: def.briefing,
    objective: def.goal,
    bonus: def.bonus,
    // Walls are in the list for their models, but they are nothing to be warned of.
    threats: def.threats.flatMap((kind) => {
      const name = ENTITY_NAMES[kind];
      return name ? [{ name, isNew: !known.has(kind) }] : [];
    }),
    stations: {
      fuel: def.stations.some(({ service }) => service === 'fuel'),
      repair: def.stations.some(({ service }) => service === 'repair'),
    },
    starGoals: STAR_GOALS,
    reward: { scrap: def.reward, cores: def.kind === 'boss' ? 3 : 0 },
    loadout: loadoutView(save.hangar),
  };
}

// Workshop ------------------------------------------------------------------------------------

const share = (value: number, best: number): number => Math.min(1, value / best);

function compare(own: readonly Stat[], fitted: readonly Stat[], isFitted: boolean): Stat[] {
  if (isFitted) return [...own];
  return own.map((stat) => {
    const current = fitted.find(({ id }) => id === stat.id)?.value;
    return current === undefined ? stat : { ...stat, current };
  });
}

function hullStats(id: HullId): Stat[] {
  const hull = HULL_DEFS[id];
  return [
    { id: 'speed', value: hull.speed * 0.8 },
    { id: 'agility', value: hull.turn * 0.8 },
    { id: 'armour', value: hull.toughness * 0.55 },
    { id: 'shield', value: hull.shield * 0.55 },
    { id: 'firepower', value: hull.damage * 0.65 },
  ];
}

function primaryStats(weapon: WeaponDef): Stat[] {
  return [
    // Square roots: the lance hits twenty times as hard as the rail, a plain bar would hide that.
    { id: 'damage', value: Math.sqrt(share(weapon.damage * weapon.pellets, 60)) },
    { id: 'rate', value: Math.sqrt(share(1 / weapon.interval, 30)) },
    { id: 'range', value: share(weapon.speed * weapon.life, 1950) },
    { id: 'cooling', value: 1 - share(weapon.heat / weapon.interval, 0.36) * 0.8 },
  ];
}

function secondaryStats(weapon: WeaponDef): Stat[] {
  return [
    { id: 'damage', value: Math.sqrt(share(weapon.damage * weapon.pellets, 430)) },
    { id: 'blast', value: share(weapon.blastRadius, 92) },
    { id: 'stock', value: share(weapon.magazine ?? 0, 16) },
  ];
}

const AMMO_POWER: Readonly<Record<string, number>> = {
  standard: 0.5,
  thermal: 0.65,
  piercing: 0.66,
  arc: 0.7,
  ion: 0.45,
};

export function workshopView(save: SaveData): WorkshopView {
  const { hangar } = save;
  const ownership = (id: string, isFitted: boolean, slot?: 0 | 1): Ownership => {
    if (isFitted) return slot === undefined ? { kind: 'equipped' } : { kind: 'equipped', slot };
    if (hangar.owned.includes(id)) return { kind: 'owned' };
    if (isForSale(save, id)) return { kind: 'forSale', price: priceOf(id) };
    return { kind: 'locked', systemId: systemId(chapterOf(id)) };
  };
  const list = <T extends string>(
    ids: readonly T[],
    fitted: T,
    statsOf: (id: T) => Stat[],
  ): ShopItem[] =>
    ids.map((id) => ({
      id,
      ownership: ownership(id, id === fitted),
      stats: compare(statsOf(id), statsOf(fitted), id === fitted),
    }));
  const colours = (
    options: Readonly<Record<string, { css: string }>>,
    fitted: string,
  ): ColourOption[] =>
    Object.entries(options).map(([id, { css }]): ColourOption => ({
      id,
      colour: css,
      ownership: ownership(id, id === fitted),
    }));

  return {
    scrap: hangar.scrap,
    cores: hangar.cores,
    loadout: loadoutView(hangar),
    hulls: list(HULLS, hangar.hull, hullStats),
    upgrades: UPGRADE_IDS.map((id) => upgradeView(save, id)),
    primaries: list(PRIMARY_IDS, hangar.primary, (id) => primaryStats(PLAYER_WEAPONS[id])),
    secondaries: list(SECONDARY_IDS, hangar.secondary, (id) => secondaryStats(PLAYER_WEAPONS[id])),
    ammo: list(AMMO_IDS, hangar.ammo, (id) => [{ id: 'damage', value: AMMO_POWER[id] ?? 0.5 }]),
    abilities: ABILITY_IDS.map((id) => {
      const slot = hangar.abilities.indexOf(id);
      const { duration, cooldown } = ABILITIES[id];
      return {
        id,
        ownership: ownership(id, slot >= 0, slot === 1 ? 1 : 0),
        stats: [
          { id: 'duration', value: share(id === 'emp' ? 3.4 : duration, 18) },
          { id: 'recharge', value: share(20, cooldown) },
        ],
      };
    }),
    paints: colours(PAINTS, hangar.paint),
    neons: colours(NEONS, hangar.neon),
  };
}

function upgradeView(save: SaveData, id: UpgradeId): UpgradeView {
  const { hangar } = save;
  const level = hangar.upgrades[id];
  const cap = upgradeCap(save);
  const now = upgradeStats(hangar, id, level);
  const next =
    level >= MAX_LEVEL
      ? null
      : level >= cap
        ? { lockedBySystemId: systemId(LEVEL_OPENS_AFTER[cap + 1] ?? CHAPTER_COUNT) }
        : upgradePrice(level);
  const after = level >= MAX_LEVEL ? now : upgradeStats(hangar, id, level + 1);
  return {
    id,
    level,
    maxLevel: MAX_LEVEL,
    next,
    stats:
      level >= MAX_LEVEL
        ? now
        : after.map((stat, i) => ({ ...stat, current: now[i]?.value ?? stat.value })),
  };
}

/** What a part does at a level, measured on the ship as it is fitted now. */
function upgradeStats(hangar: Hangar, id: UpgradeId, level: number): Stat[] {
  const loadout = buildLoadout({ ...hangar, upgrades: { ...hangar.upgrades, [id]: level } }, 1);
  const { flight, parts, shield, primary } = loadout;
  const armour = parts.reduce((sum, { toughness }) => sum + toughness, 0);
  switch (id) {
    case 'engine':
      return [
        { id: 'speed', value: share(flight.maxSpeed, 200) },
        { id: 'boost', value: share(flight.boostSpeed, 460) },
        { id: 'fuel', value: share(1 / flight.boostBurn, 0.32) },
      ];
    case 'wings':
      return [
        { id: 'agility', value: share(flight.turnRate, 2.7) },
        { id: 'recharge', value: share(1 / flight.dodgeCooldown, 1.05) },
      ];
    case 'hull':
      return [{ id: 'armour', value: share(armour, 1700) }];
    case 'cockpit':
      return [{ id: 'lockOn', value: share(1 / loadout.lockSeconds, 1.9) }];
    case 'reactor':
      return [
        { id: 'shield', value: share(shield.capacity, 170) },
        {
          id: 'firepower',
          value: share(primary.damage / PLAYER_WEAPONS[hangar.primary].damage, 2.4),
        },
        { id: 'cooling', value: share(PLAYER_WEAPONS[hangar.primary].heat / primary.heat, 1.35) },
      ];
  }
}
