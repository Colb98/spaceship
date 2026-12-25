/** What was hit. Decides sparks, debris, decals and sound. */
export type SurfaceKind = 'metal' | 'shield' | 'rock' | 'ice' | 'crystal' | 'flesh' | 'planet';

/** What did the hitting. Decides colour and character of the effect. */
export type DamageKind =
  'kinetic' | 'plasma' | 'laser' | 'explosive' | 'collision' | 'electric' | 'corrosive' | 'rift';

export type Faction = 'player' | 'alien' | 'neutral';
