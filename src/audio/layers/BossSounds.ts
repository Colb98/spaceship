import type { Vector3 } from '@babylonjs/core/Maths/math.vector';

import { Boss } from '@/gameplay/enemies/Boss';
import { Echo } from '@/gameplay/enemies/Echo';
import { Eclipse } from '@/gameplay/enemies/Eclipse';
import { Revenant } from '@/gameplay/enemies/Revenant';

import type { SoundName } from '../sounds';
import { Changes } from './Stage';
import type { SoundLayer, Stage } from './Stage';

interface Voice {
  name: SoundName;
  rate?: number;
}

/** What each of the ten sounds like when she makes herself known. */
const VOICES: Readonly<Record<string, Voice>> = {
  boss_broodmother: { name: 'broodVoice' },
  boss_leviathan: { name: 'leviathanVoice' },
  boss_forge_titan: { name: 'titanVoice' },
  boss_mycelion: { name: 'mycelionVoice' },
  boss_prism_warden: { name: 'wardenVoice' },
  boss_revenant: { name: 'revenantVoice' },
  boss_tempest_gale: { name: 'twinsVoice', rate: 1.12 },
  boss_tempest_surge: { name: 'twinsVoice', rate: 0.9 },
  boss_riftweaver: { name: 'weaverVoice' },
  boss_bastion: { name: 'bastionVoice' },
  boss_eclipse: { name: 'eclipseVoice' },
};
/** Bosses are as large as a street and heard all over the arena, metres. */
const REACH = 900;
/** Eclipse remembers them from far away: higher, thinner, and lost in echo. */
const MEMORY = { rate: 1.18, volume: 0.6, reverb: 1.1 } as const;

/** The voices of the bosses: when they wake, change their ways, and die. */
export class BossSounds implements SoundLayer {
  private readonly remembered = new Changes<string | null>();
  private readonly eclipses: readonly Eclipse[];

  constructor(private readonly stage: Stage) {
    const { audio, world, roster } = stage;
    this.eclipses = roster.of(Eclipse);
    stage.on('phaseChanged', ({ entityId, phase }) => {
      const boss = world.entity(entityId);
      if (!boss || (boss instanceof Revenant && boss.isGone)) return;
      if (phase > 1) audio.play('bossPhase', { volume: 0.8, reverb: 0.4 });
      this.speak(boss.kind, boss.position, 1);
      audio.duckMusic(0.4, 2);
    });
    stage.on('entitySpawned', ({ entityId }) => {
      const echo = world.entity(entityId);
      if (!(echo instanceof Echo)) return;
      audio.play('echoCome', { at: echo.position, volume: 0.9, reach: 500, reverb: 0.8 });
    });
  }

  update(): void {
    for (const eclipse of this.eclipses) {
      const { remembered } = eclipse;
      if (!this.remembered.of(eclipse, remembered) || remembered === null) continue;
      const { name, rate = 1 } = VOICES[remembered] ?? { name: 'echoCome' };
      this.stage.audio.play(name, { ...MEMORY, rate: rate * MEMORY.rate });
    }
  }

  /** The last word comes out of the explosion, deeper than ever before. */
  onExplosion({ entityId, position }: { entityId: number; position: Vector3 }): boolean {
    const boss = this.stage.world.entity(entityId);
    if (boss instanceof Boss) this.speak(boss.kind, position, 0.72, 0.5);
    return false;
  }

  private speak(kind: string, at: Vector3, pitch: number, delay = 0): void {
    const voice = VOICES[kind];
    if (!voice) return;
    const { name, rate = 1 } = voice;
    const reach = REACH;
    this.stage.audio.play(name, { at, rate: rate * pitch, volume: 1.1, reach, delay, reverb: 0.5 });
  }
}
