import { PartState } from '@/contracts/parts';

import type {
  BriefingView,
  CreditsView,
  GameOverView,
  LoadoutView,
  MissionType,
  PauseView,
  Progress,
  ResultView,
  StarMapView,
  TitleView,
  WorkshopView,
} from '../viewModels';

/* Data for the test page of the interface: a campaign in the middle of chapter 3. */

const SYSTEMS: readonly { id: string; missions: readonly MissionType[] }[] = [
  { id: 'heliosReach', missions: ['patrol', 'chase', 'defend', 'assault'] },
  { id: 'cryoVeil', missions: ['scan', 'rescue', 'hunt', 'sabotage'] },
  { id: 'emberForge', missions: ['escort', 'assault', 'sabotage', 'outrun'] },
  { id: 'verdantMaw', missions: ['mines', 'salvage', 'defend', 'tunnel'] },
  { id: 'prismExpanse', missions: ['tunnel', 'hunt', 'scan', 'assault'] },
  { id: 'ironGraveyard', missions: ['tunnel', 'salvage', 'outrun', 'dock'] },
  { id: 'tempestCrown', missions: ['outrun', 'defend', 'hunt', 'sabotage'] },
  { id: 'binaryRift', missions: ['gate', 'assault', 'gate', 'chase'] },
  { id: 'citadelLine', missions: ['tunnel', 'sabotage', 'escort', 'assault'] },
  { id: 'nullCrown', missions: ['outrun', 'hunt', 'rescue', 'sabotage'] },
];
const OPEN_CHAPTER = 3;
const OPEN_MISSION = 2;
const STARS = [3, 2, 3, 1, 2, 3, 3, 2, 2, 3, 2];

export const fakeTitle: TitleView = {
  continueMission: { systemId: 'emberForge', chapter: 3, missionId: '3-2' },
  isEndlessOpen: false,
  version: '0.1.0',
};

/** `chapter` is the system shown first. */
export function createFakeStarMap(chapter = OPEN_CHAPTER): StarMapView {
  let star = 0;
  return {
    scrap: 1240,
    cores: 3,
    keyShards: OPEN_CHAPTER - 1,
    selectedChapter: chapter,
    systems: SYSTEMS.map((system, index) => {
      const number = index + 1;
      const types: MissionType[] = [...system.missions, 'boss'];
      const missions = types.map((type, i) => {
        const isDone = number < OPEN_CHAPTER || (number === OPEN_CHAPTER && i + 1 < OPEN_MISSION);
        const isOpen = number === OPEN_CHAPTER && i + 1 === OPEN_MISSION;
        const progress: Progress = isDone ? 'done' : isOpen ? 'open' : 'locked';
        return {
          id: `${String(number)}-${String(i + 1)}`,
          type,
          progress,
          stars: isDone ? (STARS[star++ % STARS.length] ?? 1) : 0,
          bestSeconds: isDone ? 180 + ((star * 53) % 240) : null,
        };
      });
      const progress: Progress =
        number < OPEN_CHAPTER ? 'done' : number === OPEN_CHAPTER ? 'open' : 'locked';
      return {
        chapter: number,
        id: system.id,
        progress,
        missions,
        isBossKnown: number < OPEN_CHAPTER,
        unlocks: [
          { kind: 'weapon', id: 'beamLaser' },
          { kind: 'ammo', id: 'piercing' },
        ],
      };
    }),
  };
}

export const fakeLoadout: LoadoutView = {
  hull: 'interceptor',
  primary: 'pulseCannon',
  secondary: 'homingMissile',
  ammo: 'standard',
  abilities: ['emp', 'shieldBurst'],
};

export const fakeBriefing: BriefingView = {
  mission: { id: '3-2', type: 'assault', progress: 'open', stars: 0 },
  systemId: 'emberForge',
  chapter: 3,
  speaker: 'commander',
  story: {
    vi: 'Một đoàn Bomber đang bay thẳng tới hai trạm của ta quanh Ember Forge. Chúng nặng và chậm, nhưng chỉ cần một chiếc lọt qua là mất trạm. Bão mặt trời ập tới mỗi phút một lần: nấp sau những khối đá lớn rồi hãy đánh.',
    en: 'A wing of Bombers is heading straight for our two stations around Ember Forge. They are heavy and slow, but one that gets through costs us a station. A solar storm hits every minute: take cover behind the big rocks, then strike.',
  },
  objective: {
    vi: 'Hạ cả 6 chiếc Bomber trước khi chúng tới trạm',
    en: 'Destroy all 6 Bombers before they reach the stations',
  },
  bonus: {
    vi: 'Không để trạm sửa chữa trúng quả bom nào',
    en: 'Keep every bomb off the repair station',
  },
  threats: [
    { name: 'Drone', isNew: false },
    { name: 'Interceptor', isNew: false },
    { name: 'Bomber', isNew: true },
  ],
  stations: { fuel: true, repair: true },
  starGoals: [
    { vi: 'Hoàn thành ải', en: 'Finish the mission' },
    { vi: 'Đạt mục tiêu phụ', en: 'Reach the bonus objective' },
    { vi: 'Không bộ phận nào bị hỏng', en: 'Lose no part of the ship' },
  ],
  reward: { scrap: 420, cores: 1 },
  loadout: fakeLoadout,
};

export const fakeWorkshop: WorkshopView = {
  scrap: 1240,
  cores: 3,
  loadout: fakeLoadout,
  hulls: [
    {
      id: 'interceptor',
      ownership: { kind: 'equipped' },
      stats: [
        { id: 'speed', value: 0.78 },
        { id: 'agility', value: 0.82 },
        { id: 'armour', value: 0.4 },
        { id: 'shield', value: 0.45 },
        { id: 'firepower', value: 0.48 },
      ],
    },
    {
      id: 'gunship',
      ownership: { kind: 'locked', systemId: 'verdantMaw' },
      stats: [
        { id: 'speed', value: 0.58, current: 0.78 },
        { id: 'agility', value: 0.52, current: 0.82 },
        { id: 'armour', value: 0.6, current: 0.4 },
        { id: 'shield', value: 0.5, current: 0.45 },
        { id: 'firepower', value: 0.86, current: 0.48 },
      ],
    },
    {
      id: 'vanguard',
      ownership: { kind: 'locked', systemId: 'tempestCrown' },
      stats: [
        { id: 'speed', value: 0.46, current: 0.78 },
        { id: 'agility', value: 0.44, current: 0.82 },
        { id: 'armour', value: 0.94, current: 0.4 },
        { id: 'shield', value: 0.88, current: 0.45 },
        { id: 'firepower', value: 0.6, current: 0.48 },
      ],
    },
  ],
  upgrades: [
    {
      id: 'engine',
      level: 2,
      maxLevel: 5,
      next: { scrap: 540, cores: 0 },
      stats: [
        { id: 'speed', value: 0.7, current: 0.6 },
        { id: 'boost', value: 0.64, current: 0.52 },
        { id: 'fuel', value: 0.55, current: 0.5 },
      ],
    },
    {
      id: 'wings',
      level: 1,
      maxLevel: 5,
      next: { scrap: 320, cores: 0 },
      stats: [
        { id: 'agility', value: 0.66, current: 0.56 },
        { id: 'armour', value: 0.4, current: 0.34 },
      ],
    },
    {
      id: 'hull',
      level: 3,
      maxLevel: 5,
      next: { scrap: 1450, cores: 2 },
      stats: [{ id: 'armour', value: 0.74, current: 0.62 }],
    },
    {
      id: 'cockpit',
      level: 4,
      maxLevel: 5,
      next: { lockedBySystemId: 'citadelLine' },
      stats: [
        { id: 'radar', value: 0.92, current: 0.8 },
        { id: 'lockOn', value: 0.9, current: 0.76 },
      ],
    },
    {
      id: 'reactor',
      level: 5,
      maxLevel: 5,
      next: null,
      stats: [
        { id: 'shield', value: 0.95 },
        { id: 'cooling', value: 0.9 },
      ],
    },
  ],
  primaries: [
    {
      id: 'pulseCannon',
      ownership: { kind: 'equipped' },
      stats: [
        { id: 'damage', value: 0.42 },
        { id: 'rate', value: 0.6 },
        { id: 'range', value: 0.66 },
        { id: 'cooling', value: 0.7 },
      ],
    },
    {
      id: 'gatlingRail',
      ownership: { kind: 'owned' },
      stats: [
        { id: 'damage', value: 0.26, current: 0.42 },
        { id: 'rate', value: 0.96, current: 0.6 },
        { id: 'range', value: 0.62, current: 0.66 },
        { id: 'cooling', value: 0.58, current: 0.7 },
      ],
    },
    {
      id: 'plasmaScatter',
      ownership: { kind: 'forSale', price: { scrap: 900, cores: 1 } },
      stats: [
        { id: 'damage', value: 0.78, current: 0.42 },
        { id: 'rate', value: 0.3, current: 0.6 },
        { id: 'range', value: 0.32, current: 0.66 },
        { id: 'cooling', value: 0.5, current: 0.7 },
      ],
    },
    {
      id: 'beamLaser',
      ownership: { kind: 'locked', systemId: 'prismExpanse' },
      stats: [
        { id: 'damage', value: 0.64, current: 0.42 },
        { id: 'rate', value: 1, current: 0.6 },
        { id: 'range', value: 0.74, current: 0.66 },
        { id: 'cooling', value: 0.34, current: 0.7 },
      ],
    },
    {
      id: 'riftLance',
      ownership: { kind: 'locked', systemId: 'binaryRift' },
      stats: [
        { id: 'damage', value: 0.98, current: 0.42 },
        { id: 'rate', value: 0.12, current: 0.6 },
        { id: 'range', value: 0.98, current: 0.66 },
        { id: 'cooling', value: 0.24, current: 0.7 },
      ],
    },
  ],
  secondaries: [
    {
      id: 'homingMissile',
      ownership: { kind: 'equipped' },
      stats: [
        { id: 'damage', value: 0.55 },
        { id: 'blast', value: 0.35 },
        { id: 'stock', value: 0.6 },
      ],
    },
    {
      id: 'rocketSwarm',
      ownership: { kind: 'forSale', price: { scrap: 1600, cores: 1 } },
      stats: [
        { id: 'damage', value: 0.48, current: 0.55 },
        { id: 'blast', value: 0.8, current: 0.35 },
        { id: 'stock', value: 0.45, current: 0.6 },
      ],
    },
    {
      id: 'gravityMine',
      ownership: { kind: 'locked', systemId: 'verdantMaw' },
      stats: [
        { id: 'damage', value: 0.62, current: 0.55 },
        { id: 'blast', value: 0.95, current: 0.35 },
        { id: 'stock', value: 0.3, current: 0.6 },
      ],
    },
    {
      id: 'heavyTorpedo',
      ownership: { kind: 'locked', systemId: 'ironGraveyard' },
      stats: [
        { id: 'damage', value: 1, current: 0.55 },
        { id: 'blast', value: 0.6, current: 0.35 },
        { id: 'stock', value: 0.15, current: 0.6 },
      ],
    },
  ],
  ammo: [
    { id: 'standard', ownership: { kind: 'equipped' }, stats: [{ id: 'damage', value: 0.5 }] },
    {
      id: 'thermal',
      ownership: { kind: 'forSale', price: { scrap: 700, cores: 0 } },
      stats: [{ id: 'damage', value: 0.62, current: 0.5 }],
    },
    {
      id: 'piercing',
      ownership: { kind: 'locked', systemId: 'prismExpanse' },
      stats: [{ id: 'damage', value: 0.66, current: 0.5 }],
    },
    {
      id: 'arc',
      ownership: { kind: 'locked', systemId: 'tempestCrown' },
      stats: [{ id: 'damage', value: 0.58, current: 0.5 }],
    },
    {
      id: 'ion',
      ownership: { kind: 'locked', systemId: 'binaryRift' },
      stats: [{ id: 'damage', value: 0.4, current: 0.5 }],
    },
  ],
  abilities: [
    {
      id: 'emp',
      ownership: { kind: 'equipped', slot: 0 },
      stats: [
        { id: 'duration', value: 0.4 },
        { id: 'recharge', value: 0.6 },
      ],
    },
    {
      id: 'shieldBurst',
      ownership: { kind: 'equipped', slot: 1 },
      stats: [
        { id: 'duration', value: 0.2 },
        { id: 'recharge', value: 0.5 },
      ],
    },
    {
      id: 'decoy',
      ownership: { kind: 'owned' },
      stats: [
        { id: 'duration', value: 0.7 },
        { id: 'recharge', value: 0.75 },
      ],
    },
    {
      id: 'escortDrone',
      ownership: { kind: 'locked', systemId: 'ironGraveyard' },
      stats: [
        { id: 'duration', value: 0.95 },
        { id: 'recharge', value: 0.3 },
      ],
    },
    {
      id: 'overdrive',
      ownership: { kind: 'locked', systemId: 'citadelLine' },
      stats: [
        { id: 'duration', value: 0.45 },
        { id: 'recharge', value: 0.2 },
      ],
    },
  ],
  paints: [
    { id: 'ceramic', colour: '#d9dcd8', ownership: { kind: 'equipped' } },
    { id: 'gunmetal', colour: '#4a5058', ownership: { kind: 'owned' } },
    { id: 'midnight', colour: '#1d2f52', ownership: { kind: 'forSale', price: price(150) } },
    { id: 'rust', colour: '#8a4a2a', ownership: { kind: 'forSale', price: price(150) } },
    { id: 'olive', colour: '#5d6240', ownership: { kind: 'forSale', price: price(150) } },
    { id: 'carbon', colour: '#1b1d20', ownership: { kind: 'forSale', price: price(300) } },
    { id: 'sand', colour: '#b79a6b', ownership: { kind: 'locked', systemId: 'emberForge' } },
    { id: 'crimson', colour: '#5f1622', ownership: { kind: 'locked', systemId: 'tempestCrown' } },
  ],
  neons: [
    { id: 'ice', colour: '#8fe9ff', ownership: { kind: 'equipped' } },
    { id: 'azure', colour: '#3f8bff', ownership: { kind: 'owned' } },
    { id: 'mint', colour: '#58ffc0', ownership: { kind: 'forSale', price: price(120) } },
    { id: 'amber', colour: '#ffb040', ownership: { kind: 'forSale', price: price(120) } },
    { id: 'rose', colour: '#ff9fc0', ownership: { kind: 'locked', systemId: 'binaryRift' } },
    { id: 'white', colour: '#ffffff', ownership: { kind: 'forSale', price: price(120) } },
  ],
};

const damagedParts = {
  wingL: PartState.Broken,
  wingR: PartState.Scratched,
  engineL: PartState.Intact,
  engineR: PartState.Critical,
  canopy: PartState.Scratched,
  weapons: PartState.Intact,
  hull: PartState.Broken,
};

export const fakePause: PauseView = {
  missionId: '3-2',
  objective: {
    vi: 'Hạ cả 6 chiếc Bomber trước khi chúng tới trạm',
    en: 'Destroy all 6 Bombers before they reach the stations',
  },
  detail: { vi: 'Còn 2 chiếc', en: '2 left' },
  parts: { ...damagedParts, hull: PartState.Intact, wingL: PartState.Critical },
};

export const fakeResult: ResultView = {
  mission: { id: '3-5', type: 'boss', progress: 'done', stars: 2 },
  systemId: 'emberForge',
  chapter: 3,
  seconds: 402,
  isBestTime: true,
  kills: 31,
  accuracy: 0.47,
  partsBroken: 1,
  stars: [
    { goal: { vi: 'Hạ Forge Titan', en: 'Destroy the Forge Titan' }, isEarned: true },
    {
      goal: { vi: 'Phá cả hai búa từ trường', en: 'Break both magnetic hammers' },
      isEarned: true,
    },
    {
      goal: { vi: 'Không bộ phận nào bị hỏng', en: 'Lose no part of the ship' },
      isEarned: false,
    },
  ],
  reward: { scrap: 860, cores: 4 },
  unlocks: [
    { kind: 'weapon', id: 'plasmaScatter' },
    { kind: 'ammo', id: 'thermal' },
  ],
  hasNext: true,
};

export const fakeGameOver: GameOverView = {
  missionId: '3-5',
  systemId: 'emberForge',
  cause: 'heavyAttack',
  tip: {
    vi: 'Tường kim loại nóng chảy luôn chừa một khe ở phía ngược với chiếc búa đang giơ lên.',
    en: 'The wall of molten metal always leaves a gap on the side away from the raised hammer.',
  },
  hasCheckpoint: true,
  parts: damagedParts,
};

export const fakeCredits: CreditsView = {
  sections: [
    { title: { vi: 'Thiết kế và lập trình', en: 'Design and programming' }, lines: ['Supercent'] },
    {
      title: { vi: 'Hình vẽ giao diện', en: 'Interface art' },
      lines: ['ARIA'],
    },
    {
      title: { vi: 'Công nghệ', en: 'Technology' },
      lines: ['Babylon.js, Apache License 2.0', 'Vite', 'TypeScript', 'Blender'],
    },
    {
      title: { vi: 'Phông chữ', en: 'Typeface' },
      lines: ['Saira, SIL Open Font License 1.1'],
    },
  ],
};

function price(scrap: number): { scrap: number; cores: number } {
  return { scrap, cores: 0 };
}
