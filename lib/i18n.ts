// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

// Translation of the dashboard. English is the language the code is written in AND the default; Dutch is a
// catalogue next to it (lib/locales/nl.ts) that is used only when somebody picks it.
//
//   t('Create VM')                       the English text IS the key; a missing translation shows the English text
//   t('{n} disks failed', { n: 3 })      placeholders are {name}; a translation may move them around
//   tp('{n} disk', '{n} disks', n)       plural: two literal keys, picked with Intl.PluralRules of the language
//   t('Open@@verb')                      "@@context" tells two meanings of the same English word apart; it is never shown
//   L('Overview')                        marks a text in a constant (a menu, a label table) for extraction without
//                                        translating it there: the constant keeps the English key and the place that
//                                        renders it calls t(label). A constant is evaluated once, so t() there would freeze the language.
//
// scripts/check-i18n.mjs reads every call, so the first argument must be a literal; it fails the build when a key has
// no Dutch entry, when a Dutch entry belongs to no key, and when the placeholders of the two differ.
//
// This module must stay free of window/localStorage: lib/nav.ts imports it and scripts/check-nav.mjs runs that under plain Node.
import { nl } from './locales/nl.ts';

export type Lang = 'en' | 'nl';
export const DEFAULT_LANG: Lang = 'en';
export const LANGS: readonly { code: Lang; name: string }[] = [
  { code: 'en', name: 'English' },
  { code: 'nl', name: 'Nederlands' },
];

const catalogues: Record<Lang, Record<string, string>> = { en: {}, nl };
let current: Lang = DEFAULT_LANG;

export function isLang(x: unknown): x is Lang {
  return x === 'en' || x === 'nl';
}
export function getLang(): Lang {
  return current;
}
export function setLang(l: Lang): void {
  current = l;
}

/** The BCP 47 tag for Intl and toLocale…(): dates, numbers. British English: 24-hour clock, day before month. */
export function locale(): string {
  return current === 'nl' ? 'nl-NL' : 'en-GB';
}

type Vars = Record<string, string | number>;

const CONTEXT = /@@[^@]*$/;
const strip = (key: string) => key.replace(CONTEXT, '');
const fill = (s: string, vars?: Vars) => (vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s);

export function t(key: string, vars?: Vars): string {
  return fill(catalogues[current][key] ?? strip(key), vars);
}

/** The text in a given language, whatever the current one is (the search matches both). */
export function tIn(lang: Lang, key: string): string {
  return catalogues[lang][key] ?? strip(key);
}

export function tp(one: string, other: string, n: number, vars?: Vars): string {
  const key = new Intl.PluralRules(current).select(n) === 'one' ? one : other;
  return t(key, { n, ...vars });
}

/** Identity at run time. Marks an English text for extraction where it cannot be translated yet (see the top of this file). */
export function L(key: string): string {
  return key;
}
