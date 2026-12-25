import type { MissionDef } from '@/gameplay/Mission';

import { bastion } from './bastion';
import { breach } from './breach';
import { cruiser } from './cruiser';
import { landing } from './landing';
import { radar } from './radar';

/** Citadel Line: a ring of forts around a sun, and every gun in it has a blind side. */
export const CHAPTER_9: readonly MissionDef[] = [breach, radar, landing, cruiser, bastion];
