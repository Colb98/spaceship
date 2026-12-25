import { Rng } from '@/core/Rng';

/** Waves between two jumps to another star system. The last of them is a boss. */
export const WAVES_PER_SECTOR = 5;

export type FoeKind =
  | 'drones'
  | 'interceptors'
  | 'leeches'
  | 'phantoms'
  | 'bombers'
  | 'lancers'
  | 'minelayers'
  | 'stormcallers'
  | 'blinkers'
  | 'frigate'
  | 'aces';

export type SectorHazard = 'solarStorm' | 'thunder' | 'fog' | 'tides' | 'wells';

export type BossKind =
  | 'broodmother'
  | 'leviathan'
  | 'forgeTitan'
  | 'prismWarden'
  | 'tempestTwins'
  | 'riftweaver'
  | 'revenant'
  | 'bastion';

/** What makes a boss different from the one of the campaign. */
export type BossModifier = 'armoured' | 'swift' | 'escorted' | 'torn';

export interface FoeSpec {
  /** Threat of one unit, in points of the budget of a wave. */
  cost: number;
  /** Ships that come as one unit: a swarm, a pair. */
  ships: number;
  /** First wave in which they may appear. */
  from: number;
  /** Units of this kind in one group at most. */
  most: number;
  /** Red warnings that one unit keeps on screen. Nobody can read more than a few at a time. */
  reds: number;
  /** Score for each ship. */
  score: number;
  /** Kinds of its entities, for the models to load. */
  entities: readonly string[];
}

export const FOES: Readonly<Record<FoeKind, FoeSpec>> = {
  drones: {
    cost: 5,
    ships: 6,
    from: 1,
    most: 2,
    reds: 0,
    score: 15,
    entities: ['alien_drone'],
  },
  interceptors: {
    cost: 4,
    ships: 1,
    from: 1,
    most: 4,
    reds: 0,
    score: 60,
    entities: ['alien_interceptor'],
  },
  leeches: {
    cost: 5,
    ships: 3,
    from: 3,
    most: 2,
    reds: 0,
    score: 30,
    entities: ['alien_leech'],
  },
  phantoms: {
    cost: 6,
    ships: 1,
    from: 3,
    most: 3,
    reds: 1,
    score: 90,
    entities: ['alien_phantom'],
  },
  bombers: {
    cost: 6,
    ships: 1,
    from: 4,
    most: 3,
    reds: 1,
    score: 90,
    entities: ['alien_bomber'],
  },
  lancers: {
    cost: 6,
    ships: 1,
    from: 6,
    most: 3,
    reds: 1,
    score: 90,
    entities: ['alien_lancer'],
  },
  minelayers: {
    cost: 7,
    ships: 1,
    from: 6,
    most: 2,
    reds: 1,
    score: 100,
    entities: ['alien_minelayer', 'alien_mine'],
  },
  stormcallers: {
    cost: 11,
    ships: 2,
    from: 7,
    most: 1,
    reds: 1,
    score: 100,
    entities: ['alien_stormcaller'],
  },
  blinkers: {
    cost: 7,
    ships: 1,
    from: 8,
    most: 3,
    reds: 0,
    score: 100,
    entities: ['alien_blinker'],
  },
  frigate: {
    cost: 17,
    ships: 1,
    from: 9,
    most: 1,
    reds: 1,
    score: 320,
    entities: ['alien_frigate'],
  },
  aces: {
    cost: 14,
    ships: 1,
    from: 12,
    most: 2,
    reds: 1,
    score: 260,
    entities: ['alien_ace'],
  },
};
export const FOE_KINDS = Object.keys(FOES) as FoeKind[];

/** Kinds that complete each other: one that sets the task, one that keeps the pilot from it. */
interface Pairing {
  lead: FoeKind;
  support: FoeKind | null;
  weight: number;
}

export const PAIRINGS: readonly Pairing[] = [
  { lead: 'drones', support: 'interceptors', weight: 3 },
  { lead: 'interceptors', support: 'drones', weight: 2 },
  // Somebody clings to the hull while others shoot: roll at the right moment.
  { lead: 'leeches', support: 'interceptors', weight: 2 },
  { lead: 'phantoms', support: 'interceptors', weight: 2 },
  // Slow and dangerous, with fighters around them.
  { lead: 'bombers', support: 'interceptors', weight: 3 },
  { lead: 'bombers', support: 'drones', weight: 2 },
  // Snipers behind a swarm: break through, do not hide.
  { lead: 'lancers', support: 'drones', weight: 3 },
  { lead: 'minelayers', support: 'interceptors', weight: 2 },
  { lead: 'stormcallers', support: 'drones', weight: 3 },
  { lead: 'stormcallers', support: 'blinkers', weight: 1 },
  { lead: 'blinkers', support: 'lancers', weight: 2 },
  { lead: 'blinkers', support: 'drones', weight: 2 },
  { lead: 'frigate', support: 'drones', weight: 3 },
  { lead: 'frigate', support: 'phantoms', weight: 1 },
  // Aces fight for themselves.
  { lead: 'aces', support: null, weight: 3 },
  { lead: 'aces', support: 'drones', weight: 2 },
];

/** Foes that a hazard would make unfair, or that it would make harmless. */
export const HAZARD_BANS: Readonly<Record<SectorHazard, readonly FoeKind[]>> = {
  // The way to the shadow must not be mined, and snipers would have a shooting gallery there.
  solarStorm: ['minelayers', 'lancers'],
  // Lightning on top of lightning is noise.
  thunder: ['stormcallers'],
  // Nobody can dodge a sniper out of the fog, or find who is cloaked in it.
  fog: ['lancers', 'phantoms'],
  // Whoever is dragged along cannot steer round mines.
  tides: ['minelayers', 'leeches'],
  wells: ['minelayers'],
};

export interface FoeCount {
  kind: FoeKind;
  units: number;
}

/** Ships that arrive together. The next group comes when most of this one is gone. */
export interface FoeGroup {
  foes: readonly FoeCount[];
}

export interface WavePlan {
  /** From 1, counted over the whole run. */
  wave: number;
  groups: readonly FoeGroup[];
  hazard: SectorHazard | null;
  /** Factor on the damage foes can take. */
  vigour: number;
  /** Factor on the damage the ship takes. */
  bite: number;
}

export interface BossPlan {
  wave: number;
  kind: BossKind;
  modifiers: readonly BossModifier[];
  /** Factor on the damage it can take, compared with the campaign. */
  vigour: number;
}

export interface SectorPlan {
  /** From 0. */
  index: number;
  /** Star system, as the number of its chapter. */
  chapter: number;
  hazard: SectorHazard;
  waves: readonly WavePlan[];
  boss: BossPlan;
}

/** Ships in one group at most: more than that nobody can keep an eye on. */
export const MAX_GROUP_SHIPS = 13;
/** Red warnings of one group at most. */
export const MAX_GROUP_REDS = 3;
const MAX_GROUPS = 4;
const MODIFIERS: readonly BossModifier[] = ['armoured', 'swift', 'escorted', 'torn'];
/** In the order in which they may first appear: the later ones ask for more. */
export const BOSSES: readonly BossKind[] = [
  'broodmother',
  'leviathan',
  'prismWarden',
  'forgeTitan',
  'revenant',
  'riftweaver',
  'tempestTwins',
  'bastion',
];
const HAZARDS: readonly SectorHazard[] = ['wells', 'thunder', 'solarStorm', 'tides', 'fog'];
const CHAPTERS = 10;

/** Threat a wave may bring, in points. Grows a little faster than the wave number. */
export function budgetOf(wave: number): number {
  return 9 + 2.7 * wave + 0.04 * wave * wave;
}

/** Threat of a group. */
export function threatOf(group: FoeGroup): number {
  return group.foes.reduce((sum, { kind, units }) => sum + FOES[kind].cost * units, 0);
}

/** How hard a wave presses, all in all: what comes, what it withstands, and how it hits. */
export function pressureOf(plan: WavePlan): number {
  const threat = plan.groups.reduce((sum, group) => sum + threatOf(group), 0);
  return threat * plan.vigour * plan.bite;
}

export function shipsOf(group: FoeGroup): number {
  return group.foes.reduce((sum, { kind, units }) => sum + FOES[kind].ships * units, 0);
}

export function redsOf(group: FoeGroup): number {
  return group.foes.reduce((sum, { kind, units }) => sum + FOES[kind].reds * units, 0);
}

export function vigourOf(wave: number): number {
  return 1 + 0.02 * (wave - 1);
}

/** Factor on the damage the ship takes: late waves are meant to be deadly rather than long. */
export function biteOf(wave: number): number {
  return 1 + 0.03 * Math.max(0, wave - 4);
}

/** Seconds of a fight after which wave and boss begin to tire, and in which they lose heart. */
const FRESH = { wave: 100, boss: 330 } as const;
const TIRING = { wave: 45, boss: 110 } as const;

/**
 * Factor on the damage foes take after so many seconds. Nobody holds out for ever: this is why
 * every wave comes to an end, whatever the ship is armed with.
 */
export function wearinessOf(kind: 'wave' | 'boss', seconds: number): number {
  return 1 + Math.max(0, seconds - FRESH[kind]) / TIRING[kind];
}

/** Everything that happens between two jumps. The same seed always gives the same sector. */
export function planSector(seed: string, index: number): SectorPlan {
  const rng = new Rng(`endless/${seed}/${String(index)}`);
  const hazard = turnFrom(seed, 'hazards', HAZARDS, index);
  const first = index * WAVES_PER_SECTOR + 1;
  const waves = Array.from({ length: WAVES_PER_SECTOR - 1 }, (_, i) =>
    // The place shows its teeth only after the first break.
    planWave(rng.fork(`wave-${String(i)}`), first + i, i >= 2 ? hazard : null),
  );
  return {
    index,
    chapter: turnFrom(
      seed,
      'systems',
      Array.from({ length: CHAPTERS }, (_, i) => i + 1),
      index,
    ),
    hazard,
    waves,
    boss: planBoss(seed, rng.fork('boss'), index),
  };
}

/** Fills the budget of a wave with groups that make sense, one after the other. */
export function planWave(rng: Rng, wave: number, hazard: SectorHazard | null): WavePlan {
  const banned = hazard ? HAZARD_BANS[hazard] : [];
  const isAllowed = (kind: FoeKind): boolean => FOES[kind].from <= wave && !banned.includes(kind);
  const pairings = PAIRINGS.filter(
    ({ lead, support }) => isAllowed(lead) && (support === null || isAllowed(support)),
  );
  const budget = budgetOf(wave);
  const count = Math.min(MAX_GROUPS, Math.max(1, Math.round(budget / 24)));
  const groups: FoeGroup[] = [];
  const used = new Set<FoeKind>();
  let left = budget;
  for (let i = 0; i < count; i++) {
    // Something new in each group, as long as there is something new.
    const fresh = pairings.filter(({ lead }) => !used.has(lead));
    const pairing = rng.weighted(
      (fresh.length > 0 ? fresh : pairings).map((entry) => [entry, entry.weight] as const),
    );
    used.add(pairing.lead);
    const group = fillGroup(pairing, left / (count - i));
    left -= threatOf(group);
    groups.push(group);
  }
  // There is a limit to the ships a pilot can watch. What the budget has left when it is reached
  // goes into the ships that do come, so that a later wave always presses harder.
  const surplus = Math.sqrt(budget / (budget - left));
  return {
    wave,
    groups,
    hazard,
    vigour: vigourOf(wave) * surplus,
    bite: biteOf(wave) * surplus,
  };
}

function fillGroup({ lead, support }: Pairing, budget: number): FoeGroup {
  const foes = new Map<FoeKind, number>([[lead, 1]]);
  const asGroup = (): FoeGroup => ({
    foes: [...foes].map(([kind, units]) => ({ kind, units })),
  });
  const canTake = (kind: FoeKind): boolean => {
    const units = foes.get(kind) ?? 0;
    const group = asGroup();
    return (
      units < FOES[kind].most &&
      threatOf(group) + FOES[kind].cost <= budget + 2 &&
      shipsOf(group) + FOES[kind].ships <= MAX_GROUP_SHIPS &&
      redsOf(group) + FOES[kind].reds <= MAX_GROUP_REDS
    );
  };
  // One and one in turn, so that neither side of the pair is missing.
  for (let isOpen = true; isOpen;) {
    isOpen = false;
    for (const kind of support ? [support, lead] : [lead]) {
      if (!canTake(kind)) continue;
      foes.set(kind, (foes.get(kind) ?? 0) + 1);
      isOpen = true;
    }
  }
  return asGroup();
}

function planBoss(seed: string, rng: Rng, index: number): BossPlan {
  const kind = bossAt(seed, index);
  const modifiers: BossModifier[] = [];
  const free = MODIFIERS.filter(
    // The twins keep a clock of their own, and the mother brings an escort anyway.
    (modifier) =>
      !(modifier === 'swift' && kind === 'tempestTwins') &&
      !(modifier === 'escorted' && kind === 'broodmother'),
  );
  for (let i = 0; i < Math.min(1 + Math.floor(index / 2), 3); i++) {
    const options = free.filter((modifier) => !modifiers.includes(modifier));
    if (options.length > 0) modifiers.push(rng.pick(options));
  }
  return {
    wave: (index + 1) * WAVES_PER_SECTOR,
    kind,
    modifiers,
    vigour: 0.6 + 0.12 * index,
  };
}

/** Bosses in an order of their own for every run, and never the same one twice in a row. */
function bossAt(seed: string, index: number): BossKind {
  const rng = new Rng(`endless/${seed}/bosses`);
  let previous: BossKind | null = null;
  let kind: BossKind = 'broodmother';
  for (let i = 0; i <= index; i++) {
    // The first rounds draw from the easier end; after that any of them may come.
    const pool = i < 3 ? BOSSES.slice(0, 3 + i) : BOSSES;
    kind = rng.pick(pool.filter((entry) => entry !== previous));
    previous = kind;
  }
  return kind;
}

/** Goes through all items in a random order before one comes back. */
function turnFrom<T>(seed: string, label: string, items: readonly T[], index: number): T {
  const round = Math.floor(index / items.length);
  const rng = new Rng(`endless/${seed}/${label}/${String(round)}`);
  const order = [...items];
  for (let i = order.length - 1; i > 0; i--) {
    const k = rng.int(0, i);
    [order[i], order[k]] = [order[k] as T, order[i] as T];
  }
  return order[index % order.length] as T;
}
