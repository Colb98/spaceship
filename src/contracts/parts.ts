/** Ship parts that take damage on their own. Model nodes use the snake_case form (`wing_l`). */
export const SHIP_PARTS = [
  'wingL',
  'wingR',
  'engineL',
  'engineR',
  'canopy',
  'weapons',
  'hull',
] as const;

export type ShipPartId = (typeof SHIP_PARTS)[number];

/** Visible condition of a part. There is no health number anywhere in the game. */
export const PartState = {
  Intact: 0,
  Scratched: 1,
  Critical: 2,
  Broken: 3,
} as const;

export type PartState = (typeof PartState)[keyof typeof PartState];

/** glTF node names of the parts in every player ship model. */
export const SHIP_PART_NODES: Readonly<Record<ShipPartId, string>> = {
  wingL: 'wing_l',
  wingR: 'wing_r',
  engineL: 'engine_l',
  engineR: 'engine_r',
  canopy: 'canopy',
  weapons: 'weapons',
  hull: 'hull',
};
