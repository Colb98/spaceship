import type { Text } from '@/contracts/text';

/** A text in both languages, Vietnamese first. */
export const t = (vi: string, en: string): Text => ({ vi, en });
