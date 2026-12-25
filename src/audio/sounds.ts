/**
 * All one-shot sounds by theme. Each has one or more recordings in `assets/audio/effects/`. The
 * core is always loaded, the other themes only with the chapters that need them.
 */
const SOUNDS_OF = {
  core: [
    // Weapons
    'pulseCannon',
    'gatlingRail',
    'plasmaScatter',
    'riftLance',
    'missileLaunch',
    'torpedoLaunch',
    'mineDrop',
    'alienBolt',
    'flak',
    // Explosions and hits
    'explosionSmall',
    'explosionMedium',
    'explosionLarge',
    'explosionBoss',
    'blastElectric',
    'blastRift',
    'blastPlasma',
    'blastImpact',
    'hitMetal',
    'hitDeflected',
    'hitShield',
    'hitRock',
    'hitCrystal',
    'hitIce',
    'hitFlesh',
    'fleshBurst',
    'iceBreak',
    'playerHit',
    'partBroken',
    'crash',
    'scrape',
    'beam',
    'beamHeavy',
    // Warnings and instruments
    'warning',
    'warningLocked',
    'lockTick',
    'locked',
    'alarm',
    'shelterCall',
    'spotted',
    'clockTick',
    'overheat',
    'glitch',
    'abilityReady',
    'objective',
    'radio',
    // Ship
    'boost',
    'dodge',
    'shieldDown',
    'shieldUp',
    'shieldBurst',
    'emp',
    'decoy',
    'dronesOut',
    'overdrive',
    'warp',
    'pickup',
    'pickupKit',
    'pickupAmmo',
    'core',
    'repairStep',
    'refuel',
    'docked',
    // Bosses
    'bossPhase',
    'broodVoice',
    // Menus
    'uiHover',
    'uiClick',
    'uiConfirm',
    'uiDeny',
    'defeat',
  ],
  /** Chapter 2: fog, ice and the Leviathan. */
  ice: [
    'radarPulse',
    'radarEcho',
    'alertCall',
    'iceGrow',
    'gunFreeze',
    'gunThaw',
    'iceSpine',
    'uncloak',
    'leviathanVoice',
    'leviathanCoil',
    'leviathanBreath',
    'leviathanRush',
  ],
  /** Chapter 3: solar storms, molten metal and the Forge Titan. */
  forge: [
    'stormFront',
    'titanVoice',
    'titanStep',
    'titanVent',
    'plateHot',
    'metalPour',
    'slagThrow',
  ],
  /** Chapter 4: spores, the inside of a giant and the Mycelion. */
  living: [
    'sporeShot',
    'sporePuff',
    'serum',
    'grazerSong',
    'valveClose',
    'valveOpen',
    'cough',
    'mycelionVoice',
    'tentacleRise',
    'tentacleHit',
    'mawOpen',
    'swallow',
    'spit',
    'acid',
  ],
  /** Chapter 5: light, crystals and the Prism Warden. */
  prism: [
    'crystalShard',
    'mirrorTurn',
    'lightArrives',
    'lightCharge',
    'crystalRing',
    'crystalBurst',
    'splinters',
    'cageRise',
    'wardenVoice',
    'wardenOpen',
    'wardenClose',
    'wardenSplit',
  ],
  /** Chapter 6: the pulsar, the graveyard and the Revenant. */
  graves: [
    'pulsarPass',
    'cableHook',
    'cableLoose',
    'turbineKick',
    'stationWake',
    'charge',
    'swarmWakes',
    'revenantVoice',
    'revenantRise',
    'slash',
  ],
  /** Chapter 7: thunder, gusts and the Tempest Twins. */
  storm: [
    'stormBolt',
    'thunderNear',
    'thunderFar',
    'arc',
    'gust',
    'cloudDrink',
    'gatePass',
    'swapNotice',
    'shieldSwap',
    'twinsVoice',
    'twinRevive',
  ],
  /** Chapter 8: portals, turning gravity and the Riftweaver. */
  rift: [
    'riftBolt',
    'portalOpen',
    'portalClose',
    'portalPass',
    'blink',
    'gravityTurn',
    'anchorOpen',
    'weaverVoice',
    'weaverThread',
    'threadBeam',
    'weaverSwap',
  ],
  /** Chapter 9: domes, siege guns and the Bastion. */
  fortress: [
    'domeHit',
    'domePass',
    'domeFall',
    'alarmStep',
    'siegeFire',
    'backfire',
    'wallRise',
    'reactorVent',
    'bastionVoice',
    'hangar',
  ],
  /** Chapter 10: wells, slow time and Eclipse. */
  crown: [
    'slingshot',
    'slowIn',
    'slowOut',
    'wellOpen',
    'wellBurst',
    'lamp',
    'eclipseVoice',
    'eclipseDrink',
    'eclipseFire',
    'eclipseLight',
    'echoCome',
  ],
  /** The endless mode. */
  endless: ['waveStart', 'waveClear', 'gift'],
} as const;

/** Sounds that repeat while something lasts, in `assets/audio/loops/`. */
const LOOPS_OF = {
  core: ['engine', 'boostLoop', 'ambience', 'storm', 'playerLaser', 'jamming'],
  ice: ['serpent'],
  forge: ['magnet', 'molten', 'forge'],
  living: ['stomach', 'breathing', 'spores', 'heartbeat'],
  prism: ['lightBeam', 'wardenHum'],
  graves: ['radiation', 'turbine', 'cable', 'mending'],
  storm: ['wind', 'crackle', 'tesla'],
  rift: ['portal', 'anchor', 'falling', 'weaver'],
  fortress: ['dome', 'siren', 'cannonLoad', 'reactor', 'collapse'],
  crown: ['stream', 'sling', 'slowTime', 'well', 'corona', 'hulk'],
  endless: [],
} as const;

export type SoundTheme = keyof typeof SOUNDS_OF;
export type SoundName = (typeof SOUNDS_OF)[SoundTheme][number];
export type LoopName = (typeof LOOPS_OF)[SoundTheme][number];

export const SOUND_THEMES = Object.keys(SOUNDS_OF) as SoundTheme[];

export const soundsOf = (theme: SoundTheme): readonly SoundName[] => SOUNDS_OF[theme];

export const loopsOf = (theme: SoundTheme): readonly LoopName[] => LOOPS_OF[theme];

export const SOUNDS: readonly SoundName[] = SOUND_THEMES.flatMap(soundsOf);

export const LOOPS: readonly LoopName[] = SOUND_THEMES.flatMap(loopsOf);

const THEME_OF_CHAPTER: Readonly<Record<number, SoundTheme>> = {
  2: 'ice',
  3: 'forge',
  4: 'living',
  5: 'prism',
  6: 'graves',
  7: 'storm',
  8: 'rift',
  9: 'fortress',
};

/** Themes a mission needs. The last chapter and the endless mode bring back all the others. */
export function themesOf(chapter: number, isEndless = false): readonly SoundTheme[] {
  if (isEndless) return SOUND_THEMES;
  if (chapter >= 10) return SOUND_THEMES.filter((theme) => theme !== 'endless');
  const own = THEME_OF_CHAPTER[chapter];
  return own ? ['core', own] : ['core'];
}

/** Instruments of the cockpit. Nothing outside muffles them, and they are never in the distance. */
export const INSTRUMENTS: ReadonlySet<SoundName> = new Set<SoundName>([
  'warning',
  'warningLocked',
  'lockTick',
  'locked',
  'alarm',
  'shelterCall',
  'clockTick',
  'overheat',
  'glitch',
  'abilityReady',
  'objective',
  'radio',
  'spotted',
  'alarmStep',
  'waveStart',
  'waveClear',
  'gift',
  'uiHover',
  'uiClick',
  'uiConfirm',
  'uiDeny',
  'defeat',
]);
