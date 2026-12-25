import { Color3 } from '@babylonjs/core/Maths/math.color';

/** Paint of the player ship: main and second colour, linear, and the swatch in the workshop. */
export interface Livery {
  css: string;
  primary: Color3;
  secondary: Color3;
  accent: Color3;
}

const livery = (primary: string, secondary: string, accent: string): Livery => ({
  css: primary,
  primary: Color3.FromHexString(primary).toLinearSpace(),
  secondary: Color3.FromHexString(secondary).toLinearSpace(),
  accent: Color3.FromHexString(accent).toLinearSpace(),
});

export const PAINTS: Readonly<Record<string, Livery>> = {
  ceramic: livery('#c9ccd0', '#33373d', '#d8571a'),
  gunmetal: livery('#5c646e', '#1e2227', '#d99a2b'),
  midnight: livery('#24365a', '#11151f', '#c9ccd0'),
  rust: livery('#a4552c', '#2b2522', '#d9c7a3'),
  olive: livery('#626b44', '#23261c', '#d8a13a'),
  carbon: livery('#25272b', '#0f1012', '#7f8790'),
  sand: livery('#c2a878', '#3a3329', '#355a6b'),
  crimson: livery('#6f1f33', '#1c1417', '#c9b06a'),
};

export interface Neon {
  css: string;
  color: Color3;
}

const neon = (css: string): Neon => ({
  css,
  color: Color3.FromHexString(css).toLinearSpace(),
});

/** Colour of the light strips. None comes close to the red of the attack warnings. */
export const NEONS: Readonly<Record<string, Neon>> = {
  ice: neon('#7fe3ff'),
  azure: neon('#2f7dff'),
  mint: neon('#4dffc0'),
  amber: neon('#ffb03a'),
  rose: neon('#ff9ad5'),
  white: neon('#f4f7ff'),
};
