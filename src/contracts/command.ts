/** What the pilot asks for during one simulation step. Filled by input, or by the bot. */
export interface PilotCommand {
  /** Change of aim to the right, radians, since the previous step. */
  aimYaw: number;
  /** Change of aim upwards, radians, since the previous step. */
  aimPitch: number;
  /** -1 rolls left, 1 rolls right. */
  roll: number;
  /** -1 to 1, right positive. */
  strafe: number;
  /** -1 slows down, 1 speeds up. */
  throttle: number;
  boost: boolean;
  /** True only on the step the key went down. */
  dodge: boolean;
  firePrimary: boolean;
  fireSecondary: boolean;
  ability1: boolean;
  ability2: boolean;
  nextTarget: boolean;
  interact: boolean;
  repairKit: boolean;
}

/** A command that asks for nothing. */
export function createPilotCommand(): PilotCommand {
  return {
    aimYaw: 0,
    aimPitch: 0,
    roll: 0,
    strafe: 0,
    throttle: 0,
    boost: false,
    dodge: false,
    firePrimary: false,
    fireSecondary: false,
    ability1: false,
    ability2: false,
    nextTarget: false,
    interact: false,
    repairKit: false,
  };
}
