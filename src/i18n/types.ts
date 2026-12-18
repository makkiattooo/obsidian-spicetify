import type { en } from "./en.ts";

export type TranslationKey = keyof typeof en;
export type TranslationDict = Record<TranslationKey, string>;
