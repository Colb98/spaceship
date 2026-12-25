/** Languages of the game. */
export type Language = 'vi' | 'en';

/** A text that is written where it is used: mission briefings, radio messages, names. */
export type Text = Readonly<Record<Language, string>>;
